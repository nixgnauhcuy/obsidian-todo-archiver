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
var import_obsidian2 = require("obsidian");

// src/core.ts
var TODO_PATH = "TODO.todo";
var ARCHIVE_PATH = "TODO-Archive.md";
var TASK_RE = /^- \[[ xX]\] /;
var CHECKED_RE = /^- \[[xX]\] /;
var STAMP_ANY_RE = / ✅ (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/;
var STAMP_END_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
var STAMP_ALL_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}/g;
var CREATED_RE = / ➕ (\d{4}-\d{2}-\d{2})/;
var CREATED_ALL_RE = / ➕ \d{4}-\d{2}-\d{2}/g;
var DUE_RE = /(?:^| )📅 (\d{4}-\d{2}-\d{2})/;
var DUE_ALL_RE = /(?:^| )📅 \d{4}-\d{2}-\d{2}/g;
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
function appendTask(content, text, created, due) {
  const line = `- [ ] ${text}${due ? ` \u{1F4C5} ${due}` : ""}${created ? ` \u2795 ${created}` : ""}`;
  return appendLine(content, line);
}
function dueDate(line) {
  return line.match(DUE_RE)?.[1] ?? null;
}
function stripDue(text) {
  return text.replace(DUE_ALL_RE, "").trim();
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
function openTaskText(line) {
  return line.replace(/^- \[ \] /, "").replace(DUE_ALL_RE, "").replace(CREATED_ALL_RE, "").trim();
}
function openTasks(content) {
  const tasks = [];
  content.split("\n").forEach((line, index) => {
    const match = line.match(/^- \[ \] (.*)$/);
    if (!match) return;
    const created = match[1].match(CREATED_RE)?.[1] ?? null;
    const due = match[1].match(DUE_RE)?.[1] ?? null;
    tasks.push({
      line,
      text: openTaskText(line),
      index,
      created,
      due
    });
  });
  return tasks;
}
function completeTask(content, line, index, stamp) {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !/^- \[ \] /.test(lines[at])) return content;
  lines[at] = reconcileLine(lines[at].replace(/^- \[ \] /, "- [x] "), stamp);
  return lines.join("\n");
}
function editTaskText(content, line, index, text) {
  const typedDue = dueDate(text);
  const clean = stripDue(text);
  if (!clean) return content;
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !/^- \[ \] /.test(lines[at])) return content;
  const created = lines[at].match(CREATED_RE)?.[1];
  const due = typedDue ?? lines[at].match(DUE_RE)?.[1];
  lines[at] = `- [ ] ${clean}${due ? ` \u{1F4C5} ${due}` : ""}${created ? ` \u2795 ${created}` : ""}`;
  return lines.join("\n");
}
function deleteTask(content, line, index) {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !/^- \[ \] /.test(lines[at])) return content;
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
function reopenLine(line) {
  return line.replace(/^- \[[xX]\] /, "- [ ] ").replace(STAMP_ALL_RE, "").replace(/\s+$/, "");
}
function entryText(line) {
  return line.replace(/^- \[[xX]\] /, "").replace(STAMP_ANY_RE, "").replace(DUE_ALL_RE, "").replace(CREATED_ALL_RE, "").trim();
}
function recentCompleted(todo, archive, since) {
  const seen = /* @__PURE__ */ new Set();
  return [...completedEntries(todo), ...completedEntries(archive)].filter((entry) => entry.time.slice(0, 10) >= since).sort((a, b) => b.time.localeCompare(a.time)).filter((entry) => {
    if (seen.has(entry.line)) return false;
    seen.add(entry.line);
    return true;
  });
}

