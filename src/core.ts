export const TODO_PATH = "TODO.todo";
export const ARCHIVE_PATH = "TODO-Archive.md";

export const INBOX_LABEL = "收件箱";

export const PROJECT_COLORS = [
  { key: "blue", label: "蓝色" },
  { key: "cyan", label: "青色" },
  { key: "green", label: "绿色" },
  { key: "orange", label: "橙色" },
  { key: "red", label: "红色" },
  { key: "pink", label: "粉色" },
  { key: "purple", label: "紫色" },
  { key: "yellow", label: "黄色" },
] as const;

export type ProjectMeta = {
  name: string;
  color: string;
  desc: string;
  due: string;
};

export type ProjectStats = {
  key: string;
  total: number;
  todo: number;
  doing: number;
  done: number;
  percent: number;
};

const TASK_RE = /^- \[[ xX]\] /;
const CHECKED_RE = /^- \[[xX]\] /;
const STAMP_ANY_RE = / ✅ (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/;
const STAMP_END_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
const STAMP_ALL_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}/g;
const CREATED_RE = / ➕ (\d{4}-\d{2}-\d{2})/;
const CREATED_ALL_RE = / ➕ \d{4}-\d{2}-\d{2}/g;
const DUE_RE = /(?:^| )📅 (\d{4}-\d{2}-\d{2})/;
const DUE_ALL_RE = /(?:^| )📅 \d{4}-\d{2}-\d{2}/g;
const PROJECT_RE = /(?:^| )📁 ([^📅➕✅]+?)(?= 📅 | ➕ | ✅ |$)/;
const PROJECT_ALL_RE = /(?:^| )📁 [^📅➕✅]+?(?= 📅 | ➕ | ✅ |$)/g;
const HEADING_RE = /^## (\d{4}-\d{2})$/;

export type Entry = {
  line: string;
  month: string;
  time: string;
};

export function formatStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function appendLine(content: string, line: string): string {
  if (content.length === 0) return `${line}\n`;
  return content.endsWith("\n") ? `${content}${line}\n` : `${content}\n${line}\n`;
}

export function appendTask(
  content: string,
  text: string,
  created?: string,
  due?: string,
  project?: string,
): string {
  const line = `- [ ] ${text}${project ? ` 📁 ${project}` : ""}${due ? ` 📅 ${due}` : ""}${
    created ? ` ➕ ${created}` : ""
  }`;
  return appendLine(content, line);
}

export function dueDate(line: string): string | null {
  return line.match(DUE_RE)?.[1] ?? null;
}

export function stripDue(text: string): string {
  return text.replace(DUE_ALL_RE, "").trim();
}

export function taskProject(line: string): string | null {
  return line.match(PROJECT_RE)?.[1].trim() ?? null;
}

export function stripProject(text: string): string {
  return text.replace(PROJECT_ALL_RE, "").trim();
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return formatStamp(new Date(y, m - 1, d + days)).slice(0, 10);
}

/** 勾选时补时间戳，取消勾选时去时间戳；时间戳始终留在行尾。 */
export function reconcileLine(line: string, stamp: string): string {
  if (!TASK_RE.test(line)) return line;

  const existing = line.match(STAMP_ANY_RE);
  if (CHECKED_RE.test(line)) {
    if (existing && STAMP_END_RE.test(line)) return line;
    const base = line.replace(STAMP_ALL_RE, "").replace(/\s+$/, "");
    return `${base} ✅ ${existing ? existing[1] : stamp}`;
  }
  return existing ? line.replace(STAMP_ALL_RE, "").replace(/\s+$/, "") : line;
}

export function prepareTodo(content: string, stamp: string): string {
  return content
    .split("\n")
    .map((line) => reconcileLine(line, stamp))
    .join("\n");
}

export function completedEntries(content: string): Entry[] {
  const entries: Entry[] = [];
  for (const line of content.split("\n")) {
    if (!CHECKED_RE.test(line)) continue;
    const match = line.match(STAMP_ANY_RE);
    if (!match) continue;
    entries.push({ line, month: match[1].slice(0, 7), time: match[1] });
  }
  return entries;
}

export function insertArchive(archive: string, entries: Entry[]): string {
  const lines = archive.length === 0 ? [] : archive.split("\n");
  const seen = new Set(lines);
  const byMonth = new Map<string, Entry[]>();

  for (const entry of entries) {
    if (seen.has(entry.line)) continue;
    seen.add(entry.line);
    const group = byMonth.get(entry.month) ?? [];
    group.push(entry);
    byMonth.set(entry.month, group);
  }

  // 月份从新到旧；组内从新到旧。
  const months = [...byMonth.keys()].sort((a, b) => b.localeCompare(a));
  for (const month of months) {
    const group = (byMonth.get(month) ?? []).slice().sort((a, b) => a.time.localeCompare(b.time));
    const heading = lines.findIndex((line) => line.match(HEADING_RE)?.[1] === month);

    if (heading >= 0) {
      // 逐条插在标题下方；升序插入后最新的在最上面。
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

export function removeExactLines(content: string, linesToRemove: string[]): string {
  const counts = new Map<string, number>();
  for (const line of linesToRemove) counts.set(line, (counts.get(line) ?? 0) + 1);

  return content
    .split("\n")
    .filter((line) => {
      const count = counts.get(line);
      if (!count) return true;
      counts.set(line, count - 1);
      return false;
    })
    .join("\n");
}

export type OpenTask = {
  line: string;
  text: string;
  index: number;
  created: string | null;
  due: string | null;
  doing: boolean;
  project: string | null;
};

const OPEN_LINE_RE = /^- \[( |\/)\] (.*)$/;
const OPEN_START_RE = /^- \[[ /]\] /;

export function openTaskText(line: string): string {
  return line
    .replace(OPEN_START_RE, "")
    .replace(PROJECT_ALL_RE, "")
    .replace(DUE_ALL_RE, "")
    .replace(CREATED_ALL_RE, "")
    .trim();
}

export function openTasks(content: string): OpenTask[] {
  const tasks: OpenTask[] = [];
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
      project: taskProject(line),
    });
  });
  return tasks;
}

