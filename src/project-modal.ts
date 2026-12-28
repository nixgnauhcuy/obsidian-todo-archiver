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

    let nameInput!: HTMLInputElement;
    new Setting(contentEl).setName("名称").addText((text) => {
      nameInput = text.inputEl;
      text.setPlaceholder("例如：智能小车项目").setValue(draft.name);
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
      const fail = (message: string) => {
        new Notice(message);
        nameInput.setAttribute("aria-invalid", "true");
        nameInput.focus();
      };
      if (!name) {
        fail(inboxMode ? "名称不能为空" : "项目名称不能为空");
        return;
      }
      if (/[\r\n]/.test(name) || /[📁📅➕✅]/.test(name)) {
        fail("名称不能包含换行或 📁 📅 ➕ ✅");
        return;
      }
      if (name !== previousName && this.opts.existingNames.includes(name)) {
        fail("已存在同名项目");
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
    };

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

      const colorSetting = new Setting(contentEl).setName("颜色");
      const swatches = colorSetting.controlEl.createDiv({
        cls: "todo-archiver-color-swatches",
        attr: { role: "group", "aria-label": "项目颜色" },
      });
      const swatchButtons: HTMLButtonElement[] = [];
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
          attr: { type: "button", "aria-label": color.label, title: color.label },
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

    const actions = new Setting(contentEl);
    if (!inboxMode && previousName && this.opts.onDelete) {
      const projectName = previousName;
      const onDelete = this.opts.onDelete;
      let armed = false;
      actions.addButton((button) =>
        button
          .setButtonText("删除项目")
          .setWarning()
          .onClick(() => {
            if (!armed) {
              armed = true;
              button.setButtonText(`确认删除「${projectName}」`);
              return;
            }
            this.close();
            void onDelete();
          }),
      );
    }
    actions.addButton((button) => button.setButtonText("取消").onClick(() => this.close()));
    actions.addButton((button) => button.setButtonText("保存").setCta().onClick(save));
    window.setTimeout(() => {
      nameInput.focus();
      nameInput.select();
    }, 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
