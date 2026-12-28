"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => TodoArchiverPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian3 = require("obsidian");

// src/core.ts
var TODO_PATH = "TODO.todo";
var ARCHIVE_PATH = "TODO-Archive.md";
var INBOX_LABEL = "\u6536\u4EF6\u7BB1";
var PROJECT_COLORS = [
  { key: "blue", label: "\u84DD\u8272" },
  { key: "cyan", label: "\u9752\u8272" },
  { key: "green", label: "\u7EFF\u8272" },
  { key: "orange", label: "\u6A59\u8272" },
  { key: "red", label: "\u7EA2\u8272" },
  { key: "pink", label: "\u7C89\u8272" },
  { key: "purple", label: "\u7D2B\u8272" },
  { key: "yellow", label: "\u9EC4\u8272" }
];
var TASK_RE = /^- \[[ xX]\] /;
var CHECKED_RE = /^- \[[xX]\] /;
var STAMP_ANY_RE = / ✅ (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/;
var STAMP_END_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
var STAMP_ALL_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}/g;
var CREATED_RE = / ➕ (\d{4}-\d{2}-\d{2})/;
var CREATED_ALL_RE = / ➕ \d{4}-\d{2}-\d{2}/g;
var DUE_RE = /(?:^| )📅 (\d{4}-\d{2}-\d{2})/;
var DUE_ALL_RE = /(?:^| )📅 \d{4}-\d{2}-\d{2}/g;
var PROJECT_RE = /(?:^| )📁 ([^📅➕✅]+?)(?= 📅 | ➕ | ✅ |$)/;
var PROJECT_ALL_RE = /(?:^| )📁 [^📅➕✅]+?(?= 📅 | ➕ | ✅ |$)/g;
var HEADING_RE = /^## (\d{4}-\d{2})$/;
function formatStamp(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}
function appendLine(content, line) {
  if (content.length === 0) return `${line}
`;
  return content.endsWith("\n") ? `${content}${line}
` : `${content}
${line}
`;
}
function appendTask(content, text, created, due, project) {
  const line = `- [ ] ${text}${project ? ` \u{1F4C1} ${project}` : ""}${due ? ` \u{1F4C5} ${due}` : ""}${created ? ` \u2795 ${created}` : ""}`;
  return appendLine(content, line);
}
function dueDate(line) {
  return line.match(DUE_RE)?.[1] ?? null;
}
function stripDue(text) {
  return text.replace(DUE_ALL_RE, "").trim();
}
function taskProject(line) {
  return line.match(PROJECT_RE)?.[1].trim() ?? null;
}
function stripProject(text) {
  return text.replace(PROJECT_ALL_RE, "").trim();
}
function addDays(date, days) {
  const [y, m, d] = date.split("-").map(Number);
  return formatStamp(new Date(y, m - 1, d + days)).slice(0, 10);
}
function reconcileLine(line, stamp) {
  if (!TASK_RE.test(line)) return line;
  const existing = line.match(STAMP_ANY_RE);
  if (CHECKED_RE.test(line)) {
    if (existing && STAMP_END_RE.test(line)) return line;
    const base = line.replace(STAMP_ALL_RE, "").replace(/\s+$/, "");
    return `${base} \u2705 ${existing ? existing[1] : stamp}`;
  }
  return existing ? line.replace(STAMP_ALL_RE, "").replace(/\s+$/, "") : line;
}
function prepareTodo(content, stamp) {
  return content.split("\n").map((line) => reconcileLine(line, stamp)).join("\n");
}
function completedEntries(content) {
  const entries = [];
  for (const line of content.split("\n")) {
    if (!CHECKED_RE.test(line)) continue;
    const match = line.match(STAMP_ANY_RE);
    if (!match) continue;
    entries.push({ line, month: match[1].slice(0, 7), time: match[1] });
  }
  return entries;
}
function insertArchive(archive, entries) {
  const lines = archive.length === 0 ? [] : archive.split("\n");
  const seen = new Set(lines);
  const byMonth = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    if (seen.has(entry.line)) continue;
    seen.add(entry.line);
    const group = byMonth.get(entry.month) ?? [];
    group.push(entry);
    byMonth.set(entry.month, group);
  }
  const months = [...byMonth.keys()].sort((a, b) => b.localeCompare(a));
  for (const month of months) {
    const group = (byMonth.get(month) ?? []).slice().sort((a, b) => a.time.localeCompare(b.time));
    const heading = lines.findIndex((line) => line.match(HEADING_RE)?.[1] === month);
    if (heading >= 0) {
      for (const entry of group) lines.splice(heading + 1, 0, entry.line);
      continue;
    }
    const section = [`## ${month}`, ...group.slice().reverse().map((entry) => entry.line)];
    const older = lines.findIndex((line) => {
      const found = line.match(HEADING_RE);
      return found ? found[1] < month : false;
    });
    if (older >= 0) {
      const chunk = older > 0 && lines[older - 1] !== "" ? ["", ...section, ""] : [...section, ""];
      lines.splice(older, 0, ...chunk);
    } else {
      if (lines.length > 0 && lines[lines.length - 1] !== "") lines.push("");
      lines.push(...section, "");
    }
  }
  return lines.join("\n");
}
function removeExactLines(content, linesToRemove) {
  const counts = /* @__PURE__ */ new Map();
  for (const line of linesToRemove) counts.set(line, (counts.get(line) ?? 0) + 1);
  return content.split("\n").filter((line) => {
    const count = counts.get(line);
    if (!count) return true;
    counts.set(line, count - 1);
    return false;
  }).join("\n");
}
var OPEN_LINE_RE = /^- \[( |\/)\] (.*)$/;
var OPEN_START_RE = /^- \[[ /]\] /;
function openTaskText(line) {
  return line.replace(OPEN_START_RE, "").replace(PROJECT_ALL_RE, "").replace(DUE_ALL_RE, "").replace(CREATED_ALL_RE, "").trim();
}
function openTasks(content) {
  const tasks = [];
  content.split("\n").forEach((line, index) => {
    const match = line.match(OPEN_LINE_RE);
    if (!match) return;
    const created = match[2].match(CREATED_RE)?.[1] ?? null;
    const due = match[2].match(DUE_RE)?.[1] ?? null;
    tasks.push({
      line,
      text: openTaskText(line),
      index,
      created,
      due,
      doing: match[1] === "/",
      project: taskProject(line)
    });
  });
  return tasks;
}
function completeTask(content, line, index, stamp) {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !OPEN_START_RE.test(lines[at])) return content;
  lines[at] = reconcileLine(lines[at].replace(OPEN_START_RE, "- [x] "), stamp);
  return lines.join("\n");
}
function setTaskDoing(content, line, index, doing) {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !OPEN_START_RE.test(lines[at])) return content;
  lines[at] = lines[at].replace(OPEN_START_RE, doing ? "- [/] " : "- [ ] ");
  return lines.join("\n");
}
function editTaskText(content, line, index, text) {
  const typedDue = dueDate(text);
  const typedProject = taskProject(text);
  const clean = stripProject(stripDue(text));
  if (!clean) return content;
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  const mark = at >= 0 ? lines[at].match(OPEN_LINE_RE)?.[1] : void 0;
  if (mark === void 0) return content;
  const created = lines[at].match(CREATED_RE)?.[1];
  const due = typedDue ?? lines[at].match(DUE_RE)?.[1];
  const project = typedProject ?? taskProject(lines[at]);
  lines[at] = `- [${mark}] ${clean}${project ? ` \u{1F4C1} ${project}` : ""}${due ? ` \u{1F4C5} ${due}` : ""}${created ? ` \u2795 ${created}` : ""}`;
  return lines.join("\n");
}
function deleteTask(content, line, index) {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !OPEN_START_RE.test(lines[at])) return content;
  lines.splice(at, 1);
  return lines.join("\n");
}
function restoreTask(content, line, index) {
  const lines = content.split("\n");
  const at = Math.max(index, 0);
  if (at >= lines.length - (content.endsWith("\n") ? 1 : 0)) {
    return appendLine(content, line);
  }
  lines.splice(at, 0, line);
  return lines.join("\n");
}
function reopenLine(line, doing = false) {
  return line.replace(/^- \[[xX]\] /, doing ? "- [/] " : "- [ ] ").replace(STAMP_ALL_RE, "").replace(/\s+$/, "");
}
function entryText(line) {
  return line.replace(/^- \[[xX]\] /, "").replace(STAMP_ANY_RE, "").replace(PROJECT_ALL_RE, "").replace(DUE_ALL_RE, "").replace(CREATED_ALL_RE, "").trim();
}
function recentCompleted(todo, archive, since) {
  const seen = /* @__PURE__ */ new Set();
  return [...completedEntries(todo), ...completedEntries(archive)].filter((entry) => entry.time.slice(0, 10) >= since).sort((a, b) => b.time.localeCompare(a.time)).filter((entry) => {
    if (seen.has(entry.line)) return false;
    seen.add(entry.line);
    return true;
  });
}
function projectStats(todo, archive) {
  const map = /* @__PURE__ */ new Map();
  const get = (key) => {
    let stats = map.get(key);
    if (!stats) {
      stats = { key, total: 0, todo: 0, doing: 0, done: 0, percent: 0 };
      map.set(key, stats);
    }
    return stats;
  };
  for (const task of openTasks(todo)) {
    const stats = get(task.project ?? "");
    if (task.doing) stats.doing += 1;
    else stats.todo += 1;
  }
  const seen = /* @__PURE__ */ new Set();
  for (const entry of [...completedEntries(todo), ...completedEntries(archive)]) {
    if (seen.has(entry.line)) continue;
    seen.add(entry.line);
    get(taskProject(entry.line) ?? "").done += 1;
  }
  for (const stats of map.values()) {
    stats.total = stats.todo + stats.doing + stats.done;
    stats.percent = stats.total === 0 ? 0 : Math.round(stats.done / stats.total * 100);
  }
  return [...map.values()];
}
function upcomingTasks(todo, horizon) {
  return openTasks(todo).filter((task) => task.due !== null && task.due <= horizon).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || a.index - b.index);
}
function renameProjectContent(content, from, to) {
  return content.split("\n").map((line) => {
    if (taskProject(line) !== from) return line;
    return line.replace(PROJECT_ALL_RE, (match) => `${match.startsWith(" ") ? " " : ""}\u{1F4C1} ${to}`);
  }).join("\n");
}
function stripProjectFromContent(content, name) {
  return content.split("\n").map((line) => taskProject(line) === name ? line.replace(PROJECT_ALL_RE, "") : line).join("\n");
}