// src/view.ts
var import_obsidian = require("obsidian");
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
var TodoFileView = class extends import_obsidian.FileView {
  constructor(leaf, host) {
    super(leaf);
    this.renderToken = 0;
    this.refreshTimer = null;
    this.inputEl = null;
    this.dueEl = null;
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
  }
  async onUnloadFile(_file) {
  }
  async onClose() {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    this.inputEl = null;
    this.dueEl = null;
    this.contentEl.empty();
  }
  focusCapture() {
    window.setTimeout(() => this.inputEl?.focus(), 0);
  }
  scheduleRender() {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => void this.render(), 200);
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
    const tasks = openTasks(todo);
    const now = /* @__PURE__ */ new Date();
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
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
    ).slice(0, 10);
    const done = recentCompleted(todo, archive, since);
    const doneToday = done.filter((entry) => entry.time.startsWith(today));
    const total = tasks.length + doneToday.length;
    const percent = total === 0 ? 0 : Math.round(doneToday.length / total * 100);
    const archiveExists = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH) instanceof import_obsidian.TFile;
    const draft = this.inputEl?.value ?? "";
    const dueDraft = this.dueEl?.value ?? "";
    this.contentEl.empty();
    const root = this.contentEl.createDiv({ cls: "todo-archiver-page" });
    const header = root.createDiv({ cls: "todo-archiver-header" });
    const heading = header.createDiv({ cls: "todo-archiver-heading" });
    heading.createDiv({ cls: "todo-archiver-title", text: "\u5F85\u529E" });
    const date = heading.createDiv({ cls: "todo-archiver-date" });
    (0, import_obsidian.setIcon)(
      date.createSpan({ cls: "todo-archiver-date-icon", attr: { "aria-hidden": "true" } }),
      "calendar"
    );
    const weekday = now.toLocaleDateString("zh-CN", { weekday: "long" });
    date.createSpan({ text: `${now.getMonth() + 1}\u6708${now.getDate()}\u65E5 \xB7 ${weekday}` });
    const progress = header.createDiv({ cls: "todo-archiver-progress" });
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
      text: `\u5B8C\u6210 ${doneToday.length} \xB7 \u5269\u4F59 ${tasks.length}`
    });
    const capture = root.createDiv({ cls: "todo-archiver-capture" });
    (0, import_obsidian.setIcon)(
      capture.createSpan({ cls: "todo-archiver-capture-icon", attr: { "aria-hidden": "true" } }),
      "plus"
    );
    const input = capture.createEl("input");
    input.type = "text";
    input.placeholder = "\u8BB0\u4E00\u6761\u5F85\u529E\u2026";
    input.setAttribute("aria-label", "\u65B0\u5F85\u529E");
    input.value = draft;
    this.inputEl = input;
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
      const ok = await this.host.capture(file, text, dueInput.value || void 0);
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
    (0, import_obsidian.setIcon)(
      listHeader.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "list-todo"
    );
    listHeader.createDiv({ cls: "todo-archiver-section-title", text: "\u5F85\u529E\u9879" });
    listHeader.createDiv({ cls: "todo-archiver-badge", text: String(tasks.length) });
    if (tasks.length === 0) {
      const empty = list.createDiv({ cls: "todo-archiver-empty" });
      (0, import_obsidian.setIcon)(
        empty.createDiv({ cls: "todo-archiver-empty-icon", attr: { "aria-hidden": "true" } }),
        "check-circle"
      );
      empty.createDiv({ cls: "todo-archiver-empty-text", text: "\u6CA1\u6709\u5F85\u529E\uFF0C\u8BB0\u4E00\u6761\uFF1F" });
    } else {
      for (const task of tasks) {
        const overdue = task.due ? task.due < today : false;
        const row = list.createDiv({
          cls: `todo-archiver-row${overdue ? " todo-archiver-row-overdue" : ""}`
        });
        const check = row.createEl("label", { cls: "todo-archiver-checkbox" });
        const box = check.createEl("input");
        box.type = "checkbox";
        box.setAttribute("aria-label", `\u6807\u8BB0\u5B8C\u6210\uFF1A${task.text}`);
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
        const edit = row.createEl("button", { cls: "todo-archiver-edit" });
        edit.type = "button";
        edit.setAttribute("aria-label", `\u7F16\u8F91\uFF1A${task.text}`);
        edit.setAttribute("title", "\u7F16\u8F91\u5F85\u529E");
        (0, import_obsidian.setIcon)(edit, "pencil");
        const start = () => {
          if (file) this.startEdit(row, body, box, edit, file, task);
        };
        body.addEventListener("click", start);
        edit.addEventListener("click", start);
        const del = row.createEl("button", { cls: "todo-archiver-delete" });
        del.type = "button";
        del.setAttribute("aria-label", `\u5220\u9664\uFF1A${task.text}`);
        del.setAttribute("title", "\u5220\u9664\u5F85\u529E");
        (0, import_obsidian.setIcon)(del, "trash-2");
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
    (0, import_obsidian.setIcon)(
      sectionHeader.createSpan({ cls: "todo-archiver-section-icon", attr: { "aria-hidden": "true" } }),
      "history"
    );
    sectionHeader.createDiv({ cls: "todo-archiver-section-title", text: "\u6700\u8FD1 7 \u5929\u5B8C\u6210" });
    sectionHeader.createDiv({ cls: "todo-archiver-badge", text: String(done.length) });
    if (archiveExists) {
      const link = sectionHeader.createEl("button", { cls: "todo-archiver-link" });
      (0, import_obsidian.setIcon)(
        link.createSpan({ cls: "todo-archiver-link-icon", attr: { "aria-hidden": "true" } }),
        "archive"
      );
      link.createSpan({ text: "\u6253\u5F00\u5F52\u6863" });
      link.addEventListener("click", () => void this.host.openArchive());
    }
    if (done.length === 0) {
      section.createDiv({ cls: "todo-archiver-empty-done", text: "\u6700\u8FD1 7 \u5929\u8FD8\u6CA1\u6709\u5B8C\u6210\u9879" });
    } else {
      const doneList = section.createDiv({ cls: "todo-archiver-done-list" });
      for (const entry of done) {
        const row = doneList.createDiv({ cls: "todo-archiver-done" });
        (0, import_obsidian.setIcon)(
          row.createSpan({ cls: "todo-archiver-done-mark", attr: { "aria-hidden": "true" } }),
          "check"
        );
        const text = entryText(entry.line);
        row.createSpan({ cls: "todo-archiver-done-text", text });
        row.createSpan({
          cls: "todo-archiver-done-date",
          text: shortDate(entry.time.slice(0, 10))
        });
        const restore = row.createEl("button", { cls: "todo-archiver-restore" });
        restore.type = "button";
        restore.setAttribute("aria-label", `\u6062\u590D\u4E3A\u5F85\u529E\uFF1A${text}`);
        restore.setAttribute("title", "\u6062\u590D\u4E3A\u5F85\u529E");
        (0, import_obsidian.setIcon)(restore, "undo-2");
        restore.addEventListener("click", () => {
          restore.disabled = true;
          void this.host.restore(entry.line).finally(() => this.scheduleRender());
        });
      }
    }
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
  async readArchive() {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    return file instanceof import_obsidian.TFile ? this.app.vault.read(file) : "";
  }
};

// src/main.ts
var TodoArchiverPlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.sweeping = false;
    this.lastActivePath = null;
  }
  async onload() {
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
    });
  }
  async capture(file, text, due) {
    try {
      const clean = stripDue(text);
      if (!clean) {
        new import_obsidian2.Notice("\u5F85\u529E\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A");
        return false;
      }
      const finalDue = due || dueDate(text);
      await this.app.vault.process(
        file,
        (data) => appendTask(
          data,
          clean,
          formatStamp(/* @__PURE__ */ new Date()).slice(0, 10),
          finalDue ?? void 0
        )
      );
      return true;
    } catch (error) {
      new import_obsidian2.Notice(`\u6355\u83B7\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  async complete(file, line, index) {
    try {
      await this.app.vault.process(
        file,
        (data) => completeTask(data, line, index, formatStamp(/* @__PURE__ */ new Date()))
      );
      await this.sweep(file.path);
    } catch (error) {
      new import_obsidian2.Notice(`\u5B8C\u6210\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async edit(file, line, index, text) {
    try {
      await this.app.vault.process(file, (data) => editTaskText(data, line, index, text));
    } catch (error) {
      new import_obsidian2.Notice(`\u7F16\u8F91\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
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
        new import_obsidian2.Notice("\u5F85\u529E\u5DF2\u53D8\u5316\uFF0C\u672A\u5220\u9664");
        return;
      }
      this.showUndoDelete(file, line, index);
    } catch (error) {
      new import_obsidian2.Notice(`\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  async restore(line) {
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
          new import_obsidian2.Notice("\u6CA1\u6709\u627E\u5230\u8FD9\u6761\u5B8C\u6210\u8BB0\u5F55");
          return;
        }
        source = todo;
      }
      await this.app.vault.process(todo, (data) => appendLine(data, reopenLine(line)));
      let removed = await this.removeLineFrom(source, line);
      if (!removed && source !== archive && archive) {
        removed = await this.removeLineFrom(archive, line);
      }
      new import_obsidian2.Notice(removed ? "\u5DF2\u6062\u590D\u4E3A\u5F85\u529E" : "\u5DF2\u6062\u590D\u4E3A\u5F85\u529E\uFF08\u539F\u5B8C\u6210\u8BB0\u5F55\u672A\u5220\u9664\uFF09");
    } catch (error) {
      new import_obsidian2.Notice(`\u6062\u590D\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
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
    notice = new import_obsidian2.Notice(frag, 6e3);
  }
  async undoDelete(file, line, index) {
    try {
      await this.app.vault.process(file, (data) => restoreTask(data, line, index));
      new import_obsidian2.Notice("\u5DF2\u64A4\u9500\u5220\u9664");
    } catch (error) {
      new import_obsidian2.Notice(`\u64A4\u9500\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }
  archiveFile() {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    return file instanceof import_obsidian2.TFile ? file : null;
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
    if (!(file instanceof import_obsidian2.TFile)) {
      new import_obsidian2.Notice("\u5F52\u6863\u7B14\u8BB0\u8FD8\u4E0D\u5B58\u5728");
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
  }
  async openTodo(focusInput = false) {
    const found = this.app.vault.getAbstractFileByPath(TODO_PATH);
    const file = found instanceof import_obsidian2.TFile ? found : await this.ensureFile(TODO_PATH);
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
      if (!(todo instanceof import_obsidian2.TFile)) return;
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
      new import_obsidian2.Notice(`\u5DF2\u5F52\u6863 ${entries.length} \u6761\u5B8C\u6210\u9879`);
    } catch (error) {
      new import_obsidian2.Notice(`\u5F52\u6863\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.sweeping = false;
    }
  }
  async ensureFile(path) {
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof import_obsidian2.TFile) return existing;
    try {
      return await this.app.vault.create(path, "");
    } catch (error) {
      const created = this.app.vault.getAbstractFileByPath(path);
      if (created instanceof import_obsidian2.TFile) return created;
      throw error;
    }
  }
};
