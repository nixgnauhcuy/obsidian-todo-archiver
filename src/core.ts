export const TODO_PATH = "TODO.todo";
export const ARCHIVE_PATH = "TODO-Archive.md";

const TASK_RE = /^- \[[ xX]\] /;
const CHECKED_RE = /^- \[[xX]\] /;
const STAMP_ANY_RE = / ✅ (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/;
const STAMP_END_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
const STAMP_ALL_RE = / ✅ \d{4}-\d{2}-\d{2} \d{2}:\d{2}/g;
const CREATED_RE = / ➕ (\d{4}-\d{2}-\d{2})/;
const CREATED_ALL_RE = / ➕ \d{4}-\d{2}-\d{2}/g;
const DUE_RE = /(?:^| )📅 (\d{4}-\d{2}-\d{2})/;
const DUE_ALL_RE = /(?:^| )📅 \d{4}-\d{2}-\d{2}/g;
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
): string {
  const line = `- [ ] ${text}${due ? ` 📅 ${due}` : ""}${created ? ` ➕ ${created}` : ""}`;
  return appendLine(content, line);
}

export function dueDate(line: string): string | null {
  return line.match(DUE_RE)?.[1] ?? null;
}

export function stripDue(text: string): string {
  return text.replace(DUE_ALL_RE, "").trim();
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
};

export function openTaskText(line: string): string {
  return line
    .replace(/^- \[ \] /, "")
    .replace(DUE_ALL_RE, "")
    .replace(CREATED_ALL_RE, "")
    .trim();
}

export function openTasks(content: string): OpenTask[] {
  const tasks: OpenTask[] = [];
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
      due,
    });
  });
  return tasks;
}

export function completeTask(content: string, line: string, index: number, stamp: string): string {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !/^- \[ \] /.test(lines[at])) return content;
  lines[at] = reconcileLine(lines[at].replace(/^- \[ \] /, "- [x] "), stamp);
  return lines.join("\n");
}

/** 修改未完成任务的正文，保留 ➕ 添加日期和 📅 截止日期；可顺手改截止日期。 */
export function editTaskText(content: string, line: string, index: number, text: string): string {
  const typedDue = dueDate(text);
  const clean = stripDue(text);
  if (!clean) return content;
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !/^- \[ \] /.test(lines[at])) return content;
  const created = lines[at].match(CREATED_RE)?.[1];
  const due = typedDue ?? lines[at].match(DUE_RE)?.[1];
  lines[at] = `- [ ] ${clean}${due ? ` 📅 ${due}` : ""}${created ? ` ➕ ${created}` : ""}`;
  return lines.join("\n");
}

/** 删除未完成任务；索引优先，找不到再按行文本。 */
export function deleteTask(content: string, line: string, index: number): string {
  const lines = content.split("\n");
  const at = lines[index] === line ? index : lines.indexOf(line);
  if (at < 0 || !/^- \[ \] /.test(lines[at])) return content;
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

/** 归档完成行 → 未完成行；去掉 ✅，保留 ➕ 和 📅。 */
export function reopenLine(line: string): string {
  return line
    .replace(/^- \[[xX]\] /, "- [ ] ")
    .replace(STAMP_ALL_RE, "")
    .replace(/\s+$/, "");
}

export function entryText(line: string): string {
  return line
    .replace(/^- \[[xX]\] /, "")
    .replace(STAMP_ANY_RE, "")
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