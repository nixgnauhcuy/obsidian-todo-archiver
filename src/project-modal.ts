import { App, Modal, Notice, Setting } from "obsidian";
import { PROJECT_COLORS } from "./core";
import type { ProjectMeta } from "./core";

export type ProjectModalOptions = {
  initial: ProjectMeta;
  previousName?: string;
  existingNames: string[];
  inboxMode?: boolean;
  onSubmit: (meta: ProjectMeta, previousName?: string) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

export class ProjectModal extends Modal {
  private readonly opts: ProjectModalOptions;

  constructor(app: App, opts: ProjectModalOptions) {
    super(app);
    this.opts = opts;
  }

  onOpen(): void {
    const { contentEl } = this;
    const { initial, previousName, inboxMode } = this.opts;
    contentEl.empty();
    contentEl.createEl("h2", {
      text: inboxMode ? "重命名收件箱" : previousName ? "编辑项目" : "新建项目",
    });

    const draft: ProjectMeta = { ...initial };
    const fallbackColor = PROJECT_COLORS[0].key;
    if (!PROJECT_COLORS.some((item) => item.key === draft.color)) draft.color = fallbackColor;

    new Setting(contentEl).setName("名称").addText((text) => {
      text.setPlaceholder("例如：智能小车项目").setValue(draft.name);
      text.inputEl.maxLength = 60;
      text.onChange((value) => (draft.name = value));
    });

    if (!inboxMode) {
      new Setting(contentEl).setName("描述").addText((text) => {
        text.setPlaceholder("可选").setValue(draft.desc);
        text.onChange((value) => (draft.desc = value));
      });

      new Setting(contentEl).setName("截止日期").addText((text) => {
        text.inputEl.type = "date";
        text.setValue(draft.due);
        text.onChange((value) => (draft.due = value));
      });

      new Setting(contentEl).setName("颜色").addDropdown((dropdown) => {
        for (const color of PROJECT_COLORS) dropdown.addOption(color.key, color.label);
        dropdown.setValue(draft.color);
        dropdown.onChange((value) => (draft.color = value));
      });
    }

    const actions = new Setting(contentEl);
    if (!inboxMode && previousName && this.opts.onDelete) {
      actions.addButton((button) =>
        button
          .setButtonText("删除项目")
          .setWarning()
          .onClick(() => {
            this.close();
            void this.opts.onDelete?.();
          }),
      );
    }
    actions.addButton((button) => button.setButtonText("取消").onClick(() => this.close()));
    actions.addButton((button) =>
      button
        .setButtonText("保存")
        .setCta()
        .onClick(() => {
          const name = draft.name.trim();
          if (!name) {
            new Notice(inboxMode ? "名称不能为空" : "项目名称不能为空");
            return;
          }
          if (/[\r\n]/.test(name) || /[📁📅➕✅]/.test(name)) {
            new Notice("名称不能包含换行或 📁 📅 ➕ ✅");
            return;
          }
          if (name !== previousName && this.opts.existingNames.includes(name)) {
            new Notice("已存在同名项目");
            return;
          }
          const meta: ProjectMeta = {
            name,
            color: draft.color,
            desc: draft.desc.trim(),
            due: draft.due.trim(),
          };
          this.close();
          void this.opts.onSubmit(meta, previousName);
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