// src/view.ts
var import_obsidian2 = require("obsidian");

// src/project-modal.ts
var import_obsidian = require("obsidian");
var ProjectModal = class extends import_obsidian.Modal {
  constructor(app, opts) {
    super(app);
    this.opts = opts;
  }
  onOpen() {
    const { contentEl } = this;
    const { initial, previousName, inboxMode } = this.opts;
    contentEl.empty();
    contentEl.createEl("h2", {
      text: inboxMode ? "\u91CD\u547D\u540D\u6536\u4EF6\u7BB1" : previousName ? "\u7F16\u8F91\u9879\u76EE" : "\u65B0\u5EFA\u9879\u76EE"
    });
    const draft = { ...initial };
    const fallbackColor2 = PROJECT_COLORS[0].key;
    if (!PROJECT_COLORS.some((item) => item.key === draft.color)) draft.color = fallbackColor2;
    let nameInput;
    new import_obsidian.Setting(contentEl).setName("\u540D\u79F0").addText((text) => {
      nameInput = text.inputEl;
      text.setPlaceholder("\u4F8B\u5982\uFF1A\u667A\u80FD\u5C0F\u8F66\u9879\u76EE").setValue(draft.name);
      text.inputEl.maxLength = 60;
      text.onChange((value) => {
        draft.name = value;
        text.inputEl.removeAttribute("aria-invalid");
      });
      text.inputEl.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) {
          event.preventDefault();
          save();
        }
      });
    });
    const save = () => {
      const name = draft.name.trim();
      const fail = (message) => {
        new import_obsidian.Notice(message);
        nameInput.setAttribute("aria-invalid", "true");
        nameInput.focus();
      };
      if (!name) {
        fail(inboxMode ? "\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A" : "\u9879\u76EE\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A");
        return;
      }
      if (/[\r\n]/.test(name) || /[📁📅➕✅]/.test(name)) {
        fail("\u540D\u79F0\u4E0D\u80FD\u5305\u542B\u6362\u884C\u6216 \u{1F4C1} \u{1F4C5} \u2795 \u2705");
        return;
      }
      if (name !== previousName && this.opts.existingNames.includes(name)) {
        fail("\u5DF2\u5B58\u5728\u540C\u540D\u9879\u76EE");
        return;
      }
      const meta = {
        name,
        color: draft.color,
        desc: draft.desc.trim(),
        due: draft.due.trim()
      };
      this.close();
      void this.opts.onSubmit(meta, previousName);
    };
    if (!inboxMode) {
      new import_obsidian.Setting(contentEl).setName("\u63CF\u8FF0").addText((text) => {
        text.setPlaceholder("\u53EF\u9009").setValue(draft.desc);
        text.onChange((value) => draft.desc = value);
      });
      new import_obsidian.Setting(contentEl).setName("\u622A\u6B62\u65E5\u671F").addText((text) => {
        text.inputEl.type = "date";
        text.setValue(draft.due);
        text.onChange((value) => draft.due = value);
      });
      const colorSetting = new import_obsidian.Setting(contentEl).setName("\u989C\u8272");
      const swatches = colorSetting.controlEl.createDiv({
        cls: "todo-archiver-color-swatches",
        attr: { role: "group", "aria-label": "\u9879\u76EE\u989C\u8272" }
      });
      const swatchButtons = [];
      const syncSwatches = () => {
        for (const button of swatchButtons) {
          const active = button.dataset.color === draft.color;
          button.classList.toggle("is-selected", active);
          button.setAttribute("aria-pressed", String(active));
        }
      };
      for (const color of PROJECT_COLORS) {
        const swatch = swatches.createEl("button", {
          cls: "todo-archiver-color-swatch",
          attr: { type: "button", "aria-label": color.label, title: color.label }
        });
        swatch.dataset.color = color.key;
        swatch.style.setProperty("--swatch", `var(--color-${color.key}, var(--interactive-accent))`);
        swatch.addEventListener("click", () => {
          draft.color = color.key;
          syncSwatches();
        });
        swatchButtons.push(swatch);
      }
      syncSwatches();
    }
    const actions = new import_obsidian.Setting(contentEl);
    if (!inboxMode && previousName && this.opts.onDelete) {
      const projectName = previousName;
      const onDelete = this.opts.onDelete;
      let armed = false;
      actions.addButton(
        (button) => button.setButtonText("\u5220\u9664\u9879\u76EE").setWarning().onClick(() => {
          if (!armed) {
            armed = true;
            button.setButtonText(`\u786E\u8BA4\u5220\u9664\u300C${projectName}\u300D`);
            return;
          }
          this.close();
          void onDelete();
        })
      );
    }
    actions.addButton((button) => button.setButtonText("\u53D6\u6D88").onClick(() => this.close()));
    actions.addButton((button) => button.setButtonText("\u4FDD\u5B58").setCta().onClick(save));
    window.setTimeout(() => {
      nameInput.focus();
      nameInput.select();
    }, 0);
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/view.ts
var VIEW_TYPE = "todo-archiver-todo";
function shortDate(date) {
  const [, month, day] = date.split("-");
  return `${Number(month)}\u6708${Number(day)}\u65E5`;
}
function dueLabel(due, today) {
  if (due < today) {
    return { text: `\u5DF2\u903E\u671F \xB7 ${shortDate(due)}\u622A\u6B62`, cls: "todo-archiver-task-due-overdue" };
  }
  if (due === today) {
    return { text: "\u4ECA\u5929\u622A\u6B62", cls: "todo-archiver-task-due-today" };
  }
  return { text: `${shortDate(due)}\u622A\u6B62`, cls: "" };
}
function projectLabel(key, inboxName) {
  return key === "" ? inboxName : key;
}
function fallbackColor(name) {
  let sum = 0;
  for (const ch of name) sum += ch.codePointAt(0) ?? 0;
  return PROJECT_COLORS[sum % PROJECT_COLORS.length].key;
}
function colorVar(colorKey) {
  const allowed = PROJECT_COLORS.some((item) => item.key === colorKey) ? colorKey : "blue";
  return `var(--color-${allowed}, var(--interactive-accent))`;
}
function projectColor(entry) {
  if (entry.key === "") return "var(--text-faint)";
  return colorVar(entry.meta?.color ?? fallbackColor(entry.key));
}
function projectStatus(stats) {
  if (stats.total === 0) return { text: "\u7A7A\u9879\u76EE", cls: "is-idle" };
  if (stats.doing > 0) return { text: "\u8FDB\u884C\u4E2D", cls: "is-doing" };
  if (stats.todo > 0) return { text: "\u5F85\u5F00\u59CB", cls: "is-idle" };
  return { text: "\u5DF2\u5B8C\u6210", cls: "is-done" };
}
function upcomingDateLabel(due, today) {
  if (due < today) return { text: `\u5DF2\u903E\u671F \xB7 ${shortDate(due)}`, cls: "is-overdue" };
  if (due === today) return { text: "\u4ECA\u5929", cls: "is-today" };
  return { text: shortDate(due), cls: "" };
}
function compareTasks(today) {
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
function emptyStats(key) {
  return { key, total: 0, todo: 0, doing: 0, done: 0, percent: 0 };
}
var TodoFileView = class extends import_obsidian2.FileView {
  constructor(leaf, host) {
    super(leaf);
    this.renderToken = 0;
    this.refreshTimer = null;
    this.inputEl = null;
    this.dueEl = null;
    this.projectEl = null;
    this.dragging = null;
    this.movingKey = null;
    this.focusAfterRender = null;
    this.counts = null;
    this.mode = "dashboard";
    this.selectedProject = null;
    this.captureProject = "";
    this.search = "";
    this.projectEntries = [];
    this.inboxName = INBOX_LABEL;
    this.host = host;
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return "\u5F85\u529E";
  }
  getIcon() {
    return "list-todo";
  }
  async onOpen() {
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file.path === this.file?.path || file.path === ARCHIVE_PATH) this.scheduleRender();
      })
    );
    if (this.file) await this.render();
  }
  async onLoadFile(file) {
    this.file = file;
    await this.render();
    void this.host.remindDue();
  }
  async onUnloadFile(_file) {
  }
  async onClose() {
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
  restoreFocus(key, selection) {
    if (!key) return;
    const target = Array.from(
      this.contentEl.querySelectorAll("[data-focus-key]")
    ).find((el) => el.dataset.focusKey === key);
    if (!target) return;
    target.focus();
    if (selection && target instanceof HTMLInputElement && target.selectionStart !== null && target.selectionEnd !== null) {
      try {
        target.setSelectionRange(selection[0], selection[1]);
      } catch {
      }
    }
  }
  focusCapture() {
    if (!this.inputEl) {
      this.mode = "board";
      void this.render().then(() => window.setTimeout(() => this.inputEl?.focus(), 0));
      return;
    }
    window.setTimeout(() => this.inputEl?.focus(), 0);
  }
  scheduleRender() {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => void this.render(), 200);
  }
  /** 只在目标列真正出现该条目时消费，避免过渡期间的渲染把动画标记吃掉。 */
  takeMoving(column, text) {
    const moving = this.movingKey;
    if (moving && moving.column === column && moving.text === text) {
      this.movingKey = null;
      return moving;
    }
    return null;
  }
  /** FLIP：从原位置飞到目标位置，途中带一点底色，落地淡掉。 */
  animateFlight(el, from, tone) {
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
          backgroundColor: `color-mix(in srgb, ${color} 24%, transparent)`
        },
        {
          transform: "translate(0, 0) scale(1)",
          opacity: 1,
          backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
          offset: 0.7
        },
        { transform: "none", opacity: 1, backgroundColor: "transparent" }
      ],
      { duration: 440, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
    );
    void animation.finished.finally(() => {
      el.style.zIndex = "";
    }).catch(() => {
    });
  }
  /** 在页面覆盖层画一条从原卡片到目标卡片的弯管，管内虚线沿方向流动，随后淡出。 */
  drawFlowPipe(from, to, tone) {
    const page = this.contentEl.querySelector(".todo-archiver-page");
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
      `todo-archiver-flow-pipe${tone === "success" ? " todo-archiver-flow-done" : ""}`
    );
    svg.setAttribute("width", String(page.scrollWidth));
    svg.setAttribute("height", String(page.scrollHeight));
    svg.setAttribute("aria-hidden", "true");
    for (const [cls, tag] of [
      ["todo-archiver-flow-tube", "path"],
      ["todo-archiver-flow-dash", "path"]
    ]) {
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
        { opacity: 0 }
      ],
      { duration: 1300, easing: "linear" }
    );
    void fade.finished.finally(() => svg.remove()).catch(() => {
    });
  }
  clearDragState() {
    this.dragging = null;
    this.contentEl.querySelectorAll(".todo-archiver-row-dragging, .todo-archiver-col-over").forEach((el) => el.classList.remove("todo-archiver-row-dragging", "todo-archiver-col-over"));
  }
  buildProjects(stats) {
    const metas = this.host.getProjects();
    const statsMap = new Map(stats.map((item) => [item.key, item]));
    const entries = [];
    const seen = /* @__PURE__ */ new Set();
    for (const meta of metas) {
      if (meta.name === "" || meta.name === this.inboxName || seen.has(meta.name)) continue;
      seen.add(meta.name);
      entries.push({ key: meta.name, meta, stats: statsMap.get(meta.name) ?? emptyStats(meta.name) });
    }
    const derived = [...statsMap.keys()].filter((key) => key !== "" && !seen.has(key)).sort((a, b) => a.localeCompare(b));
    for (const key of derived) entries.push({ key, stats: statsMap.get(key) ?? emptyStats(key) });
    const inbox = statsMap.get("");
    if (inbox && inbox.total > 0) entries.push({ key: "", stats: inbox });
    return entries;
  }
  colorFor(key) {
    const entry = key === "" ? void 0 : this.projectEntries.find((item) => item.key === key);
    return projectColor(entry ?? { key });
  }
  async render() {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    const file = this.file;
    const token = ++this.renderToken;
    const [todo, archive] = await Promise.all([
      file ? this.app.vault.read(file) : Promise.resolve(""),
      this.readArchive()
    ]);
    if (token !== this.renderToken) return;
    this.inboxName = this.host.getInboxName();
    const now = /* @__PURE__ */ new Date();
    const today = formatStamp(now).slice(0, 10);
    const allTasks = openTasks(todo);
    const stats = projectStats(todo, archive);
    const projects = this.buildProjects(stats);
    this.projectEntries = projects;
    if (this.selectedProject !== null && !projects.some((p) => p.key === this.selectedProject)) {
      this.selectedProject = null;
    }
    const archiveExists = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH) instanceof import_obsidian2.TFile;
    const draft = this.inputEl?.value ?? "";
    const dueDraft = this.dueEl?.value ?? "";
    const projectDraft = this.projectEl?.value ?? this.captureProject;
    const boardTasks = this.mode === "board" ? allTasks.filter(
      (task) => this.selectedProject === null || (task.project ?? "") === this.selectedProject
    ).sort(compareTasks(today)) : [];
    const since = addDays(today, -6);
    const done = this.mode === "board" ? recentCompleted(todo, archive, since).filter(
      (entry) => this.selectedProject === null || (taskProject(entry.line) ?? "") === this.selectedProject
    ) : [];
    const doneToday = done.filter((entry) => entry.time.startsWith(today));
    const openTotal = boardTasks.length;
    const progressTotal = openTotal + doneToday.length;
    const percent = progressTotal === 0 ? 0 : Math.round(doneToday.length / progressTotal * 100);
    let restoreKey = this.focusAfterRender;
    this.focusAfterRender = null;
    let restoreSelection = null;
    if (!restoreKey) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.contentEl.contains(active) && active.matches(":focus-visible")) {
        restoreKey = active.dataset.focusKey ?? null;
        if (active instanceof HTMLInputElement && active.selectionStart !== null && active.selectionEnd !== null) {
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
      heading.createDiv({ cls: "todo-archiver-title-eyebrow", text: "\u5F85\u529E" });
      heading.createDiv({
        cls: "todo-archiver-title",
        text: projectLabel(this.selectedProject, this.inboxName)
      });
    } else {
      heading.createDiv({ cls: "todo-archiver-title", text: "\u5F85\u529E" });
    }
    const headingMeta = heading.createDiv({ cls: "todo-archiver-heading-meta" });
    const date = headingMeta.createDiv({ cls: "todo-archiver-date" });
    (0, import_obsidian2.setIcon)(
      date.createSpan({ cls: "todo-archiver-date-icon", attr: { "aria-hidden": "true" } }),
      "calendar"
    );
    const weekday = now.toLocaleDateString("zh-CN", { weekday: "long" });
    date.createSpan({ text: `${now.getMonth() + 1}\u6708${now.getDate()}\u65E5 \xB7 ${weekday}` });
    const right = header.createDiv({ cls: "todo-archiver-header-right" });
    if (this.mode === "dashboard") {
      const totalTasks = stats.reduce((sum, item) => sum + item.total, 0);
      const doneAll = stats.reduce((sum, item) => sum + item.done, 0);
      headingMeta.createDiv({
        cls: "todo-archiver-summary",
        text: `${projects.length} \u4E2A\u9879\u76EE \xB7 ${totalTasks} \u4E2A\u4EFB\u52A1 \xB7 ${doneAll} \u5DF2\u5B8C\u6210`
      });
      const newBtn = right.createEl("button", { cls: "todo-archiver-header-new mod-cta" });
      newBtn.type = "button";
      newBtn.textContent = "\uFF0B \u65B0\u5EFA\u9879\u76EE";
      newBtn.addEventListener("click", () => this.openProjectModal());
    } else {
      const progress = right.createDiv({ cls: "todo-archiver-progress" });
      const ring = progress.createDiv({
        cls: "todo-archiver-progress-ring",
        attr: { "aria-hidden": "true" }
      });
      ring.style.setProperty("--progress", String(percent));
      ring.createSpan({ cls: "todo-archiver-progress-value", text: `${percent}%` });
      const progressText = progress.createDiv({ cls: "todo-archiver-progress-text" });
      progressText.createDiv({ cls: "todo-archiver-progress-title", text: "\u4ECA\u65E5\u8FDB\u5EA6" });
      progressText.createDiv({
        cls: "todo-archiver-progress-detail",
        text: `\u5B8C\u6210 ${doneToday.length} \xB7 \u5269\u4F59 ${openTotal}`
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
        done
      });
    } else {
      this.renderDashboard(root, { todo, today, projects, stats });
    }
    this.applySearch();
    this.restoreFocus(restoreKey, restoreSelection);
  }
  renderSidebar(sidebar, projects, archiveExists) {
    const brand = sidebar.createDiv({ cls: "todo-archiver-brand" });
    const brandIcon = brand.createDiv({
      cls: "todo-archiver-brand-icon",
      attr: { "aria-hidden": "true" }
    });
    (0, import_obsidian2.setIcon)(brandIcon, "list-todo");
    const brandText = brand.createDiv({ cls: "todo-archiver-brand-text" });
    brandText.createDiv({ cls: "todo-archiver-brand-name", text: "\u5F85\u529E" });
    const openCount = projects.reduce(
      (sum, item) => sum + item.stats.todo + item.stats.doing,
      0
    );
    brandText.createDiv({
      cls: "todo-archiver-brand-sub",
      text: projects.length === 0 ? "\u8FD8\u6CA1\u6709\u9879\u76EE" : `${projects.length} \u4E2A\u9879\u76EE \xB7 ${openCount} \u6761\u5F85\u529E`
    });
    const newBtn = sidebar.createEl("button", { cls: "todo-archiver-sidebar-new" });
    newBtn.type = "button";
    (0, import_obsidian2.setIcon)(
      newBtn.createSpan({ cls: "todo-archiver-sidebar-new-icon", attr: { "aria-hidden": "true" } }),
      "plus"
    );
    newBtn.createSpan({ text: "\u65B0\u5EFA\u9879\u76EE" });
    newBtn.addEventListener("click", () => this.openProjectModal());
    const toggle = sidebar.createEl("button", {
      cls: `todo-archiver-board-toggle${this.mode === "board" ? " is-active" : ""}`
    });
    toggle.type = "button";
    toggle.dataset.focusKey = "board-toggle";
    toggle.setAttribute("aria-pressed", String(this.mode === "board"));
    (0, import_obsidian2.setIcon)(
      toggle.createSpan({ cls: "todo-archiver-toggle-icon", attr: { "aria-hidden": "true" } }),
      "columns"
    );
    toggle.createSpan({ cls: "todo-archiver-toggle-label", text: "\u4EC5\u770B\u677F" });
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
    (0, import_obsidian2.setIcon)(
      searchWrap.createSpan({ cls: "todo-archiver-search-icon", attr: { "aria-hidden": "true" } }),
      "search"
    );
    const search = searchWrap.createEl("input", {
      cls: "todo-archiver-search",
      attr: {
        placeholder: "\u641C\u7D22\u9879\u76EE\u2026",
        "aria-label": "\u641C\u7D22\u9879\u76EE",
        title: "\u6309\u540D\u79F0\u6216\u63CF\u8FF0\u7B5B\u9009\u9879\u76EE"
      }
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
    listLabel.createSpan({ text: "\u9879\u76EE" });
    listLabel.createSpan({ cls: "todo-archiver-side-label-count", text: String(projects.length) });
    const list = sidebar.createDiv({ cls: "todo-archiver-project-list" });
    for (const entry of projects) {
      const name = projectLabel(entry.key, this.inboxName);
      const item = list.createEl("button", {
        cls: `todo-archiver-side-item${this.mode === "board" && this.selectedProject === entry.key ? " is-active" : ""}`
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
        text: String(entry.stats.todo + entry.stats.doing)
      });
      item.addEventListener("click", () => void this.openProjectBoard(entry.key));
    }
    if (projects.length === 0) {
      list.createDiv({ cls: "todo-archiver-side-empty", text: "\u8FD8\u6CA1\u6709\u9879\u76EE" });
    } else {
      list.createDiv({
        cls: "todo-archiver-search-empty is-filtered-out",
        text: "\u6CA1\u6709\u5339\u914D\u7684\u9879\u76EE"
      });
    }
    const footer = sidebar.createDiv({ cls: "todo-archiver-sidebar-footer" });
    if (archiveExists) {
      const archive = footer.createEl("button", { cls: "todo-archiver-link" });
      archive.type = "button";
      (0, import_obsidian2.setIcon)(
        archive.createSpan({ cls: "todo-archiver-link-icon", attr: { "aria-hidden": "true" } }),
        "archive"
      );
      archive.createSpan({ text: "\u6253\u5F00\u5F52\u6863" });
      archive.addEventListener("click", () => void this.host.openArchive());
    }
  }
  applySearch() {
    const query = this.search.trim().toLowerCase();
    let matched = 0;
    this.contentEl.querySelectorAll("[data-project-search]").forEach((el) => {
      const haystack = el.dataset.projectSearch ?? "";
      const hidden = query !== "" && !haystack.includes(query);
      el.classList.toggle("is-filtered-out", hidden);
      if (!hidden) matched += 1;
    });
    const showEmpty = query !== "" && matched === 0;
    this.contentEl.querySelectorAll(".todo-archiver-search-empty").forEach((el) => el.classList.toggle("is-filtered-out", !showEmpty));
  }
  async openProjectBoard(key) {
    if (this.mode === "board") {
      this.selectedProject = this.selectedProject === key ? null : key;
    } else {
      this.selectedProject = key;
      this.mode = "board";
    }
    if (this.selectedProject !== null) this.captureProject = this.selectedProject;
    await this.render();
  }
  renderDashboard(root, ctx) {
    const { todo, today, projects, stats } = ctx;
    const dash = root.createDiv({ cls: "todo-archiver-dash" });
    const main = dash.createDiv({ cls: "todo-archiver-dash-main" });
    const heading = main.createDiv({ cls: "todo-archiver-dash-heading" });
    (0, import_obsidian2.setIcon)(
      heading.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "layout-grid"
    );
    heading.createDiv({ cls: "todo-archiver-dash-heading-title", text: "\u6240\u6709\u9879\u76EE" });
    heading.createDiv({ cls: "todo-archiver-badge", text: String(projects.length) });
    if (projects.length === 0) {
      const empty = main.createDiv({ cls: "todo-archiver-empty" });
      (0, import_obsidian2.setIcon)(
        empty.createDiv({ cls: "todo-archiver-empty-icon", attr: { "aria-hidden": "true" } }),
        "folder"
      );
      empty.createDiv({
        cls: "todo-archiver-empty-text",
        text: "\u8FD8\u6CA1\u6709\u9879\u76EE\uFF0C\u70B9\u300C\u65B0\u5EFA\u9879\u76EE\u300D\u6216\u5728\u770B\u677F\u91CC\u8BB0\u4E00\u6761\u5F85\u529E"
      });
      const action = empty.createEl("button", {
        cls: "todo-archiver-empty-action mod-cta",
        text: "\u65B0\u5EFA\u9879\u76EE"
      });
      action.type = "button";
      action.addEventListener("click", () => this.openProjectModal());
    } else {
      const grid = main.createDiv({ cls: "todo-archiver-project-grid" });
      for (const entry of projects) this.renderProjectCard(grid, entry, today);
      main.createDiv({
        cls: "todo-archiver-search-empty is-filtered-out",
        text: "\u6CA1\u6709\u5339\u914D\u7684\u9879\u76EE"
      });
    }
    const side = dash.createDiv({ cls: "todo-archiver-dash-side" });
    const upcomingCard = side.createDiv({ cls: "todo-archiver-side-card" });
    const upHead = upcomingCard.createDiv({ cls: "todo-archiver-card-header" });
    (0, import_obsidian2.setIcon)(
      upHead.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "calendar"
    );
    upHead.createDiv({ cls: "todo-archiver-section-title", text: "\u672A\u6765 7 \u5929\u5230\u671F" });
    const upcoming = upcomingTasks(todo, addDays(today, 7));
    upHead.createDiv({ cls: "todo-archiver-badge", text: String(upcoming.length) });
    if (upcoming.length === 0) {
      upcomingCard.createDiv({ cls: "todo-archiver-upcoming-empty", text: "\u672A\u6765 7 \u5929\u6CA1\u6709\u5230\u671F\u7684\u5F85\u529E" });
    } else {
      const list = upcomingCard.createDiv({ cls: "todo-archiver-upcoming-list" });
      for (const task of upcoming) {
        const key = task.project ?? "";
        const row = list.createDiv({ cls: "todo-archiver-upcoming-item" });
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        row.setAttribute("aria-label", `\u6253\u5F00\u9879\u76EE\uFF1A${projectLabel(key, this.inboxName)}`);
        row.style.setProperty("--todo-color", this.colorFor(key));
        row.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
        const body = row.createDiv({ cls: "todo-archiver-upcoming-body" });
        body.createDiv({ cls: "todo-archiver-upcoming-text", text: task.text });
        body.createDiv({
          cls: "todo-archiver-upcoming-project",
          text: projectLabel(key, this.inboxName)
        });
        const label = upcomingDateLabel(task.due ?? "", today);
        row.createSpan({
          cls: `todo-archiver-upcoming-date ${label.cls}`.trim(),
          text: label.text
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
    const percent = totalTasks === 0 ? 0 : Math.round(doneCount / totalTasks * 100);
    const tiles = side.createDiv({ cls: "todo-archiver-stats" });
    const addStat = (label, value, cls) => {
      const tile = tiles.createDiv({ cls: `todo-archiver-stat ${cls}` });
      tile.createDiv({ cls: "todo-archiver-stat-value", text: value });
      tile.createDiv({ cls: "todo-archiver-stat-label", text: label });
    };
    addStat("\u603B\u4EFB\u52A1", String(totalTasks), "is-total");
    addStat("\u8FDB\u884C\u4E2D", String(doing), "is-doing");
    addStat("\u5DF2\u5B8C\u6210", String(doneCount), "is-done");
    const ringTile = tiles.createDiv({ cls: "todo-archiver-stat is-rate" });
    const ring = ringTile.createDiv({
      cls: "todo-archiver-stat-ring",
      attr: { "aria-hidden": "true" }
    });
    ring.style.setProperty("--progress", String(percent));
    ring.createSpan({ text: `${percent}%` });
    ringTile.createDiv({ cls: "todo-archiver-stat-label", text: "\u5B8C\u6210\u7387" });
  }
  renderProjectCard(parent, entry, today) {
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
      attr: { "aria-label": `\u6253\u5F00\u9879\u76EE\uFF1A${name}`, title: name }
    });
    openBtn.type = "button";
    const status = projectStatus(stats);
    top.createSpan({ cls: `todo-archiver-status-pill ${status.cls}`, text: status.text });
    {
      const edit = top.createEl("button", { cls: "todo-archiver-project-edit" });
      edit.type = "button";
      edit.dataset.focusKey = `card-edit:${key}`;
      edit.setAttribute("aria-label", key === "" ? "\u91CD\u547D\u540D\u6536\u4EF6\u7BB1" : `\u7F16\u8F91\u9879\u76EE\uFF1A${name}`);
      edit.setAttribute("title", key === "" ? "\u91CD\u547D\u540D\u6536\u4EF6\u7BB1" : "\u7F16\u8F91\u9879\u76EE");
      (0, import_obsidian2.setIcon)(edit, "pencil");
      edit.addEventListener("click", (event) => {
        event.stopPropagation();
        this.openProjectModal(entry);
      });
    }
    if (meta?.desc) {
      card.createDiv({ cls: "todo-archiver-project-desc", text: meta.desc });
    }
    const metaRow = card.createDiv({ cls: "todo-archiver-project-meta" });
    metaRow.createSpan({ text: `${stats.total} \u4EFB\u52A1 \xB7 ${stats.done} \u5B8C\u6210` });
    if (meta?.due) {
      metaRow.createSpan({
        cls: meta.due < today ? "todo-archiver-project-due-overdue" : "",
        text: `\u622A\u6B62 ${shortDate(meta.due)}`
      });
    } else {
      metaRow.createSpan({ text: "\u672A\u8BBE\u622A\u6B62" });
    }
    const progressRow = card.createDiv({ cls: "todo-archiver-project-progress-row" });
    const bar = progressRow.createDiv({ cls: "todo-archiver-progress-bar" });
    const fill = bar.createDiv({ cls: "todo-archiver-progress-fill" });
    fill.style.width = `${stats.percent}%`;
    progressRow.createSpan({
      cls: "todo-archiver-project-percent",
      text: `${stats.percent}%`
    });
    card.addEventListener("click", (event) => {
      if (event.detail === 0) this.focusAfterRender = "capture";
      void this.openProjectBoard(key);
    });
  }
  openProjectModal(entry) {
    const metas = this.host.getProjects();
    const inboxMode = entry?.key === "";
    let initial;
    let previousName;
    if (inboxMode) {
      previousName = this.inboxName;
      initial = { name: this.inboxName, color: PROJECT_COLORS[0].key, desc: "", due: "" };
    } else if (entry) {
      previousName = entry.key;
      initial = {
        name: entry.key,
        color: entry.meta?.color ?? fallbackColor(entry.key),
        desc: entry.meta?.desc ?? "",
        due: entry.meta?.due ?? ""
      };
    } else {
      initial = {
        name: "",
        color: PROJECT_COLORS[metas.length % PROJECT_COLORS.length].key,
        desc: "",
        due: ""
      };
    }
    const projectNames = this.projectEntries.map((item) => item.key).filter((key) => key !== "" && key !== previousName);
    const options = {
      initial,
      previousName,
      inboxMode,
      existingNames: inboxMode ? projectNames : [...projectNames, this.inboxName],
      onSubmit: async (meta, prev) => {
        if (inboxMode) {
          if (!await this.host.renameInbox(meta.name)) return;
          await this.render();
          return;
        }
        const ok = await this.host.saveProject(meta, prev);
        if (!ok) return;
        if (prev && this.selectedProject === prev) this.selectedProject = meta.name;
        if (prev && this.captureProject === prev) this.captureProject = meta.name;
        await this.render();
      }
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
  renderBoard(root, ctx) {
    const { file, today, projects, archiveExists, draft, dueDraft, projectDraft, tasks, done } = ctx;
    const scope = root.createDiv({ cls: "todo-archiver-scope" });
    if (this.selectedProject !== null) {
      const entry = projects.find((item) => item.key === this.selectedProject);
      const chip = scope.createSpan({ cls: "todo-archiver-scope-chip" });
      chip.style.setProperty("--todo-color", projectColor(entry ?? { key: this.selectedProject }));
      chip.createSpan({ cls: "todo-archiver-dot", attr: { "aria-hidden": "true" } });
      chip.createSpan({ text: `\u9879\u76EE\uFF1A${projectLabel(this.selectedProject, this.inboxName)}` });
      const clear = chip.createEl("button", { cls: "todo-archiver-scope-clear" });
      clear.type = "button";
      clear.setAttribute("aria-label", "\u53D6\u6D88\u9879\u76EE\u7B5B\u9009");
      clear.setAttribute("title", "\u53D6\u6D88\u9879\u76EE\u7B5B\u9009");
      (0, import_obsidian2.setIcon)(clear, "x");
      clear.addEventListener("click", () => {
        this.selectedProject = null;
        this.focusAfterRender = "capture";
        void this.render();
      });
    } else {
      scope.createSpan({ cls: "todo-archiver-scope-all", text: "\u5168\u90E8\u9879\u76EE" });
    }
    const capture = root.createDiv({ cls: "todo-archiver-capture" });
    (0, import_obsidian2.setIcon)(
      capture.createSpan({ cls: "todo-archiver-capture-icon", attr: { "aria-hidden": "true" } }),
      "plus"
    );
    const input = capture.createEl("input");
    input.type = "text";
    input.placeholder = "\u8BB0\u4E00\u6761\u5F85\u529E\u2026";
    input.setAttribute("aria-label", "\u65B0\u5F85\u529E");
    input.dataset.focusKey = "capture";
    input.value = draft;
    this.inputEl = input;
    const projectSelect = capture.createEl("select", {
      cls: "todo-archiver-capture-project",
      attr: { "aria-label": "\u6240\u5C5E\u9879\u76EE", title: "\u6240\u5C5E\u9879\u76EE" }
    });
    const options = [
      { key: "", label: this.inboxName },
      ...projects.filter((item) => item.key !== "").map((item) => ({ key: item.key, label: item.key }))
    ];
    for (const option of options) {
      const el = projectSelect.createEl("option", { text: option.label });
      el.value = option.key;
    }
    const lockedProject = this.selectedProject !== null ? this.selectedProject : null;
    const wanted = lockedProject ?? (options.some((item) => item.key === projectDraft) ? projectDraft : "");
    projectSelect.value = wanted;
    if (lockedProject !== null) projectSelect.disabled = true;
    projectSelect.addEventListener("change", () => {
      this.captureProject = projectSelect.value;
    });
    this.projectEl = projectSelect;
    const dueInput = capture.createEl("input");
    dueInput.type = "date";
    dueInput.setAttribute("aria-label", "\u622A\u6B62\u65E5\u671F\uFF08\u53EF\u9009\uFF09");
    dueInput.setAttribute("title", "\u622A\u6B62\u65E5\u671F\uFF08\u53EF\u9009\uFF09");
    dueInput.value = dueDraft;
    this.dueEl = dueInput;
    const add = capture.createEl("button", { text: "\u6DFB\u52A0", cls: "mod-cta" });
    const submit = async () => {
      if (!file) return;
      const text = input.value.trim();
      if (!text) return;
      const project = projectSelect.value || void 0;
      const ok = await this.host.capture(file, text, dueInput.value || void 0, project);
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
      "\u672A\u5F00\u59CB",
      todoTasks.length,
      prevCounts?.todo
    );
    const doingCol = this.createColumn(
      board,
      "doing",
      "circle-dot",
      "\u8FDB\u884C\u4E2D",
      doingTasks.length,
      prevCounts?.doing
    );
    const doneCol = this.createColumn(
      board,
      "done",
      "check-circle",
      "\u5DF2\u5B8C\u6210",
      done.length,
      prevCounts?.done
    );
    if (todoTasks.length === 0) {
      if (tasks.length === 0) {
        const empty = todoCol.body.createDiv({ cls: "todo-archiver-empty" });
        (0, import_obsidian2.setIcon)(
          empty.createDiv({ cls: "todo-archiver-empty-icon", attr: { "aria-hidden": "true" } }),
          "check-circle"
        );
        empty.createDiv({ cls: "todo-archiver-empty-text", text: "\u6CA1\u6709\u5F85\u529E\uFF0C\u8BB0\u4E00\u6761\uFF1F" });
        const action = empty.createEl("button", {
          cls: "todo-archiver-empty-action mod-cta",
          text: "\u8BB0\u4E00\u6761\u5F85\u529E"
        });
        action.type = "button";
        action.addEventListener("click", () => this.inputEl?.focus());
      } else {
        todoCol.body.createDiv({
          cls: "todo-archiver-col-empty",
          text: "\u628A\u5F85\u529E\u62D6\u5230\u8FD9\u91CC\uFF0C\u6216\u5728\u4E0A\u65B9\u8BB0\u4E00\u6761"
        });
      }
    } else {
      for (const task of todoTasks) this.createTaskRow(todoCol.body, task, file, today);
    }
    if (doingTasks.length === 0) {
      doingCol.body.createDiv({ cls: "todo-archiver-col-empty", text: "\u628A\u5F85\u529E\u62D6\u5230\u8FD9\u91CC\u5F00\u59CB\u505A" });
    } else {
      for (const task of doingTasks) this.createTaskRow(doingCol.body, task, file, today);
    }
    if (archiveExists) {
      const link = doneCol.header.createEl("button", { cls: "todo-archiver-link" });
      (0, import_obsidian2.setIcon)(
        link.createSpan({ cls: "todo-archiver-link-icon", attr: { "aria-hidden": "true" } }),
        "archive"
      );
      link.createSpan({ text: "\u6253\u5F00\u5F52\u6863" });
      link.addEventListener("click", () => void this.host.openArchive());
    }
    if (done.length === 0) {
      doneCol.body.createDiv({ cls: "todo-archiver-empty-done", text: "\u6700\u8FD1 7 \u5929\u8FD8\u6CA1\u6709\u5B8C\u6210\u9879" });
    } else {
      const doneList = doneCol.body.createDiv({ cls: "todo-archiver-done-list" });
      for (const entry of done) {
        const text = entryText(entry.line);
        const moving = this.takeMoving("done", text);
        const row = doneList.createDiv({
          cls: `todo-archiver-done${moving && !moving.from ? " todo-archiver-done-enter" : ""}${moving ? " todo-archiver-mark-draw" : ""}`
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
        (0, import_obsidian2.setIcon)(
          row.createSpan({ cls: "todo-archiver-done-mark", attr: { "aria-hidden": "true" } }),
          "check"
        );
        row.createSpan({ cls: "todo-archiver-done-text", text });
        row.createSpan({
          cls: "todo-archiver-done-date",
          text: shortDate(entry.time.slice(0, 10))
        });
        const restore = row.createEl("button", { cls: "todo-archiver-restore" });
        restore.type = "button";
        restore.dataset.focusKey = `restore:${text}`;
        restore.setAttribute("aria-label", `\u6062\u590D\u4E3A\u5F85\u529E\uFF1A${text}`);
        restore.setAttribute("title", "\u6062\u590D\u4E3A\u5F85\u529E");
        (0, import_obsidian2.setIcon)(restore, "undo-2");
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
  createColumn(board, key, icon, title, count, prevCount) {
    const col = board.createDiv({ cls: `todo-archiver-col todo-archiver-col-${key}` });
    const header = col.createDiv({ cls: "todo-archiver-list-header" });
    (0, import_obsidian2.setIcon)(
      header.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      icon
    );
    header.createDiv({ cls: "todo-archiver-section-title", text: title });
    const badge = header.createDiv({
      cls: "todo-archiver-badge",
      text: String(count),
      attr: { "aria-live": "polite" }
    });
    if (prevCount !== void 0 && prevCount !== count) {
      badge.classList.add("todo-archiver-badge-bump");
    }
    const body = col.createDiv({ cls: "todo-archiver-col-body" });
    this.bindDropTarget(col, key);
    return { col, header, body };
  }
  bindDropTarget(col, target) {
    col.addEventListener("dragover", (event) => {
      const drag = this.dragging;
      if (!drag || drag.from === target) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      this.contentEl.querySelectorAll(".todo-archiver-col-over").forEach((el) => el.classList.remove("todo-archiver-col-over"));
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
  async handleDrop(drag, target) {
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
  createTaskRow(parent, task, file, today) {
    const column = task.doing ? "doing" : "todo";
    const overdue = task.due ? task.due < today : false;
    const moving = this.takeMoving(column, task.text);
    const row = parent.createDiv({
      cls: `todo-archiver-row${task.doing ? " todo-archiver-row-doing" : ""}${overdue ? " todo-archiver-row-overdue" : ""}${moving && !moving.from ? " todo-archiver-row-enter" : ""}`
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
    box.setAttribute("aria-label", `\u6807\u8BB0\u5B8C\u6210\uFF1A${task.text}`);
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
          void this.host.complete(file, task.line, task.index).finally(() => this.scheduleRender());
        },
        reduce ? 0 : 180
      );
    });
    const body = row.createDiv({ cls: "todo-archiver-task", attr: { title: "\u70B9\u51FB\u7F16\u8F91" } });
    body.createDiv({ cls: "todo-archiver-text", text: task.text });
    if (task.due) {
      const label = dueLabel(task.due, today);
      body.createDiv({
        cls: `todo-archiver-task-due ${label.cls}`.trim(),
        text: label.text
      });
    }
    if (task.created) {
      body.createDiv({
        cls: "todo-archiver-task-date",
        text: `${shortDate(task.created)}\u6DFB\u52A0`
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
      task.doing ? `\u79FB\u56DE\u672A\u5F00\u59CB\uFF1A${task.text}` : `\u5F00\u59CB\u8FDB\u884C\uFF1A${task.text}`
    );
    toggle.setAttribute("title", task.doing ? "\u79FB\u56DE\u672A\u5F00\u59CB" : "\u5F00\u59CB\u8FDB\u884C");
    (0, import_obsidian2.setIcon)(toggle, task.doing ? "pause" : "play");
    toggle.addEventListener("click", () => {
      if (!file) return;
      const keyboard = toggle.matches(":focus-visible");
      toggle.disabled = true;
      if (keyboard) this.focusAfterRender = `status:${task.text}`;
      const target = task.doing ? "todo" : "doing";
      this.movingKey = { column: target, text: task.text, from: row.getBoundingClientRect() };
      void this.host.setStatus(file, task.line, task.index, target === "doing").then(() => this.render());
    });
    const edit = row.createEl("button", { cls: "todo-archiver-edit" });
    edit.type = "button";
    edit.dataset.focusKey = `edit:${task.text}`;
    edit.setAttribute("aria-label", `\u7F16\u8F91\uFF1A${task.text}`);
    edit.setAttribute("title", "\u7F16\u8F91\u5F85\u529E");
    (0, import_obsidian2.setIcon)(edit, "pencil");
    const start = () => {
      if (file) this.startEdit(row, body, box, edit, file, task);
    };
    body.addEventListener("click", start);
    edit.addEventListener("click", start);
    const del = row.createEl("button", { cls: "todo-archiver-delete" });
    del.type = "button";
    del.setAttribute("aria-label", `\u5220\u9664\uFF1A${task.text}`);
    del.setAttribute("title", "\u5220\u9664\u5F85\u529E");
    (0, import_obsidian2.setIcon)(del, "trash-2");
    del.addEventListener("click", () => {
      if (!file) return;
      const keyboard = del.matches(":focus-visible");
      del.disabled = true;
      if (keyboard) this.focusAfterRender = "capture";
      void this.host.remove(file, task.line, task.index).finally(() => this.scheduleRender());
    });
  }
  startEdit(row, body, box, editButton, file, task) {
    if (row.classList.contains("todo-archiver-row-editing")) return;
    row.classList.add("todo-archiver-row-editing");
    box.disabled = true;
    editButton.hidden = true;
    body.empty();
    const input = body.createEl("input", { cls: "todo-archiver-edit-input" });
    input.type = "text";
    input.value = task.text;
    input.setAttribute("aria-label", `\u7F16\u8F91\uFF1A${task.text}`);
    let finished = false;
    const finish = async (save) => {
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
  async readArchive() {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    return file instanceof import_obsidian2.TFile ? this.app.vault.read(file) : "";
  }
};

// src/main.ts
var TodoArchiverPlugin = class extends import_obsidian3.Plugin {
  constructor() {
    super(...arguments);
    this.sweeping = false;
    this.lastActivePath = null;
    this.projects = [];
    this.inboxName = INBOX_LABEL;
    this.lastRemindKey = "";
  }
  async onload() {
    const saved = await this.loadData();
    this.projects = Array.isArray(saved?.projects) ? saved.projects.filter((item) => item && typeof item.name === "string" && item.name.trim() !== "") : [];
    const inbox = typeof saved?.inboxName === "string" ? saved.inboxName.trim() : "";
    this.inboxName = inbox && !/[\r\n]/.test(inbox) && !/[📁📅➕✅]/.test(inbox) ? inbox : INBOX_LABEL;
    this.registerView(VIEW_TYPE, (leaf) => new TodoFileView(leaf, this));
    this.registerExtensions(["todo"], VIEW_TYPE);
    this.addRibbonIcon("list-todo", "\u6253\u5F00\u5F85\u529E", () => void this.openTodo());
    this.addCommand({
      id: "open-todo",
      name: "\u6253\u5F00\u5F85\u529E",
      callback: () => void this.openTodo()
    });
    this.addCommand({
      id: "capture-todo",
      name: "\u6355\u83B7\u5F85\u529E",
      callback: () => void this.openTodo(true)
    });
    this.addCommand({
      id: "archive-completed",
      name: "\u7ACB\u5373\u5F52\u6863\u5DF2\u5B8C\u6210\u5F85\u529E",
      callback: () => void this.sweep(TODO_PATH)
    });
    this.lastActivePath = this.app.workspace.getActiveFile()?.path ?? null;
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        const current = this.app.workspace.getActiveFile()?.path ?? null;
        if (this.lastActivePath?.endsWith(".todo") && current !== this.lastActivePath) {
          void this.sweep(this.lastActivePath);
        }
        this.lastActivePath = current;
      })
    );
    this.app.workspace.onLayoutReady(() => {
      this.app.workspace.getLeavesOfType("todo-archiver-panel").forEach((leaf) => leaf.detach());
      void this.convertOpenMarkdownViews();
      void this.sweep(TODO_PATH);
      void this.remindDue();
    });
  }
  async capture(file, text, due, project) {
    try {
      const typedProject = taskProject(text);
      const clean = stripProject(stripDue(text));
      if (!clean) {
        new import_obsidian3.Notice("\u5F85\u529E\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A");
        return false;
      }
      const finalDue = due || dueDate(text);
      const finalProject = project || typedProject || void 0;
      await this.app.vault.process(
        file,
        (data) => appendTask(
          data,
          clean,
          formatStamp(/* @__PURE__ */ new Date()).slice(0, 10),
          finalDue ?? void 0,
          finalProject
        )
      );
      return true;
    } catch (error) {
      new import_obsidian3.Notice(`\u6355\u83B7\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  getProjects() {
    return this.projects.map((item) => ({ ...item }));
  }
  getInboxName() {
    return this.inboxName;
  }
  async renameInbox(name) {
    try {
      this.inboxName = name;
      await this.persist();
      return true;
    } catch (error) {
      new import_obsidian3.Notice(`\u91CD\u547D\u540D\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  persist() {
    return this.saveData({ projects: this.projects, inboxName: this.inboxName });
  }
  async saveProject(meta, previousName) {
    try {
      const index = this.projects.findIndex(
        (item) => item.name === (previousName ?? meta.name)
      );
      if (previousName && previousName !== meta.name) {
        await this.rewriteProject(TODO_PATH, previousName, meta.name);
        await this.rewriteProject(ARCHIVE_PATH, previousName, meta.name);
      }
      if (index >= 0) this.projects[index] = meta;
      else this.projects.push(meta);
      await this.persist();
      return true;
    } catch (error) {
      new import_obsidian3.Notice(`\u4FDD\u5B58\u9879\u76EE\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  async deleteProject(name) {
    try {
      await this.stripProjectInFile(TODO_PATH, name);
      await this.stripProjectInFile(ARCHIVE_PATH, name);
      this.projects = this.projects.filter((item) => item.name !== name);
      await this.persist();
      return true;
    } catch (error) {
      new import_obsidian3.Notice(`\u5220\u9664\u9879\u76EE\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  async remindDue() {
    try {
      const todo = this.app.vault.getAbstractFileByPath(TODO_PATH);
      if (!(todo instanceof import_obsidian3.TFile)) return;
      const content = await this.app.vault.read(todo);
      const today = formatStamp(/* @__PURE__ */ new Date()).slice(0, 10);
      const open = openTasks(content);
      const overdue = open.filter((task) => task.due !== null && task.due < today).length;
      const dueToday = open.filter((task) => task.due === today).length;
      if (overdue === 0 && dueToday === 0) return;
      const key = `${today}:${overdue}:${dueToday}`;
      if (this.lastRemindKey === key) return;
      this.lastRemindKey = key;
      const parts = [];
      if (overdue > 0) parts.push(`${overdue} \u6761\u5DF2\u903E\u671F`);
      if (dueToday > 0) parts.push(`${dueToday} \u6761\u4ECA\u5929\u5230\u671F`);
      const frag = document.createDocumentFragment();
      frag.appendChild(document.createTextNode(`\u5F85\u529E\u63D0\u9192\uFF1A${parts.join("\uFF0C")}`));
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.textContent = "\u6253\u5F00\u5F85\u529E";
      openBtn.className = "mod-cta";
      openBtn.style.marginLeft = "10px";
      let notice = null;
      openBtn.addEventListener("click", () => {
        notice?.hide();
        void this.openTodo();
      });
      frag.appendChild(openBtn);
      notice = new import_obsidian3.Notice(frag, 8e3);
    } catch {
    }
  }
  async rewriteProject(path, from, to) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian3.TFile)) return;
    await this.app.vault.process(file, (data) => renameProjectContent(data, from, to));
  }
  async stripProjectInFile(path, name) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian3.TFile)) return;
    await this.app.vault.process(file, (data) => stripProjectFromContent(data, name));
  }
  async complete(file, line, index) {
    try {
      await this.app.vault.process(
        file,
        (data) => completeTask(data, line, index, formatStamp(/* @__PURE__ */ new Date()))
      );
      await this.sweep(file.path);
    } catch (error) {
      new import_obsidian3.Notice(`\u5B8C\u6210\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async setStatus(file, line, index, doing) {
    try {
      await this.app.vault.process(file, (data) => setTaskDoing(data, line, index, doing));
    } catch (error) {
      new import_obsidian3.Notice(`\u66F4\u65B0\u72B6\u6001\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async edit(file, line, index, text) {
    try {
      await this.app.vault.process(file, (data) => editTaskText(data, line, index, text));
    } catch (error) {
      new import_obsidian3.Notice(`\u7F16\u8F91\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async remove(file, line, index) {
    try {
      let removed = false;
      await this.app.vault.process(file, (data) => {
        const next = deleteTask(data, line, index);
        removed = next !== data;
        return next;
      });
      if (!removed) {
        new import_obsidian3.Notice("\u5F85\u529E\u5DF2\u53D8\u5316\uFF0C\u672A\u5220\u9664");
        return;
      }
      this.showUndoDelete(file, line, index);
    } catch (error) {
      new import_obsidian3.Notice(`\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async restore(line, doing = false) {
    try {
      const archive = this.archiveFile();
      let source = null;
      if (archive) {
        const data = await this.app.vault.read(archive);
        if (removeExactLines(data, [line]) !== data) source = archive;
      }
      const todo = await this.ensureFile(TODO_PATH);
      if (!source) {
        const data = await this.app.vault.read(todo);
        if (removeExactLines(data, [line]) === data) {
          new import_obsidian3.Notice("\u6CA1\u6709\u627E\u5230\u8FD9\u6761\u5B8C\u6210\u8BB0\u5F55");
          return;
        }
        source = todo;
      }
      await this.app.vault.process(todo, (data) => appendLine(data, reopenLine(line, doing)));
      let removed = await this.removeLineFrom(source, line);
      if (!removed && source !== archive && archive) {
        removed = await this.removeLineFrom(archive, line);
      }
      new import_obsidian3.Notice(removed ? "\u5DF2\u6062\u590D\u4E3A\u5F85\u529E" : "\u5DF2\u6062\u590D\u4E3A\u5F85\u529E\uFF08\u539F\u5B8C\u6210\u8BB0\u5F55\u672A\u5220\u9664\uFF09");
    } catch (error) {
      new import_obsidian3.Notice(`\u6062\u590D\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  showUndoDelete(file, line, index) {
    const text = openTaskText(line);
    let undone = false;
    let notice = null;
    const frag = document.createDocumentFragment();
    frag.appendChild(document.createTextNode(`\u5DF2\u5220\u9664\u300C${text}\u300D`));
    const undo = document.createElement("button");
    undo.type = "button";
    undo.textContent = "\u64A4\u9500";
    undo.className = "mod-cta";
    undo.style.marginLeft = "10px";
    undo.addEventListener("click", () => {
      if (undone || !notice) return;
      undone = true;
      undo.disabled = true;
      notice.hide();
      void this.undoDelete(file, line, index);
    });
    frag.appendChild(undo);
    notice = new import_obsidian3.Notice(frag, 6e3);
  }
  async undoDelete(file, line, index) {
    try {
      await this.app.vault.process(file, (data) => restoreTask(data, line, index));
      new import_obsidian3.Notice("\u5DF2\u64A4\u9500\u5220\u9664");
    } catch (error) {
      new import_obsidian3.Notice(`\u64A4\u9500\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  archiveFile() {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    return file instanceof import_obsidian3.TFile ? file : null;
  }
  async removeLineFrom(file, line) {
    if (!file) return false;
    let removed = false;
    await this.app.vault.process(file, (data) => {
      const next = removeExactLines(data, [line]);
      removed = next !== data;
      return next;
    });
    return removed;
  }
  async openArchive() {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    if (!(file instanceof import_obsidian3.TFile)) {
      new import_obsidian3.Notice("\u5F52\u6863\u7B14\u8BB0\u8FD8\u4E0D\u5B58\u5728");
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
  }
  async openTodo(focusInput = false) {
    const found = this.app.vault.getAbstractFileByPath(TODO_PATH);
    const file = found instanceof import_obsidian3.TFile ? found : await this.ensureFile(TODO_PATH);
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => leaf.view.file?.path === TODO_PATH);
    if (existing) {
      await this.app.workspace.revealLeaf(existing);
    } else {
      await this.app.workspace.getLeaf("tab").openFile(file);
    }
    if (focusInput) {
      this.app.workspace.getActiveViewOfType(TodoFileView)?.focusCapture();
    }
  }
  async convertOpenMarkdownViews() {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view.file?.path === TODO_PATH) {
        await leaf.setViewState({ type: VIEW_TYPE, state: { file: TODO_PATH }, active: true });
      }
    }
  }
  async sweep(path) {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const todo = this.app.vault.getAbstractFileByPath(path);
      if (!(todo instanceof import_obsidian3.TFile)) return;
      const stamp = formatStamp(/* @__PURE__ */ new Date());
      const original = await this.app.vault.read(todo);
      if (prepareTodo(original, stamp) !== original) {
        await this.app.vault.process(todo, (data) => prepareTodo(data, stamp));
      }
      const current = await this.app.vault.read(todo);
      const entries = completedEntries(current);
      if (entries.length === 0) return;
      const archive = await this.ensureFile(ARCHIVE_PATH);
      await this.app.vault.process(archive, (data) => insertArchive(data, entries));
      await this.app.vault.process(
        todo,
        (data) => removeExactLines(
          data,
          entries.map((entry) => entry.line)
        )
      );
      new import_obsidian3.Notice(`\u5DF2\u5F52\u6863 ${entries.length} \u6761\u5B8C\u6210\u9879`);
    } catch (error) {
      new import_obsidian3.Notice(`\u5F52\u6863\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.sweeping = false;
    }
  }
  async ensureFile(path) {
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof import_obsidian3.TFile) return existing;
    try {
      return await this.app.vault.create(path, "");
    } catch (error) {
      const created = this.app.vault.getAbstractFileByPath(path);
      if (created instanceof import_obsidian3.TFile) return created;
      throw error;
    }
  }
};
