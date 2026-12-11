import { FileView, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import {
  ARCHIVE_PATH,
  entryText,
  formatStamp,
  openTasks,
  recentCompleted,
} from "./core";
import type { OpenTask } from "./core";

export const VIEW_TYPE = "todo-archiver-todo";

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

export interface TodoHost {
  capture(file: TFile, text: string, due?: string): Promise<boolean>;
  complete(file: TFile, line: string, index: number): Promise<void>;
  edit(file: TFile, line: string, index: number, text: string): Promise<void>;
  remove(file: TFile, line: string, index: number): Promise<void>;
  restore(line: string): Promise<void>;
  openArchive(): Promise<void>;
}

export class TodoFileView extends FileView {
  private readonly host: TodoHost;
  private renderToken = 0;
  private refreshTimer: number | null = null;
  private inputEl: HTMLInputElement | null = null;
  private dueEl: HTMLInputElement | null = null;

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
  }

  async onUnloadFile(_file: TFile): Promise<void> {
    // 视图保留；切换文件时由 onLoadFile 重新渲染。
  }

  async onClose(): Promise<void> {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    this.inputEl = null;
    this.dueEl = null;
    this.contentEl.empty();
  }

  focusCapture(): void {
    window.setTimeout(() => this.inputEl?.focus(), 0);
  }

  private scheduleRender(): void {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => void this.render(), 200);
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

    const tasks = openTasks(todo);
    const now = new Date();
    const today = formatStamp(now).slice(0, 10);
    tasks.sort((a, b) => {
      const aOver = a.due ? a.due < today : false;
      const bOver = b.due ? b.due < today : false;
      if (aOver !== bOver) return aOver ? -1 : 1;
      if (aOver && bOver) {
        const byDue = (a.due ?? "").localeCompare(b.due ?? "");
        if (byDue !== 0) return byDue;
      }
      return a.index - b.index;
    });
    const since = formatStamp(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6),
    ).slice(0, 10);
    const done = recentCompleted(todo, archive, since);
    const doneToday = done.filter((entry) => entry.time.startsWith(today));
    const total = tasks.length + doneToday.length;
    const percent = total === 0 ? 0 : Math.round((doneToday.length / total) * 100);
    const archiveExists = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH) instanceof TFile;
    const draft = this.inputEl?.value ?? "";
    const dueDraft = this.dueEl?.value ?? "";

    this.contentEl.empty();
    const root = this.contentEl.createDiv({ cls: "todo-archiver-page" });

    const header = root.createDiv({ cls: "todo-archiver-header" });
    const heading = header.createDiv({ cls: "todo-archiver-heading" });
    heading.createDiv({ cls: "todo-archiver-title", text: "待办" });
    const date = heading.createDiv({ cls: "todo-archiver-date" });
    setIcon(
      date.createSpan({ cls: "todo-archiver-date-icon", attr: { "aria-hidden": "true" } }),
      "calendar",
    );
    const weekday = now.toLocaleDateString("zh-CN", { weekday: "long" });
    date.createSpan({ text: `${now.getMonth() + 1}月${now.getDate()}日 · ${weekday}` });

    const progress = header.createDiv({ cls: "todo-archiver-progress" });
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
      text: `完成 ${doneToday.length} · 剩余 ${tasks.length}`,
    });

    const capture = root.createDiv({ cls: "todo-archiver-capture" });
    setIcon(
      capture.createSpan({ cls: "todo-archiver-capture-icon", attr: { "aria-hidden": "true" } }),
      "plus",
    );
    const input = capture.createEl("input");
    input.type = "text";
    input.placeholder = "记一条待办…";
    input.setAttribute("aria-label", "新待办");
    input.value = draft;
    this.inputEl = input;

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
      const ok = await this.host.capture(file, text, dueInput.value || undefined);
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

    const columns = root.createDiv({ cls: "todo-archiver-columns" });
    const main = columns.createDiv({ cls: "todo-archiver-main" });
    const list = main.createDiv({ cls: "todo-archiver-list" });
    const listHeader = list.createDiv({ cls: "todo-archiver-list-header" });
    setIcon(
      listHeader.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "list-todo",
    );
    listHeader.createDiv({ cls: "todo-archiver-section-title", text: "待办项" });
    listHeader.createDiv({ cls: "todo-archiver-badge", text: String(tasks.length) });
    if (tasks.length === 0) {
      const empty = list.createDiv({ cls: "todo-archiver-empty" });
      setIcon(
        empty.createDiv({ cls: "todo-archiver-empty-icon", attr: { "aria-hidden": "true" } }),
        "check-circle",
      );
      empty.createDiv({ cls: "todo-archiver-empty-text", text: "没有待办，记一条？" });
    } else {
      for (const task of tasks) {
        const overdue = task.due ? task.due < today : false;
        const row = list.createDiv({
          cls: `todo-archiver-row${overdue ? " todo-archiver-row-overdue" : ""}`,
        });
        const check = row.createEl("label", { cls: "todo-archiver-checkbox" });
        const box = check.createEl("input");
        box.type = "checkbox";
        box.setAttribute("aria-label", `标记完成：${task.text}`);
        check.createSpan({ cls: "todo-archiver-checkbox-mark", attr: { "aria-hidden": "true" } });
        box.addEventListener("change", () => {
          if (!box.checked || !file) return;
          box.disabled = true;
          row.classList.add("todo-archiver-row-completing");
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          window.setTimeout(
            () => {
              void this.host.complete(file, task.line, task.index).finally(() => this.scheduleRender());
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
        const edit = row.createEl("button", { cls: "todo-archiver-edit" });
        edit.type = "button";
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
          del.disabled = true;
          void this.host.remove(file, task.line, task.index).finally(() => this.scheduleRender());
        });
      }
    }

    const side = columns.createDiv({ cls: "todo-archiver-side" });
    const section = side.createDiv({ cls: "todo-archiver-section" });
    const sectionHeader = section.createDiv({ cls: "todo-archiver-section-header" });
    setIcon(
      sectionHeader.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "history",
    );
    sectionHeader.createDiv({ cls: "todo-archiver-section-title", text: "最近 7 天完成" });
    sectionHeader.createDiv({ cls: "todo-archiver-badge", text: String(done.length) });
    if (archiveExists) {
      const link = sectionHeader.createEl("button", { cls: "todo-archiver-link" });
      setIcon(
        link.createSpan({ cls: "todo-archiver-link-icon", attr: { "aria-hidden": "true" } }),
        "archive",
      );
      link.createSpan({ text: "打开归档" });
      link.addEventListener("click", () => void this.host.openArchive());
    }
    if (done.length === 0) {
      section.createDiv({ cls: "todo-archiver-empty-done", text: "最近 7 天还没有完成项" });
    } else {
      const doneList = section.createDiv({ cls: "todo-archiver-done-list" });
      for (const entry of done) {
        const row = doneList.createDiv({ cls: "todo-archiver-done" });
        setIcon(
          row.createSpan({ cls: "todo-archiver-done-mark", attr: { "aria-hidden": "true" } }),
          "check",
        );
        const text = entryText(entry.line);
        row.createSpan({ cls: "todo-archiver-done-text", text });
        row.createSpan({
          cls: "todo-archiver-done-date",
          text: shortDate(entry.time.slice(0, 10)),
        });
        const restore = row.createEl("button", { cls: "todo-archiver-restore" });
        restore.type = "button";
        restore.setAttribute("aria-label", `恢复为待办：${text}`);
        restore.setAttribute("title", "恢复为待办");
        setIcon(restore, "undo-2");
        restore.addEventListener("click", () => {
          restore.disabled = true;
          void this.host.restore(entry.line).finally(() => this.scheduleRender());
        });
      }
    }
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
      if (save && value && value !== task.text) {
        await this.host.edit(file, task.line, task.index, value);
      }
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