export function completeTask(content: string, line: string, index: number, stamp: string): string {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !OPEN_START_RE.test(lines[at])) return content;
  lines[at] = reconcileLine(lines[at].replace(OPEN_START_RE, "- [x] "), stamp);
  return lines.join("\n");
}

/** 未开始 ↔ 进行中；只改开头标记，保留 ➕ 添加日期和 📅 截止日期。 */
export function setTaskDoing(
  content: string,
  line: string,
  index: number,
  doing: boolean,
): string {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !OPEN_START_RE.test(lines[at])) return content;
  lines[at] = lines[at].replace(OPEN_START_RE, doing ? "- [/] " : "- [ ] ");
  return lines.join("\n");
}

/** 修改未完成任务的正文，保留状态、项目、➕ 添加日期和 📅 截止日期；可顺手改这些标记。 */
export function editTaskText(content: string, line: string, index: number, text: string): string {
  const typedDue = dueDate(text);
  const typedProject = taskProject(text);
  const clean = stripProject(stripDue(text));
  if (!clean) return content;
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  const mark = at >= 0 ? lines[at].match(OPEN_LINE_RE)?.[1] : undefined;
  if (mark === undefined) return content;
  const created = lines[at].match(CREATED_RE)?.[1];
  const due = typedDue ?? lines[at].match(DUE_RE)?.[1];
  const project = typedProject ?? taskProject(lines[at]);
  lines[at] = `- [${mark}] ${clean}${project ? ` 📁 ${project}` : ""}${due ? ` 📅 ${due}` : ""}${
    created ? ` ➕ ${created}` : ""
  }`;
  return lines.join("\n");
}

/** 删除未完成任务；索引优先，找不到再按行文本。 */
export function deleteTask(content: string, line: string, index: number): string {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !OPEN_START_RE.test(lines[at])) return content;
  lines.splice(at, 1);
  return lines.join("\n");
}

/** 撤销删除：把行插回原索引附近；越过末尾则追加。 */
export function restoreTask(content: string, line: string, index: number): string {
  const lines = content.split("\n");
  const at = Math.max(index, 0);
  if (at >= lines.length - (content.endsWith("\n") ? 1 : 0)) {
    return appendLine(content, line);
  }
  lines.splice(at, 0, line);
  return lines.join("\n");
}

/** 归档完成行 → 未完成行；去掉 ✅，保留 ➕ 和 📅。doing 为真时恢复为进行中。 */
export function reopenLine(line: string, doing = false): string {
  return line
    .replace(/^- \[[xX]\] /, doing ? "- [/] " : "- [ ] ")
    .replace(STAMP_ALL_RE, "")
    .replace(/\s+$/, "");
}

export function entryText(line: string): string {
  return line
    .replace(/^- \[[xX]\] /, "")
    .replace(STAMP_ANY_RE, "")
    .replace(PROJECT_ALL_RE, "")
    .replace(DUE_ALL_RE, "")
    .replace(CREATED_ALL_RE, "")
    .trim();
}

/** 完成时间在 since（含）之后的条目，按时间倒序并去重。 */
export function recentCompleted(todo: string, archive: string, since: string): Entry[] {
  const seen = new Set<string>();
  return [...completedEntries(todo), ...completedEntries(archive)]
    .filter((entry) => entry.time.slice(0, 10) >= since)
    .sort((a, b) => b.time.localeCompare(a.time))
    .filter((entry) => {
      if (seen.has(entry.line)) return false;
      seen.add(entry.line);
      return true;
    });
}

/** 各项目（无 📁 标记归入空字符串键的收件箱）的总数、未开始、进行中、已完成与完成率。 */
export function projectStats(todo: string, archive: string): ProjectStats[] {
  const map = new Map<string, ProjectStats>();
  const get = (key: string): ProjectStats => {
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

  const seen = new Set<string>();
  for (const entry of [...completedEntries(todo), ...completedEntries(archive)]) {
    if (seen.has(entry.line)) continue;
    seen.add(entry.line);
    get(taskProject(entry.line) ?? "").done += 1;
  }

  for (const stats of map.values()) {
    stats.total = stats.todo + stats.doing + stats.done;
    stats.percent = stats.total === 0 ? 0 : Math.round((stats.done / stats.total) * 100);
  }
  return [...map.values()];
}

/** 未完成且截止日期不晚于 horizon（含逾期）的任务，按截止日期升序。 */
export function upcomingTasks(todo: string, horizon: string): OpenTask[] {
  return openTasks(todo)
    .filter((task) => task.due !== null && task.due <= horizon)
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || a.index - b.index);
}

export function renameProjectContent(content: string, from: string, to: string): string {
  return content
    .split("\n")
    .map((line) => {
      if (taskProject(line) !== from) return line;
      return line.replace(PROJECT_ALL_RE, (match) => `${match.startsWith(" ") ? " " : ""}📁 ${to}`);
    })
    .join("\n");
}

export function stripProjectFromContent(content: string, name: string): string {
  return content
    .split("\n")
    .map((line) => (taskProject(line) === name ? line.replace(PROJECT_ALL_RE, "") : line))
    .join("\n");
}