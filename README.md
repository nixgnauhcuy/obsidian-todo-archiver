# Todo Archiver

A minimal, opinionated Obsidian plugin that turns a single `TODO.todo` file into a full-page todo dashboard and archives completed tasks to `TODO-Archive.md`.

> Desktop only for now (`isDesktopOnly: true`).

## Features

- **Dedicated todo page** — open `TODO.todo` and the main editor shows a custom page instead of raw text.
- **Project dashboard** — the default view is a project dashboard: a sidebar with the project list, search, a **Board only** toggle, and project cards showing task/complete counts, progress bar, deadline, status, and completion percent. A **Due in the next 7 days** panel lists upcoming and overdue tasks; four stat tiles show total tasks, in progress, completed, and completion rate.
- **Projects** — tag tasks with `📁 Project name`; untagged tasks go to the built-in **Inbox**. Create, rename, edit (description, deadline, color), and delete projects from the UI. Renaming/deleting rewrites the markers in `TODO.todo` and `TODO-Archive.md`. Project metadata (color, description, deadline) is stored in the plugin's `data.json`.
- **Three-column board** — **Not started** (`- [ ]`), **In progress** (`- [/]`), and **Done** (completed in the last 7 days); filter the board by project from the sidebar.
- **Drag and drop** — drag a card between columns to change its status: start it, put it back, complete it, or restore a completed item. Moving cards animate into place, draw a temporary flow pipe between source and target, and columns highlight while dragging over them.
- **Quick capture** — add a task from the command palette, the ribbon icon, or the board input. Choose a project and optional due date.
- **Due dates** — `📅 YYYY-MM-DD`; overdue tasks are highlighted and pinned to the top of the view. Today's due tasks are highlighted.
- **Due reminder** — on startup and when opening the todo page, a Notice summarizes overdue and due-today tasks (with an **Open todo** button) once per state.
- **Completion timestamps** — checking a task writes `✅ YYYY-MM-DD HH:mm`.
- **Automatic archive** — completed tasks move to `TODO-Archive.md`, grouped by `## YYYY-MM`, newest first.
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
- [ ] Buy milk 📁 Errands 📅 2026-12-15 ➕ 2026-12-11
- [/] Write report 📁 Web Dashboard 📅 2026-12-16 ➕ 2026-12-11
- [x] Ship release 📁 Release 📅 2026-12-10 ➕ 2026-12-01 ✅ 2026-12-11 09:30
```

- `- [/]` — task in progress (same conventions as Obsidian Tasks).
- `📁 Project name` — optional project; untagged tasks belong to the **Inbox**. Archived lines keep the marker, so project stats include archived history.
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

- **Dashboard**: the default view shows all projects, tasks due in the next 7 days (including overdue), and summary stats. Click a project card, a sidebar project, or an upcoming task to open the board filtered to that project. Click **Edit** (pencil) on a card to change its description, deadline, or color, or to delete the project.
- **New project**: click **+ New project** in the sidebar or the dashboard header.
- **Board**: toggle **Board only** in the sidebar to switch between the dashboard and the three-column board; click a sidebar project while on the board to filter by it, and click it again (or the ✕ on the scope chip) to show all projects.
- **Search**: the sidebar search box filters the project list and dashboard cards by name and description.
- **Capture**: on the board, type a task, pick a project (locked to the current project filter when filtered), optionally choose a due date, press `Enter`.
- **Start / pause**: drag a task to **In progress**, or hover it and click the play/pause icon. This only changes the `- [ ]` / `- [/]` marker.
- **Complete**: click the circle checkbox or drag the task to **Done**. The task is archived after a short fade.
- **Edit**: click the task text or pencil icon.
- **Delete**: hover the task and click the trash icon; use the notice to undo.
- **Restore**: hover an item in **Done** and click the restore icon, or drag it to **Not started** / **In progress**. It returns to the end of `TODO.todo` with its added/due dates, without the completion time.
- **Archive**: **Open archive** opens `TODO-Archive.md`.

## Behavior and limitations

- Only top-level `- [ ]` / `- [/]` / `- [x]` lines in `TODO.todo` are handled. Tasks in other notes are untouched.
- Drag and drop reorders status only, not the line order inside `TODO.todo`.
- Project names cannot be empty, contain line breaks or `📁 📅 ➕ ✅`, or be named **Inbox**.
- Deleting a project only strips its `📁` markers (tasks move to the **Inbox**); it does not delete tasks. Project metadata lives in `.obsidian/plugins/todo-archiver/data.json`; the project markers in the task files remain usable even if that metadata is lost.
- Due reminders are in-app Notices only (shown once per state per session); there are no system notifications or recurring reminders.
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

把根目录的 `TODO.todo` 变成一个整页待办界面：默认是项目仪表盘（左侧项目列表与搜索、项目卡片含进度条与截止日期、右侧「未来 7 天到期」和统计卡片），可切到三列看板（未开始 `- [ ]` / 进行中 `- [/]` / 最近 7 天已完成）；任务用 `📁 项目名` 标记所属项目，不带标记归入「收件箱」；支持跨列拖拽、流转管道与飞行动画、快速捕获、截止日期 `📅`、勾选完成写入 `✅`、自动归档到 `TODO-Archive.md`，以及启动/打开时的过期与今日到期提醒。

- 只处理 `TODO.todo` 第 0 列的 `- [ ]` / `- [/]` / `- [x]`。
- 项目颜色、描述、截止日期存在插件数据里；重命名/删除项目会同步改写 TODO 与归档里的项目标记。
- 支持删除撤销；已完成项可拖回或点恢复按钮变回待办。
- 逾期任务红字并在视图内置顶，只改显示顺序，不改文件行序。
- 自定义 `.todo` 扩展名不会被当作 Markdown 索引。
- 目前仅桌面端；无提醒、重复任务和日期有效性校验。