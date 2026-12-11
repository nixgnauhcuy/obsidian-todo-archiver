# Todo Archiver

A minimal, opinionated Obsidian plugin that turns a single `TODO.todo` file into a full-page todo dashboard and archives completed tasks to `TODO-Archive.md`.

> Desktop only for now (`isDesktopOnly: true`).

## Features

- **Dedicated todo page** — open `TODO.todo` and the main editor shows a custom page instead of raw text.
- **Quick capture** — add a task from the command palette, the ribbon icon, or the page input. Optional due date with a date picker.
- **Due dates** — `📅 YYYY-MM-DD`; overdue tasks are highlighted and pinned to the top of the view. Today's due tasks are highlighted.
- **Completion timestamps** — checking a task writes `✅ YYYY-MM-DD HH:mm`.
- **Automatic archive** — completed tasks move to `TODO-Archive.md`, grouped by `## YYYY-MM`, newest first.
- **Recent 7 days** — completed items from the last 7 days, newest first, with restore buttons.
- **Today progress** — progress ring based on today's completed tasks and remaining open tasks.
- **Inline editing** — click the task text or pencil icon to edit; `Enter` or blur saves, `Esc` cancels. Added and due dates are preserved.
- **Delete with undo** — hover a task to reveal the trash icon; a 6-second notice offers undo.
- **Theme-aware UI** — colors use Obsidian theme variables; the page follows light/dark themes.

## Files

All paths are relative to the vault root. There is no settings page.

| File | Purpose |
|---|---|
| `TODO.todo` | Active inbox |
| `TODO-Archive.md` | Completion log |

Line formats:

```markdown
- [ ] Buy milk 📅 2026-12-15 ➕ 2026-12-11
- [x] Ship release 📅 2026-12-10 ➕ 2026-12-01 ✅ 2026-12-11 09:30
```

- `📅 YYYY-MM-DD` — optional due date.
- `➕ YYYY-MM-DD` — optional date added.
- `✅ YYYY-MM-DD HH:mm` — completion time, added by the plugin.

## Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest release.
2. Put them in `<vault>/.obsidian/plugins/todo-archiver/`.
3. Enable **Todo Archiver** in **Settings → Community plugins**.
4. Open `TODO.todo` (the **Open todo** command creates it if missing).

If you have an older `TODO.md`, rename it to `TODO.todo` manually. This plugin does not rename files automatically.

## Usage

- **Capture**: open the todo page, type a task, optionally choose a due date, press `Enter`.
- **Complete**: click the circle checkbox. The task is archived after a short fade.
- **Edit**: click the task text or pencil icon.
- **Delete**: hover the task and click the trash icon; use the notice to undo.
- **Restore**: hover an item in **Recent 7 days** and click the restore icon. It returns to the end of `TODO.todo` with its added/due dates, without the completion time.
- **Archive**: **Open archive** opens `TODO-Archive.md`.

## Behavior and limitations

- Only top-level `- [ ]` / `- [x]` lines in `TODO.todo` are handled. Tasks in other notes are untouched.
- `.todo` is a custom extension; Obsidian does not index it as Markdown.
- Dates are plain metadata. There are no reminders, recurring tasks, tags, priorities, or due-date validation.
- Restore is available for the last 7 days only. To clear a due date, remove the `📅` marker in the file.
- Completed tasks are archived automatically when checked or when leaving the todo file. The archive is append-only; use the restore button in the app rather than editing the archive by hand.
- Desktop only for now.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

`npm run build` writes `main.js`. For local testing, copy `main.js`, `manifest.json`, and `styles.css` into the vault plugin folder and reload Obsidian.

`versions.json` maps plugin versions to the minimum Obsidian version.

## Releasing

1. Update the version in `manifest.json`, `package.json`, and `versions.json` together.
2. Run `npm run typecheck && npm test && npm run build`.
3. Commit the release, tag it with the exact version (for example `0.4.0`), and push the tag.
4. Create a GitHub release for that tag and attach `main.js`, `manifest.json`, and `styles.css`.

## Community plugin submission

After the GitHub release exists, submit a pull request to `obsidianmd/obsidian-releases` adding this entry to `community-plugins.json`:

```json
{
  "id": "todo-archiver",
  "name": "Todo Archiver",
  "author": "nixgnauhcuy",
  "description": "TODO.todo 主区域定制界面，记录添加日期与截止日期，捕获与勾选，自动归档。",
  "repo": "nixgnauhcuy/obsidian-todo-archiver"
}
```

Review is manual; be prepared to answer questions about the custom `.todo` extension, automatic archiving, and the desktop-only setting.

## License

MIT

---

## 中文简介

把根目录的 `TODO.todo` 变成一个整页待办界面：快速捕获、可选截止日期 `📅`、勾选完成写入 `✅`、自动归档到 `TODO-Archive.md`，并显示最近 7 天完成项和今日进度。

- 只处理 `TODO.todo` 第 0 列的 `- [ ]` / `- [x]`。
- 支持删除撤销；最近 7 天完成项可恢复为待办。
- 逾期任务红字并在视图内置顶，只改显示顺序，不改文件行序。
- 自定义 `.todo` 扩展名不会被当作 Markdown 索引。
- 目前仅桌面端；无提醒、重复任务和日期有效性校验。