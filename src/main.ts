import { MarkdownView, Notice, Plugin, TFile } from "obsidian";
import {
  ARCHIVE_PATH,
  TODO_PATH,
  appendLine,
  appendTask,
  completeTask as completeTaskLine,
  completedEntries,
  deleteTask,
  dueDate,
  editTaskText,
  formatStamp,
  insertArchive,
  openTaskText,
  prepareTodo,
  removeExactLines,
  reopenLine,
  restoreTask,
  stripDue,
} from "./core";
import { TodoFileView, VIEW_TYPE } from "./view";
import type { TodoHost } from "./view";

export default class TodoArchiverPlugin extends Plugin implements TodoHost {
  private sweeping = false;
  private lastActivePath: string | null = null;

  async onload(): Promise<void> {
    this.registerView(VIEW_TYPE, (leaf) => new TodoFileView(leaf, this));
    this.registerExtensions(["todo"], VIEW_TYPE);

    this.addRibbonIcon("list-todo", "打开待办", () => void this.openTodo());
    this.addCommand({
      id: "open-todo",
      name: "打开待办",
      callback: () => void this.openTodo(),
    });
    this.addCommand({
      id: "capture-todo",
      name: "捕获待办",
      callback: () => void this.openTodo(true),
    });
    this.addCommand({
      id: "archive-completed",
      name: "立即归档已完成待办",
      callback: () => void this.sweep(TODO_PATH),
    });

    this.lastActivePath = this.app.workspace.getActiveFile()?.path ?? null;

    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        const current = this.app.workspace.getActiveFile()?.path ?? null;
        if (this.lastActivePath?.endsWith(".todo") && current !== this.lastActivePath) {
          void this.sweep(this.lastActivePath);
        }
        this.lastActivePath = current;
      }),
    );

    this.app.workspace.onLayoutReady(() => {
      this.app.workspace.getLeavesOfType("todo-archiver-panel").forEach((leaf) => leaf.detach());
      void this.convertOpenMarkdownViews();
      void this.sweep(TODO_PATH);
    });
  }

  async capture(file: TFile, text: string, due?: string): Promise<boolean> {
    try {
      const clean = stripDue(text);
      if (!clean) {
        new Notice("待办内容不能为空");
        return false;
      }
      const finalDue = due || dueDate(text);
      await this.app.vault.process(file, (data) =>
        appendTask(
          data,
          clean,
          formatStamp(new Date()).slice(0, 10),
          finalDue ?? undefined,
        ),
      );
      return true;
    } catch (error) {
      new Notice(`捕获失败：${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  async complete(file: TFile, line: string, index: number): Promise<void> {
    try {
      await this.app.vault.process(file, (data) =>
        completeTaskLine(data, line, index, formatStamp(new Date())),
      );
      await this.sweep(file.path);
    } catch (error) {
      new Notice(`完成失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async edit(file: TFile, line: string, index: number, text: string): Promise<void> {
    try {
      await this.app.vault.process(file, (data) => editTaskText(data, line, index, text));
    } catch (error) {
      new Notice(`编辑失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async remove(file: TFile, line: string, index: number): Promise<void> {
    try {
      let removed = false;
      await this.app.vault.process(file, (data) => {
        const next = deleteTask(data, line, index);
        removed = next !== data;
        return next;
      });
      if (!removed) {
        new Notice("待办已变化，未删除");
        return;
      }
      this.showUndoDelete(file, line, index);
    } catch (error) {
      new Notice(`删除失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async restore(line: string): Promise<void> {
    try {
      const archive = this.archiveFile();
      let source: TFile | null = null;
      if (archive) {
        const data = await this.app.vault.read(archive);
        if (removeExactLines(data, [line]) !== data) source = archive;
      }

      const todo = await this.ensureFile(TODO_PATH);
      if (!source) {
        const data = await this.app.vault.read(todo);
        if (removeExactLines(data, [line]) === data) {
          new Notice("没有找到这条完成记录");
          return;
        }
        source = todo;
      }

      await this.app.vault.process(todo, (data) => appendLine(data, reopenLine(line)));
      let removed = await this.removeLineFrom(source, line);
      if (!removed && source !== archive && archive) {
        removed = await this.removeLineFrom(archive, line);
      }
      new Notice(removed ? "已恢复为待办" : "已恢复为待办（原完成记录未删除）");
    } catch (error) {
      new Notice(`恢复失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private showUndoDelete(file: TFile, line: string, index: number): void {
    const text = openTaskText(line);
    let undone = false;
    let notice: Notice | null = null;
    const frag = document.createDocumentFragment();
    frag.appendChild(document.createTextNode(`已删除「${text}」`));
    const undo = document.createElement("button");
    undo.type = "button";
    undo.textContent = "撤销";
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
    notice = new Notice(frag, 6000);
  }

  private async undoDelete(file: TFile, line: string, index: number): Promise<void> {
    try {
      await this.app.vault.process(file, (data) => restoreTask(data, line, index));
      new Notice("已撤销删除");
    } catch (error) {
      new Notice(`撤销删除失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private archiveFile(): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    return file instanceof TFile ? file : null;
  }

  private async removeLineFrom(file: TFile | null, line: string): Promise<boolean> {
    if (!file) return false;
    let removed = false;
    await this.app.vault.process(file, (data) => {
      const next = removeExactLines(data, [line]);
      removed = next !== data;
      return next;
    });
    return removed;
  }

  async openArchive(): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(ARCHIVE_PATH);
    if (!(file instanceof TFile)) {
      new Notice("归档笔记还不存在");
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
  }

  private async openTodo(focusInput = false): Promise<void> {
    const found = this.app.vault.getAbstractFileByPath(TODO_PATH);
    const file = found instanceof TFile ? found : await this.ensureFile(TODO_PATH);

    const existing = this.app.workspace
      .getLeavesOfType(VIEW_TYPE)
      .find((leaf) => (leaf.view as TodoFileView).file?.path === TODO_PATH);

    if (existing) {
      await this.app.workspace.revealLeaf(existing);
    } else {
      await this.app.workspace.getLeaf("tab").openFile(file);
    }

    if (focusInput) {
      this.app.workspace.getActiveViewOfType(TodoFileView)?.focusCapture();
    }
  }

  private async convertOpenMarkdownViews(): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view as MarkdownView;
      if (view.file?.path === TODO_PATH) {
        await leaf.setViewState({ type: VIEW_TYPE, state: { file: TODO_PATH }, active: true });
      }
    }
  }

  private async sweep(path: string): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const todo = this.app.vault.getAbstractFileByPath(path);
      if (!(todo instanceof TFile)) return;

      const stamp = formatStamp(new Date());
      const original = await this.app.vault.read(todo);
      if (prepareTodo(original, stamp) !== original) {
        await this.app.vault.process(todo, (data) => prepareTodo(data, stamp));
      }

      const current = await this.app.vault.read(todo);
      const entries = completedEntries(current);
      if (entries.length === 0) return;

      const archive = await this.ensureFile(ARCHIVE_PATH);
      await this.app.vault.process(archive, (data) => insertArchive(data, entries));
      await this.app.vault.process(todo, (data) =>
        removeExactLines(
          data,
          entries.map((entry) => entry.line),
        ),
      );

      new Notice(`已归档 ${entries.length} 条完成项`);
    } catch (error) {
      new Notice(`归档失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.sweeping = false;
    }
  }

  private async ensureFile(path: string): Promise<TFile> {
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) return existing;
    try {
      return await this.app.vault.create(path, "");
    } catch (error) {
      const created = this.app.vault.getAbstractFileByPath(path);
      if (created instanceof TFile) return created;
      throw error;
    }
  }
}