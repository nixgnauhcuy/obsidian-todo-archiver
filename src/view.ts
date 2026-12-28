import { FileView, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import {
  ARCHIVE_PATH,
  INBOX_LABEL,
  PROJECT_COLORS,
  addDays,
  entryText,
  formatStamp,
  openTasks,
  projectStats,
  recentCompleted,
  taskProject,
  upcomingTasks,
} from "./core";
import type { Entry, OpenTask, ProjectMeta, ProjectStats } from "./core";
import { ProjectModal } from "./project-modal";
import type { ProjectModalOptions } from "./project-modal";

export const VIEW_TYPE = "todo-archiver-todo";

type Column = "todo" | "doing" | "done";
type Mode = "dashboard" | "board";

type DragState = {
  from: Column;
  row: HTMLElement;
  task?: OpenTask;
  entry?: Entry;
};

type ProjectEntry = {
  key: string;
  meta?: ProjectMeta;
  stats: ProjectStats;
};

function shortDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(month)}月${Number(day)}日`;
}

function dueLabel(due: string, today: string): { text: string; cls: string } {
  if (due < today) {
    return { text: `已逾期 · ${shortDate(due)}截止`, cls: "todo-archiver-task-due-overdue" };
  }
  if (due === today) {
    return { text: "今天截止", cls: "todo-archiver-task-due-today" };
  }
  return { text: `${shortDate(due)}截止`, cls: "" };
}

function projectLabel(key: string, inboxName: string): string {
  return key === "" ? inboxName : key;
}

function fallbackColor(name: string): string {
  let sum = 0;
  for (const ch of name) sum += ch.codePointAt(0) ?? 0;
  return PROJECT_COLORS[sum % PROJECT_COLORS.length].key;
}

function colorVar(colorKey: string): string {
  const allowed = PROJECT_COLORS.some((item) => item.key === colorKey) ? colorKey : "blue";
  return `var(--color-${allowed}, var(--interactive-accent))`;
}

function projectColor(entry: { key: string; meta?: ProjectMeta }): string {
  if (entry.key === "") return "var(--text-faint)";
  return colorVar(entry.meta?.color ?? fallbackColor(entry.key));
}

function projectStatus(stats: ProjectStats): { text: string; cls: string } {
  if (stats.total === 0) return { text: "空项目", cls: "is-idle" };
  if (stats.doing > 0) return { text: "进行中", cls: "is-doing" };
  if (stats.todo > 0) return { text: "待开始", cls: "is-idle" };
  return { text: "已完成", cls: "is-done" };
}

function upcomingDateLabel(due: string, today: string): { text: string; cls: string } {
  if (due < today) return { text: `已逾期 · ${shortDate(due)}`, cls: "is-overdue" };
  if (due === today) return { text: "今天", cls: "is-today" };
  return { text: shortDate(due), cls: "" };
}

function compareTasks(today: string): (a: OpenTask, b: OpenTask) => number {
  return (a, b) => {
    const aOver = a.due ? a.due < today : false;
    const bOver = b.due ? b.due < today : false;
    if (aOver !== bOver) return aOver ? -1 : 1;
    if (aOver && bOver) {
      const byDue = (a.due ?? "").localeCompare(b.due ?? "");
      if (byDue !== 0) return byDue;
    }
    return a.index - b.index;
  };
}

function emptyStats(key: string): ProjectStats {
  return { key, total: 0, todo: 0, doing: 0, done: 0, percent: 0 };
}

export interface TodoHost {
  capture(file: TFile, text: string, due?: string, project?: string): Promise<boolean>;
  complete(file: TFile, line: string, index: number): Promise<void>;
  setStatus(file: TFile, line: string, index: number, doing: boolean): Promise<void>;
  edit(file: TFile, line: string, index: number, text: string): Promise<void>;
  remove(file: TFile, line: string, index: number): Promise<void>;
  restore(line: string, doing?: boolean): Promise<void>;
  openArchive(): Promise<void>;
  getProjects(): ProjectMeta[];
  saveProject(meta: ProjectMeta, previousName?: string): Promise<boolean>;
  deleteProject(name: string): Promise<boolean>;
  getInboxName(): string;
  renameInbox(name: string): Promise<boolean>;
  remindDue(): Promise<void>;
}

export class TodoFileView extends FileView {
  private readonly host: TodoHost;
  private renderToken = 0;
  private refreshTimer: number | null = null;
  private inputEl: HTMLInputElement | null = null;
  private dueEl: HTMLInputElement | null = null;
  private projectEl: HTMLSelectElement | null = null;
  private dragging: DragState | null = null;
  private movingKey: { column: Column; text: string; from?: DOMRect } | null = null;
  private focusAfterRender: string | null = null;
  private counts: Record<Column, number> | null = null;
  private mode: Mode = "dashboard";
  private selectedProject: string | null = null;
  private captureProject = "";
  private search = "";
  private projectEntries: ProjectEntry[] = [];
  private inboxName = INBOX_LABEL;

  constructor(leaf: WorkspaceLeaf, host: TodoHost) {
    super(leaf);
    this.host = host;
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return "待办";
  }

  getIcon(): string {
    return "list-todo";
  }

  async onOpen(): Promise<void> {
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file.path === this.file?.path || file.path === ARCHIVE_PATH) this.scheduleRender();
      }),
    );
    if (this.file) await this.render();
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.file = file;
    await this.render();
    void this.host.remindDue();
  }

  async onUnloadFile(_file: TFile): Promise<void> {
    // 视图保留；切换文件时由 onLoadFile 重新渲染。
  }

  async onClose(): Promise<void> {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    this.inputEl = null;
    this.dueEl = null;
    this.projectEl = null;
    this.dragging = null;
    this.movingKey = null;
    this.focusAfterRender = null;
    this.counts = null;
    this.contentEl.empty();
  }

  /** 重渲染会重建 DOM；按 data-focus-key 把焦点还给操作前的控件。 */
  private restoreFocus(key: string | null, selection: [number, number] | null): void {
    if (!key) return;
    const target = Array.from(
      this.contentEl.querySelectorAll<HTMLElement>("[data-focus-key]"),
    ).find((el) => el.dataset.focusKey === key);
    if (!target) return;
    target.focus();
    if (
      selection &&
      target instanceof HTMLInputElement &&
      target.selectionStart !== null &&
      target.selectionEnd !== null
    ) {
      try {
        target.setSelectionRange(selection[0], selection[1]);
      } catch {
        // 部分 input 类型不支持设置选区
      }
    }
  }

  focusCapture(): void {
    if (!this.inputEl) {
      this.mode = "board";
      void this.render().then(() => window.setTimeout(() => this.inputEl?.focus(), 0));
      return;
    }
    window.setTimeout(() => this.inputEl?.focus(), 0);
  }

  private scheduleRender(): void {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => void this.render(), 200);
  }

  /** 只在目标列真正出现该条目时消费，避免过渡期间的渲染把动画标记吃掉。 */
  private takeMoving(column: Column, text: string): { from?: DOMRect } | null {
    const moving = this.movingKey;
    if (moving && moving.column === column && moving.text === text) {
      this.movingKey = null;
      return moving;
    }
    return null;
  }

  /** FLIP：从原位置飞到目标位置，途中带一点底色，落地淡掉。 */
  private animateFlight(el: HTMLElement, from: DOMRect, tone: "accent" | "success"): void {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    this.drawFlowPipe(from, to, tone);
    const color = tone === "success" ? "var(--text-success)" : "var(--interactive-accent)";
    el.style.zIndex = "2";
    const animation = el.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(0.97)`,
          opacity: 0.55,
          backgroundColor: `color-mix(in srgb, ${color} 24%, transparent)`,
        },
        {
          transform: "translate(0, 0) scale(1)",
          opacity: 1,
          backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
          offset: 0.7,
        },
        { transform: "none", opacity: 1, backgroundColor: "transparent" },
      ],
      { duration: 440, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
    void animation.finished
      .finally(() => {
        el.style.zIndex = "";
      })
      .catch(() => {});
  }

  /** 在页面覆盖层画一条从原卡片到目标卡片的弯管，管内虚线沿方向流动，随后淡出。 */
  private drawFlowPipe(from: DOMRect, to: DOMRect, tone: "accent" | "success"): void {
    const page = this.contentEl.querySelector<HTMLElement>(".todo-archiver-page");
    if (!page) return;
    const pageRect = page.getBoundingClientRect();
    const ox = pageRect.left;
    const oy = pageRect.top;
    const rightward = to.left + to.width / 2 >= from.left + from.width / 2;
    const sx = (rightward ? from.right : from.left) - ox;
    const sy = from.top + from.height / 2 - oy;
    const tx = (rightward ? to.left : to.right) - ox;
    const ty = to.top + to.height / 2 - oy;
    const bend = (tx - sx) * 0.5;
    const d = `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`;

    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute(
      "class",
      `todo-archiver-flow-pipe${tone === "success" ? " todo-archiver-flow-done" : ""}`,
    );
    svg.setAttribute("width", String(page.scrollWidth));
    svg.setAttribute("height", String(page.scrollHeight));
    svg.setAttribute("aria-hidden", "true");
    for (const [cls, tag] of [
      ["todo-archiver-flow-tube", "path"],
      ["todo-archiver-flow-dash", "path"],
    ] as const) {
      const path = document.createElementNS(NS, tag);
      path.setAttribute("class", cls);
      path.setAttribute("d", d);
      svg.append(path);
    }
    for (const [x, y] of [[sx, sy], [tx, ty]]) {
      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("class", "todo-archiver-flow-dot");
      dot.setAttribute("cx", String(x));
      dot.setAttribute("cy", String(y));
      dot.setAttribute("r", "3.5");
      svg.append(dot);
    }
    page.append(svg);
    const fade = svg.animate(
      [
        { opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { opacity: 1, offset: 0.7 },
        { opacity: 0 },
      ],
      { duration: 1300, easing: "linear" },
    );
    void fade.finished
      .finally(() => svg.remove())
      .catch(() => {});
  }

  private clearDragState(): void {
    this.dragging = null;
    this.contentEl
      .querySelectorAll(".todo-archiver-row-dragging, .todo-archiver-col-over")
      .forEach((el) => el.classList.remove("todo-archiver-row-dragging", "todo-archiver-col-over"));
  }

  private buildProjects(stats: ProjectStats[]): ProjectEntry[] {
    const metas = this.host.getProjects();
    const statsMap = new Map(stats.map((item) => [item.key, item]));
    const entries: ProjectEntry[] = [];
    const seen = new Set<string>();
    for (const meta of metas) {
      if (meta.name === "" || meta.name === this.inboxName || seen.has(meta.name)) continue;
      seen.add(meta.name);
      entries.push({ key: meta.name, meta, stats: statsMap.get(meta.name) ?? emptyStats(meta.name) });
    }
    const derived = [...statsMap.keys()]
      .filter((key) => key !== "" && !seen.has(key))
      .sort((a, b) => a.localeCompare(b));
    for (const key of derived) entries.push({ key, stats: statsMap.get(key) ?? emptyStats(key) });
    const inbox = statsMap.get("");
    if (inbox && inbox.total > 0) entries.push({ key: "", stats: inbox });
    return entries;
  }

  private colorFor(key: string): string {
    const entry = key === "" ? undefined : this.projectEntries.find((item) => item.key === key);
    return projectColor(entry ?? { key });
  }

  private async render(): Promise<void> {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    const file = this.file;
    const token = ++this.renderToken;
    const [todo, archive] = await Promise.all([
      file ? this.app.vault.read(file) : Promise.resolve(""),
      this.readArchive(),
    ]);
    if (token !== this.renderToken) return;

    this.inboxName = this.host.getInboxName();
    const now = new Date();
    const today = formatStamp(now).slice(0, 10);
    const allTasks = openTasks(todo);
    const stats = projectStats(todo, archive);
    const projects = this.buildProjects(stats);
    this.projectEntries = projects;
    if (this.selectedProject !== null && !projects.some((p) => p.key === this.selectedProject)) {
      this.selectedProject = null;
    }

    const archiveExists = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH) instanceof TFile;
    const draft = this.inputEl?.value ?? "";
    const dueDraft = this.dueEl?.value ?? "";
    const projectDraft = this.projectEl?.value ?? this.captureProject;

    const boardTasks =
      this.mode === "board"
        ? allTasks
            .filter(
              (task) =>
                this.selectedProject === null || (task.project ?? "") === this.selectedProject,
            )
            .sort(compareTasks(today))
        : [];
    const since = addDays(today, -6);
    const done =
      this.mode === "board"
        ? recentCompleted(todo, archive, since).filter(
            (entry) =>
              this.selectedProject === null ||
              (taskProject(entry.line) ?? "") === this.selectedProject,
          )
        : [];
    const doneToday = done.filter((entry) => entry.time.startsWith(today));
    const openTotal = boardTasks.length;
    const progressTotal = openTotal + doneToday.length;
    const percent =
      progressTotal === 0 ? 0 : Math.round((doneToday.length / progressTotal) * 100);

    let restoreKey = this.focusAfterRender;
    this.focusAfterRender = null;
    let restoreSelection: [number, number] | null = null;
    if (!restoreKey) {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        this.contentEl.contains(active) &&
        active.matches(":focus-visible")
      ) {
        restoreKey = active.dataset.focusKey ?? null;
        if (
          active instanceof HTMLInputElement &&
          active.selectionStart !== null &&
          active.selectionEnd !== null
        ) {
          restoreSelection = [active.selectionStart, active.selectionEnd];
        }
      }
    }

    this.contentEl.empty();
    this.inputEl = null;
    this.dueEl = null;
    this.projectEl = null;

    const shell = this.contentEl.createDiv({ cls: "todo-archiver-shell" });
    const sidebar = shell.createDiv({ cls: "todo-archiver-sidebar" });
    this.renderSidebar(sidebar, projects, archiveExists);
    const content = shell.createDiv({ cls: "todo-archiver-content" });
    const root = content.createDiv({ cls: "todo-archiver-page" });

    const header = root.createDiv({ cls: "todo-archiver-header" });
    const heading = header.createDiv({ cls: "todo-archiver-heading" });
    if (this.mode === "board" && this.selectedProject !== null) {
      heading.createDiv({ cls: "todo-archiver-title-eyebrow", text: "待办" });
      heading.createDiv({
        cls: "todo-archiver-title",
        text: projectLabel(this.selectedProject, this.inboxName),
      });
    } else {
      heading.createDiv({ cls: "todo-archiver-title", text: "待办" });
    }
    const headingMeta = heading.createDiv({ cls: "todo-archiver-heading-meta" });
    const date = headingMeta.createDiv({ cls: "todo-archiver-date" });
    setIcon(
      date.createSpan({ cls: "todo-archiver-date-icon", attr: { "aria-hidden": "true" } }),
      "calendar",
    );
    const weekday = now.toLocaleDateString("zh-CN", { weekday: "long" });
    date.createSpan({ text: `${now.getMonth() + 1}月${now.getDate()}日 · ${weekday}` });

    const right = header.createDiv({ cls: "todo-archiver-header-right" });
    if (this.mode === "dashboard") {
      const totalTasks = stats.reduce((sum, item) => sum + item.total, 0);
      const doneAll = stats.reduce((sum, item) => sum + item.done, 0);
      headingMeta.createDiv({
        cls: "todo-archiver-summary",
        text: `${projects.length} 个项目 · ${totalTasks} 个任务 · ${doneAll} 已完成`,
      });
      const newBtn = right.createEl("button", { cls: "todo-archiver-header-new mod-cta" });
      newBtn.type = "button";
      newBtn.textContent = "＋ 新建项目";
      newBtn.addEventListener("click", () => this.openProjectModal());
    } else {
      const progress = right.createDiv({ cls: "todo-archiver-progress" });
      const ring = progress.createDiv({
        cls: "todo-archiver-progress-ring",
        attr: { "aria-hidden": "true" },
      });
      ring.style.setProperty("--progress", String(percent));
      ring.createSpan({ cls: "todo-archiver-progress-value", text: `${percent}%` });
      const progressText = progress.createDiv({ cls: "todo-archiver-progress-text" });
      progressText.createDiv({ cls: "todo-archiver-progress-title", text: "今日进度" });
      progressText.createDiv({
        cls: "todo-archiver-progress-detail",
        text: `完成 ${doneToday.length} · 剩余 ${openTotal}`,
      });
    }

    if (this.mode === "board") {
      this.renderBoard(root, {
        file,
        today,
        projects,
        archiveExists,
        draft,
        dueDraft,
        projectDraft,
        tasks: boardTasks,
        done,
      });
    } else {
      this.renderDashboard(root, { todo, today, projects, stats });
    }
    this.applySearch();
    this.restoreFocus(restoreKey, restoreSelection);
  }

  private renderSidebar(
    sidebar: HTMLElement,
    projects: ProjectEntry[],
    archiveExists: boolean,
  ): void {
    const brand = sidebar.createDiv({ cls: "todo-archiver-brand" });
    const brandIcon = brand.createDiv({
      cls: "todo-archiver-brand-icon",
      attr: { "aria-hidden": "true" },
    });
    setIcon(brandIcon, "list-todo");
    const brandText = brand.createDiv({ cls: "todo-archiver-brand-text" });
    brandText.createDiv({ cls: "todo-archiver-brand-name", text: "待办" });
    const openCount = projects.reduce(
      (sum, item) => sum + item.stats.todo + item.stats.doing,
      0,
    );
    brandText.createDiv({
      cls: "todo-archiver-brand-sub",
      text: projects.length === 0 ? "还没有项目" : `${projects.length} 个项目 · ${openCount} 条待办`,
    });

    const newBtn = sidebar.createEl("button", { cls: "todo-archiver-sidebar-new" });
    newBtn.type = "button";
    setIcon(
      newBtn.createSpan({ cls: "todo-archiver-sidebar-new-icon", attr: { "aria-hidden": "true" } }),
      "plus",
    );
    newBtn.createSpan({ text: "新建项目" });
    newBtn.addEventListener("click", () => this.openProjectModal());

    const toggle = sidebar.createEl("button", {
      cls: `todo-archiver-board-toggle${this.mode === "board" ? " is-active" : ""}`,
    });
    toggle.type = "button";
    toggle.dataset.focusKey = "board-toggle";
    toggle.setAttribute("aria-pressed", String(this.mode === "board"));
    setIcon(
      toggle.createSpan({ cls: "todo-archiver-toggle-icon", attr: { "aria-hidden": "true" } }),
      "columns",
    );
    toggle.createSpan({ cls: "todo-archiver-toggle-label", text: "仅看板" });
    const sw = toggle.createSpan({ cls: "todo-archiver-switch", attr: { "aria-hidden": "true" } });
    sw.createSpan({ cls: "todo-archiver-switch-knob" });
    toggle.addEventListener("click", () => {
      if (this.mode === "board") {
        this.mode = "dashboard";
        this.selectedProject = null;
      } else {
        this.mode = "board";
      }
      void this.render();
    });

    const searchWrap = sidebar.createDiv({ cls: "todo-archiver-search-wrap" });
    setIcon(
      searchWrap.createSpan({ cls: "todo-archiver-search-icon", attr: { "aria-hidden": "true" } }),
      "search",
    );
    const search = searchWrap.createEl("input", {
      cls: "todo-archiver-search",
      attr: {
        placeholder: "搜索项目…",
        "aria-label": "搜索项目",
        title: "按名称或描述筛选项目",
      },
    });
    search.type = "search";
    search.dataset.focusKey = "search";
    search.value = this.search;
    search.addEventListener("input", () => {
      this.search = search.value;
      this.applySearch();
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && search.value) {
        event.preventDefault();
        search.value = "";
        this.search = "";
        this.applySearch();
      }
    });

    const listLabel = sidebar.createDiv({ cls: "todo-archiver-side-label" });
    listLabel.createSpan({ text: "项目" });
    listLabel.createSpan({ cls: "todo-archiver-side-label-count", text: String(projects.length) });

    const list = sidebar.createDiv({ cls: "todo-archiver-project-list" });
    for (const entry of projects) {
      const name = projectLabel(entry.key, this.inboxName);
      const item = list.createEl("button", {
        cls: `todo-archiver-side-item${
          this.mode === "board" && this.selectedProject === entry.key ? " is-active" : ""
        }`,
      });
      item.type = "button";
      item.dataset.focusKey = `side-item:${entry.key}`;
      item.style.setProperty("--todo-color", projectColor(entry));
      item.dataset.projectSearch = `${name} ${entry.meta?.desc ?? ""}`.toLowerCase();
      item.title = name;
      item.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
      item.createSpan({ cls: "todo-archiver-side-name", text: name });
      item.createSpan({
        cls: "todo-archiver-side-count",
        text: String(entry.stats.todo + entry.stats.doing),
      });
      item.addEventListener("click", () => void this.openProjectBoard(entry.key));
    }
    if (projects.length === 0) {
      list.createDiv({ cls: "todo-archiver-side-empty", text: "还没有项目" });
    } else {
      list.createDiv({
        cls: "todo-archiver-search-empty is-filtered-out",
        text: "没有匹配的项目",
      });
    }

    const footer = sidebar.createDiv({ cls: "todo-archiver-sidebar-footer" });
    if (archiveExists) {
      const archive = footer.createEl("button", { cls: "todo-archiver-link" });
      archive.type = "button";
      setIcon(
        archive.createSpan({ cls: "todo-archiver-link-icon", attr: { "aria-hidden": "true" } }),
        "archive",
      );
      archive.createSpan({ text: "打开归档" });
      archive.addEventListener("click", () => void this.host.openArchive());
    }
  }

  private applySearch(): void {
    const query = this.search.trim().toLowerCase();
    let matched = 0;
    this.contentEl.querySelectorAll<HTMLElement>("[data-project-search]").forEach((el) => {
      const haystack = el.dataset.projectSearch ?? "";
      const hidden = query !== "" && !haystack.includes(query);
      el.classList.toggle("is-filtered-out", hidden);
      if (!hidden) matched += 1;
    });
    const showEmpty = query !== "" && matched === 0;
    this.contentEl
      .querySelectorAll<HTMLElement>(".todo-archiver-search-empty")
      .forEach((el) => el.classList.toggle("is-filtered-out", !showEmpty));
  }

  private async openProjectBoard(key: string): Promise<void> {
    if (this.mode === "board") {
      this.selectedProject = this.selectedProject === key ? null : key;
    } else {
      this.selectedProject = key;
      this.mode = "board";
    }
    if (this.selectedProject !== null) this.captureProject = this.selectedProject;
    await this.render();
  }

  private renderDashboard(
    root: HTMLElement,
    ctx: { todo: string; today: string; projects: ProjectEntry[]; stats: ProjectStats[] },
  ): void {
    const { todo, today, projects, stats } = ctx;
    const dash = root.createDiv({ cls: "todo-archiver-dash" });
    const main = dash.createDiv({ cls: "todo-archiver-dash-main" });

    const heading = main.createDiv({ cls: "todo-archiver-dash-heading" });
    setIcon(
      heading.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "layout-grid",
    );
    heading.createDiv({ cls: "todo-archiver-dash-heading-title", text: "所有项目" });
    heading.createDiv({ cls: "todo-archiver-badge", text: String(projects.length) });

    if (projects.length === 0) {
      const empty = main.createDiv({ cls: "todo-archiver-empty" });
      setIcon(
        empty.createDiv({ cls: "todo-archiver-empty-icon", attr: { "aria-hidden": "true" } }),
        "folder",
      );
      empty.createDiv({
        cls: "todo-archiver-empty-text",
        text: "还没有项目，点「新建项目」或在看板里记一条待办",
      });
      const action = empty.createEl("button", {
        cls: "todo-archiver-empty-action mod-cta",
        text: "新建项目",
      });
      action.type = "button";
      action.addEventListener("click", () => this.openProjectModal());
    } else {
      const grid = main.createDiv({ cls: "todo-archiver-project-grid" });
      for (const entry of projects) this.renderProjectCard(grid, entry, today);
      main.createDiv({
        cls: "todo-archiver-search-empty is-filtered-out",
        text: "没有匹配的项目",
      });
    }

    const side = dash.createDiv({ cls: "todo-archiver-dash-side" });
    const upcomingCard = side.createDiv({ cls: "todo-archiver-side-card" });
    const upHead = upcomingCard.createDiv({ cls: "todo-archiver-card-header" });
    setIcon(
      upHead.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "calendar",
    );
    upHead.createDiv({ cls: "todo-archiver-section-title", text: "未来 7 天到期" });
    const upcoming = upcomingTasks(todo, addDays(today, 7));
    upHead.createDiv({ cls: "todo-archiver-badge", text: String(upcoming.length) });

    if (upcoming.length === 0) {
      upcomingCard.createDiv({ cls: "todo-archiver-upcoming-empty", text: "未来 7 天没有到期的待办" });
    } else {
      const list = upcomingCard.createDiv({ cls: "todo-archiver-upcoming-list" });
      for (const task of upcoming) {
        const key = task.project ?? "";
        const row = list.createDiv({ cls: "todo-archiver-upcoming-item" });
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        row.setAttribute("aria-label", `打开项目：${projectLabel(key, this.inboxName)}`);
        row.style.setProperty("--todo-color", this.colorFor(key));
        row.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
        const body = row.createDiv({ cls: "todo-archiver-upcoming-body" });
        body.createDiv({ cls: "todo-archiver-upcoming-text", text: task.text });
        body.createDiv({
          cls: "todo-archiver-upcoming-project",
          text: projectLabel(key, this.inboxName),
        });
        const label = upcomingDateLabel(task.due ?? "", today);
        row.createSpan({
          cls: `todo-archiver-upcoming-date ${label.cls}`.trim(),
          text: label.text,
        });
        const open = () => {
          this.focusAfterRender = "capture";
          void this.openProjectBoard(key);
        };
        row.addEventListener("click", open);
        row.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        });
      }
    }

    const totalTasks = stats.reduce((sum, item) => sum + item.total, 0);
    const doing = stats.reduce((sum, item) => sum + item.doing, 0);
    const doneCount = stats.reduce((sum, item) => sum + item.done, 0);
    const percent = totalTasks === 0 ? 0 : Math.round((doneCount / totalTasks) * 100);
    const tiles = side.createDiv({ cls: "todo-archiver-stats" });
    const addStat = (label: string, value: string, cls: string) => {
      const tile = tiles.createDiv({ cls: `todo-archiver-stat ${cls}` });
      tile.createDiv({ cls: "todo-archiver-stat-value", text: value });
      tile.createDiv({ cls: "todo-archiver-stat-label", text: label });
    };
    addStat("总任务", String(totalTasks), "is-total");
    addStat("进行中", String(doing), "is-doing");
    addStat("已完成", String(doneCount), "is-done");
    const ringTile = tiles.createDiv({ cls: "todo-archiver-stat is-rate" });
    const ring = ringTile.createDiv({
      cls: "todo-archiver-stat-ring",
      attr: { "aria-hidden": "true" },
    });
    ring.style.setProperty("--progress", String(percent));
    ring.createSpan({ text: `${percent}%` });
    ringTile.createDiv({ cls: "todo-archiver-stat-label", text: "完成率" });
  }

  private renderProjectCard(parent: HTMLElement, entry: ProjectEntry, today: string): void {
    const { key, meta, stats } = entry;
    const name = projectLabel(key, this.inboxName);
    const card = parent.createDiv({ cls: "todo-archiver-project-card" });
    card.style.setProperty("--todo-color", projectColor(entry));
    card.dataset.projectSearch = `${name} ${meta?.desc ?? ""}`.toLowerCase();

    const top = card.createDiv({ cls: "todo-archiver-project-card-top" });
    top.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
    const openBtn = top.createEl("button", {
      cls: "todo-archiver-project-name",
      text: name,
      attr: { "aria-label": `打开项目：${name}`, title: name },
    });
    openBtn.type = "button";
    const status = projectStatus(stats);
    top.createSpan({ cls: `todo-archiver-status-pill ${status.cls}`, text: status.text });
    {
      const edit = top.createEl("button", { cls: "todo-archiver-project-edit" });
      edit.type = "button";
      edit.dataset.focusKey = `card-edit:${key}`;
      edit.setAttribute("aria-label", key === "" ? "重命名收件箱" : `编辑项目：${name}`);
      edit.setAttribute("title", key === "" ? "重命名收件箱" : "编辑项目");
      setIcon(edit, "pencil");
      edit.addEventListener("click", (event) => {
        event.stopPropagation();
        this.openProjectModal(entry);
      });
    }

    if (meta?.desc) {
      card.createDiv({ cls: "todo-archiver-project-desc", text: meta.desc });
    }
    const metaRow = card.createDiv({ cls: "todo-archiver-project-meta" });
    metaRow.createSpan({ text: `${stats.total} 任务 · ${stats.done} 完成` });
    if (meta?.due) {
      metaRow.createSpan({
        cls: meta.due < today ? "todo-archiver-project-due-overdue" : "",
        text: `截止 ${shortDate(meta.due)}`,
      });
    } else {
      metaRow.createSpan({ text: "未设截止" });
    }
    const progressRow = card.createDiv({ cls: "todo-archiver-project-progress-row" });
    const bar = progressRow.createDiv({ cls: "todo-archiver-progress-bar" });
    const fill = bar.createDiv({ cls: "todo-archiver-progress-fill" });
    fill.style.width = `${stats.percent}%`;
    progressRow.createSpan({
      cls: "todo-archiver-project-percent",
      text: `${stats.percent}%`,
    });

    card.addEventListener("click", (event) => {
      if (event.detail === 0) this.focusAfterRender = "capture";
      void this.openProjectBoard(key);
    });
  }

  private openProjectModal(entry?: ProjectEntry): void {
    const metas = this.host.getProjects();
    const inboxMode = entry?.key === "";
    let initial: ProjectMeta;
    let previousName: string | undefined;
    if (inboxMode) {
      previousName = this.inboxName;
      initial = { name: this.inboxName, color: PROJECT_COLORS[0].key, desc: "", due: "" };
    } else if (entry) {
      previousName = entry.key;
      initial = {
        name: entry.key,
        color: entry.meta?.color ?? fallbackColor(entry.key),
        desc: entry.meta?.desc ?? "",
        due: entry.meta?.due ?? "",
      };
    } else {
      initial = {
        name: "",
        color: PROJECT_COLORS[metas.length % PROJECT_COLORS.length].key,
        desc: "",
        due: "",
      };
    }
    const projectNames = this.projectEntries
      .map((item) => item.key)
      .filter((key) => key !== "" && key !== previousName);
    const options: ProjectModalOptions = {
      initial,
      previousName,
      inboxMode,
      existingNames: inboxMode ? projectNames : [...projectNames, this.inboxName],
      onSubmit: async (meta, prev) => {
        if (inboxMode) {
          if (!(await this.host.renameInbox(meta.name))) return;
          await this.render();
          return;
        }
        const ok = await this.host.saveProject(meta, prev);
        if (!ok) return;
        if (prev && this.selectedProject === prev) this.selectedProject = meta.name;
        if (prev && this.captureProject === prev) this.captureProject = meta.name;
        await this.render();
      },
    };
    if (entry && !inboxMode) {
      const name = entry.key;
      options.onDelete = async () => {
        const ok = await this.host.deleteProject(name);
        if (!ok) return;
        if (this.selectedProject === name) this.selectedProject = null;
        if (this.captureProject === name) this.captureProject = "";
        await this.render();
      };
    }
    new ProjectModal(this.app, options).open();
  }

  private renderBoard(
    root: HTMLElement,
    ctx: {
      file: TFile | null;
      today: string;
      projects: ProjectEntry[];
      archiveExists: boolean;
      draft: string;
      dueDraft: string;
      projectDraft: string;
      tasks: OpenTask[];
      done: Entry[];
    },
  ): void {
    const { file, today, projects, archiveExists, draft, dueDraft, projectDraft, tasks, done } =
      ctx;

    const scope = root.createDiv({ cls: "todo-archiver-scope" });
    if (this.selectedProject !== null) {
      const entry = projects.find((item) => item.key === this.selectedProject);
      const chip = scope.createSpan({ cls: "todo-archiver-scope-chip" });
      chip.style.setProperty("--todo-color", projectColor(entry ?? { key: this.selectedProject }));
      chip.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
      chip.createSpan({ text: `项目：${projectLabel(this.selectedProject, this.inboxName)}` });
      const clear = chip.createEl("button", { cls: "todo-archiver-scope-clear" });
      clear.type = "button";
      clear.setAttribute("aria-label", "取消项目筛选");
      clear.setAttribute("title", "取消项目筛选");
      setIcon(clear, "x");
      clear.addEventListener("click", () => {
        this.selectedProject = null;
        this.focusAfterRender = "capture";
        void this.render();
      });
    } else {
      scope.createSpan({ cls: "todo-archiver-scope-all", text: "全部项目" });
    }

    const capture = root.createDiv({ cls: "todo-archiver-capture" });
    setIcon(
      capture.createSpan({ cls: "todo-archiver-capture-icon", attr: { "aria-hidden": "true" } }),
      "plus",
    );
    const input = capture.createEl("input");
    input.type = "text";
    input.placeholder = "记一条待办…";
    input.setAttribute("aria-label", "新待办");
    input.dataset.focusKey = "capture";
    input.value = draft;
    this.inputEl = input;

    const projectSelect = capture.createEl("select", {
      cls: "todo-archiver-capture-project",
      attr: { "aria-label": "所属项目", title: "所属项目" },
    });
    const options = [
      { key: "", label: this.inboxName },
      ...projects.filter((item) => item.key !== "").map((item) => ({ key: item.key, label: item.key })),
    ];
    for (const option of options) {
      const el = projectSelect.createEl("option", { text: option.label });
      el.value = option.key;
    }
    const lockedProject = this.selectedProject !== null ? this.selectedProject : null;
    const wanted =
      lockedProject ?? (options.some((item) => item.key === projectDraft) ? projectDraft : "");
    projectSelect.value = wanted;
    if (lockedProject !== null) projectSelect.disabled = true;
    projectSelect.addEventListener("change", () => {
      this.captureProject = projectSelect.value;
    });
    this.projectEl = projectSelect;

    const dueInput = capture.createEl("input");
    dueInput.type = "date";
    dueInput.setAttribute("aria-label", "截止日期（可选）");
    dueInput.setAttribute("title", "截止日期（可选）");
    dueInput.value = dueDraft;
    this.dueEl = dueInput;

    const add = capture.createEl("button", { text: "添加", cls: "mod-cta" });
    const submit = async () => {
      if (!file) return;
      const text = input.value.trim();
      if (!text) return;
      const project = projectSelect.value || undefined;
      const ok = await this.host.capture(file, text, dueInput.value || undefined, project);
      if (ok) {
        input.value = "";
        dueInput.value = "";
        await this.render();
        this.focusCapture();
      }
    };
    add.addEventListener("click", () => void submit());
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        void submit();
      }
    });
    dueInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        void submit();
      }
    });

    const todoTasks = tasks.filter((task) => !task.doing);
    const doingTasks = tasks.filter((task) => task.doing);
    const prevCounts = this.counts;
    this.counts = { todo: todoTasks.length, doing: doingTasks.length, done: done.length };
    const board = root.createDiv({ cls: "todo-archiver-board" });
    const todoCol = this.createColumn(
      board,
      "todo",
      "circle",
      "未开始",
      todoTasks.length,
      prevCounts?.todo,
    );
    const doingCol = this.createColumn(
      board,
      "doing",
      "circle-dot",
      "进行中",
      doingTasks.length,
      prevCounts?.doing,
    );
    const doneCol = this.createColumn(
      board,
      "done",
      "check-circle",
      "已完成",
      done.length,
      prevCounts?.done,
    );

    if (todoTasks.length === 0) {
      if (tasks.length === 0) {
        const empty = todoCol.body.createDiv({ cls: "todo-archiver-empty" });
        setIcon(
          empty.createDiv({ cls: "todo-archiver-empty-icon", attr: { "aria-hidden": "true" } }),
          "check-circle",
        );
        empty.createDiv({ cls: "todo-archiver-empty-text", text: "没有待办，记一条？" });
        const action = empty.createEl("button", {
          cls: "todo-archiver-empty-action mod-cta",
          text: "记一条待办",
        });
        action.type = "button";
        action.addEventListener("click", () => this.inputEl?.focus());
      } else {
        todoCol.body.createDiv({
          cls: "todo-archiver-col-empty",
          text: "把待办拖到这里，或在上方记一条",
        });
      }
    } else {
      for (const task of todoTasks) this.createTaskRow(todoCol.body, task, file, today);
    }

    if (doingTasks.length === 0) {
      doingCol.body.createDiv({ cls: "todo-archiver-col-empty", text: "把待办拖到这里开始做" });
    } else {
      for (const task of doingTasks) this.createTaskRow(doingCol.body, task, file, today);
    }

    if (archiveExists) {
      const link = doneCol.header.createEl("button", { cls: "todo-archiver-link" });
      setIcon(
        link.createSpan({ cls: "todo-archiver-link-icon", attr: { "aria-hidden": "true" } }),
        "archive",
      );
      link.createSpan({ text: "打开归档" });
      link.addEventListener("click", () => void this.host.openArchive());
    }
    if (done.length === 0) {
      doneCol.body.createDiv({ cls: "todo-archiver-empty-done", text: "最近 7 天还没有完成项" });
    } else {
      const doneList = doneCol.body.createDiv({ cls: "todo-archiver-done-list" });
      for (const entry of done) {
        const text = entryText(entry.line);
        const moving = this.takeMoving("done", text);
        const row = doneList.createDiv({
          cls: `todo-archiver-done${moving && !moving.from ? " todo-archiver-done-enter" : ""}${
            moving ? " todo-archiver-mark-draw" : ""
          }`,
        });
        if (moving?.from) this.animateFlight(row, moving.from, "success");
        row.draggable = true;
        row.addEventListener("dragstart", (event) => {
          this.dragging = { from: "done", row, entry };
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", text);
          }
          window.setTimeout(() => {
            if (this.dragging?.row === row) row.classList.add("todo-archiver-row-dragging");
          }, 0);
        });
        row.addEventListener("dragend", () => this.clearDragState());

        setIcon(
          row.createSpan({ cls: "todo-archiver-done-mark", attr: { "aria-hidden": "true" } }),
          "check",
        );
        row.createSpan({ cls: "todo-archiver-done-text", text });
        row.createSpan({
          cls: "todo-archiver-done-date",
          text: shortDate(entry.time.slice(0, 10)),
        });
        const restore = row.createEl("button", { cls: "todo-archiver-restore" });
        restore.type = "button";
        restore.dataset.focusKey = `restore:${text}`;
        restore.setAttribute("aria-label", `恢复为待办：${text}`);
        restore.setAttribute("title", "恢复为待办");
        setIcon(restore, "undo-2");
        restore.addEventListener("click", () => {
          const keyboard = restore.matches(":focus-visible");
          restore.disabled = true;
          if (keyboard) this.focusAfterRender = `status:${text}`;
          this.movingKey = { column: "todo", text, from: row.getBoundingClientRect() };
          void this.host.restore(entry.line).finally(() => this.scheduleRender());
        });
      }
    }
  }

  private createColumn(
    board: HTMLElement,
    key: Column,
    icon: string,
    title: string,
    count: number,
    prevCount?: number,
  ): { col: HTMLElement; header: HTMLElement; body: HTMLElement } {
    const col = board.createDiv({ cls: `todo-archiver-col todo-archiver-col-${key}` });
    const header = col.createDiv({ cls: "todo-archiver-list-header" });
    setIcon(
      header.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      icon,
    );
    header.createDiv({ cls: "todo-archiver-section-title", text: title });
    const badge = header.createDiv({
      cls: "todo-archiver-badge",
      text: String(count),
      attr: { "aria-live": "polite" },
    });
    if (prevCount !== undefined && prevCount !== count) {
      badge.classList.add("todo-archiver-badge-bump");
    }
    const body = col.createDiv({ cls: "todo-archiver-col-body" });
    this.bindDropTarget(col, key);
    return { col, header, body };
  }

  private bindDropTarget(col: HTMLElement, target: Column): void {
    col.addEventListener("dragover", (event) => {
      const drag = this.dragging;
      if (!drag || drag.from === target) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      this.contentEl
        .querySelectorAll(".todo-archiver-col-over")
        .forEach((el) => el.classList.remove("todo-archiver-col-over"));
      col.classList.add("todo-archiver-col-over");
    });
    col.addEventListener("dragleave", (event) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node) || !col.contains(next)) {
        col.classList.remove("todo-archiver-col-over");
      }
    });
    col.addEventListener("drop", (event) => {
      const drag = this.dragging;
      if (!drag || drag.from === target) return;
      event.preventDefault();
      this.clearDragState();
      void this.handleDrop(drag, target);
    });
  }

  private async handleDrop(drag: DragState, target: Column): Promise<void> {
    const file = this.file;
    const from = drag.row.getBoundingClientRect();
    if (drag.task) {
      if (!file) return;
      const task = drag.task;
      this.movingKey = { column: target, text: task.text, from };
      if (target === "done") {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        drag.row.classList.add("todo-archiver-row-completing");
        if (!reduce) {
          await new Promise((resolve) => window.setTimeout(resolve, 180));
        }
        await this.host.complete(file, task.line, task.index);
      } else {
        await this.host.setStatus(file, task.line, task.index, target === "doing");
      }
      await this.render();
      return;
    }
    if (drag.entry) {
      const text = entryText(drag.entry.line);
      this.movingKey = { column: target, text, from };
      await this.host.restore(drag.entry.line, target === "doing");
      await this.render();
    }
  }

  private createTaskRow(
    parent: HTMLElement,
    task: OpenTask,
    file: TFile | null,
    today: string,
  ): void {
    const column: Column = task.doing ? "doing" : "todo";
    const overdue = task.due ? task.due < today : false;
    const moving = this.takeMoving(column, task.text);
    const row = parent.createDiv({
      cls: `todo-archiver-row${task.doing ? " todo-archiver-row-doing" : ""}${
        overdue ? " todo-archiver-row-overdue" : ""
      }${moving && !moving.from ? " todo-archiver-row-enter" : ""}`,
    });
    if (moving?.from) {
      this.animateFlight(row, moving.from, "accent");
      row.classList.add("todo-archiver-mark-draw");
    }
    row.draggable = true;
    row.addEventListener("dragstart", (event) => {
      if (row.classList.contains("todo-archiver-row-editing")) {
        event.preventDefault();
        return;
      }
      this.dragging = { from: column, row, task };
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", task.text);
      }
      window.setTimeout(() => {
        if (this.dragging?.row === row) row.classList.add("todo-archiver-row-dragging");
      }, 0);
    });
    row.addEventListener("dragend", () => this.clearDragState());

    const check = row.createEl("label", { cls: "todo-archiver-checkbox" });
    const box = check.createEl("input");
    box.type = "checkbox";
    box.dataset.focusKey = `check:${task.text}`;
    box.setAttribute("aria-label", `标记完成：${task.text}`);
    check.createSpan({ cls: "todo-archiver-checkbox-mark", attr: { "aria-hidden": "true" } });
    box.addEventListener("change", () => {
      if (!box.checked || !file) return;
      const keyboard = box.matches(":focus-visible");
      box.disabled = true;
      if (keyboard) this.focusAfterRender = `restore:${task.text}`;
      this.movingKey = { column: "done", text: task.text, from: row.getBoundingClientRect() };
      row.classList.add("todo-archiver-row-completing");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(
        () => {
          void this.host
            .complete(file, task.line, task.index)
            .finally(() => this.scheduleRender());
        },
        reduce ? 0 : 180,
      );
    });
    const body = row.createDiv({ cls: "todo-archiver-task", attr: { title: "点击编辑" } });
    body.createDiv({ cls: "todo-archiver-text", text: task.text });
    if (task.due) {
      const label = dueLabel(task.due, today);
      body.createDiv({
        cls: `todo-archiver-task-due ${label.cls}`.trim(),
        text: label.text,
      });
    }
    if (task.created) {
      body.createDiv({
        cls: "todo-archiver-task-date",
        text: `${shortDate(task.created)}添加`,
      });
    }
    if (this.selectedProject === null && task.project) {
      const tag = body.createDiv({ cls: "todo-archiver-task-project" });
      tag.style.setProperty("--todo-color", this.colorFor(task.project));
      tag.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
      tag.createSpan({ text: task.project });
    }

    const toggle = row.createEl("button", { cls: "todo-archiver-status" });
    toggle.type = "button";
    toggle.dataset.focusKey = `status:${task.text}`;
    toggle.setAttribute(
      "aria-label",
      task.doing ? `移回未开始：${task.text}` : `开始进行：${task.text}`,
    );
    toggle.setAttribute("title", task.doing ? "移回未开始" : "开始进行");
    setIcon(toggle, task.doing ? "pause" : "play");
    toggle.addEventListener("click", () => {
      if (!file) return;
      const keyboard = toggle.matches(":focus-visible");
      toggle.disabled = true;
      if (keyboard) this.focusAfterRender = `status:${task.text}`;
      const target: Column = task.doing ? "todo" : "doing";
      this.movingKey = { column: target, text: task.text, from: row.getBoundingClientRect() };
      void this.host
        .setStatus(file, task.line, task.index, target === "doing")
        .then(() => this.render());
    });

    const edit = row.createEl("button", { cls: "todo-archiver-edit" });
    edit.type = "button";
    edit.dataset.focusKey = `edit:${task.text}`;
    edit.setAttribute("aria-label", `编辑：${task.text}`);
    edit.setAttribute("title", "编辑待办");
    setIcon(edit, "pencil");
    const start = () => {
      if (file) this.startEdit(row, body, box, edit, file, task);
    };
    body.addEventListener("click", start);
    edit.addEventListener("click", start);

    const del = row.createEl("button", { cls: "todo-archiver-delete" });
    del.type = "button";
    del.setAttribute("aria-label", `删除：${task.text}`);
    del.setAttribute("title", "删除待办");
    setIcon(del, "trash-2");
    del.addEventListener("click", () => {
      if (!file) return;
      const keyboard = del.matches(":focus-visible");
      del.disabled = true;
      if (keyboard) this.focusAfterRender = "capture";
      void this.host.remove(file, task.line, task.index).finally(() => this.scheduleRender());
    });
  }

  private startEdit(
    row: HTMLElement,
    body: HTMLElement,
    box: HTMLInputElement,
    editButton: HTMLButtonElement,
    file: TFile,
    task: OpenTask,
  ): void {
    if (row.classList.contains("todo-archiver-row-editing")) return;
    row.classList.add("todo-archiver-row-editing");
    box.disabled = true;
    editButton.hidden = true;
    body.empty();

    const input = body.createEl("input", { cls: "todo-archiver-edit-input" });
    input.type = "text";
    input.value = task.text;
    input.setAttribute("aria-label", `编辑：${task.text}`);

    let finished = false;
    const finish = async (save: boolean) => {
      if (finished) return;
      finished = true;
      input.disabled = true;
      const value = input.value.trim();
      const changed = save && value !== "" && value !== task.text;
      if (changed) {
        await this.host.edit(file, task.line, task.index, value);
      }
      this.focusAfterRender = `edit:${changed ? value : task.text}`;
      await this.render();
    };

    input.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        void finish(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        void finish(false);
      }
    });
    input.addEventListener("blur", () => void finish(true));
    input.focus();
    input.select();
  }

  private async readArchive(): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    return file instanceof TFile ? this.app.vault.read(file) : "";
  }
}
