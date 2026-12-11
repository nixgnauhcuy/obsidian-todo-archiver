const assert = require("node:assert/strict");
const {
  TODO_PATH,
  appendLine,
  appendTask,
  completeTask,
  completedEntries,
  deleteTask,
  dueDate,
  editTaskText,
  entryText,
  formatStamp,
  insertArchive,
  openTaskText,
  openTasks,
  prepareTodo,
  reconcileLine,
  recentCompleted,
  removeExactLines,
  reopenLine,
  restoreTask,
  stripDue,
} = require("./core.cjs");

assert.equal(TODO_PATH, "TODO.todo");

const S = "2026-12-09 14:30";
const LATER = "2026-12-09 15:00";

// 捕获
assert.equal(appendTask("", "新任务"), "- [ ] 新任务\n");
assert.equal(appendTask("- [ ] 旧\n", "新任务"), "- [ ] 旧\n- [ ] 新任务\n");
assert.equal(appendTask("- [ ] 旧", "新任务"), "- [ ] 旧\n- [ ] 新任务\n");
assert.equal(appendTask("", "新任务", "2026-12-09"), "- [ ] 新任务 ➕ 2026-12-09\n");
assert.equal(
  appendTask("", "新任务", "2026-12-09", "2026-12-15"),
  "- [ ] 新任务 📅 2026-12-15 ➕ 2026-12-09\n",
);

// 勾选 / 取消勾选
assert.equal(reconcileLine("- [ ] A", S), "- [ ] A");
assert.equal(reconcileLine("- [x] A", S), `- [x] A ✅ ${S}`);
assert.equal(reconcileLine(`- [x] A ✅ ${S}`, LATER), `- [x] A ✅ ${S}`);
assert.equal(reconcileLine(`- [ ] A ✅ ${S}`, LATER), "- [ ] A");
assert.equal(reconcileLine(`- [x] A ✅ ${S}补充`, LATER), `- [x] A补充 ✅ ${S}`);
assert.equal(reconcileLine("  - [x] A", S), "  - [x] A");

// 时间格式
assert.equal(formatStamp(new Date(2026, 11, 9, 14, 30)), S);

// 结算前准备 + 提取
const todo = "- [ ] A\n- [x] B\n- [x] C ✅ 2026-12-01 09:00\n";
const prepared = prepareTodo(todo, S);
assert.equal(prepared, `- [ ] A\n- [x] B ✅ ${S}\n- [x] C ✅ 2026-12-01 09:00\n`);
const entries = completedEntries(prepared);
assert.deepEqual(entries, [
  { line: `- [x] B ✅ ${S}`, month: "2026-12", time: S },
  { line: "- [x] C ✅ 2026-12-01 09:00", month: "2026-12", time: "2026-12-01 09:00" },
]);

// 同月归档：最新在上
const sameMonth = insertArchive("## 2026-12\n- [x] A ✅ 2026-12-09 10:00\n", [
  { line: `- [x] B ✅ ${S}`, month: "2026-12", time: S },
]);
assert.equal(sameMonth, `## 2026-12\n- [x] B ✅ ${S}\n- [x] A ✅ 2026-12-09 10:00\n`);

// 新月份插在更旧月份前面
const newMonth = insertArchive("## 2026-11\n- [x] Old ✅ 2026-11-30 10:00\n", [
  { line: "- [x] New ✅ 2026-12-01 09:00", month: "2026-12", time: "2026-12-01 09:00" },
]);
assert.equal(
  newMonth,
  "## 2026-12\n- [x] New ✅ 2026-12-01 09:00\n\n## 2026-11\n- [x] Old ✅ 2026-11-30 10:00\n",
);

// 更旧月份追加在末尾
const olderMonth = insertArchive(newMonth, [
  { line: "- [x] Older ✅ 2026-10-31 08:00", month: "2026-10", time: "2026-10-31 08:00" },
]);
assert.equal(
  olderMonth,
  "## 2026-12\n- [x] New ✅ 2026-12-01 09:00\n\n## 2026-11\n- [x] Old ✅ 2026-11-30 10:00\n\n## 2026-10\n- [x] Older ✅ 2026-10-31 08:00\n",
);

// 重试去重
assert.equal(
  insertArchive(olderMonth, [
    { line: "- [x] Older ✅ 2026-10-31 08:00", month: "2026-10", time: "2026-10-31 08:00" },
  ]),
  olderMonth,
);

// 删除已完成行
assert.equal(removeExactLines("- [x] A ✅ s\n- [ ] B\n", ["- [x] A ✅ s"]), "- [ ] B\n");

// 结算一遍
const archive = insertArchive("", entries);
assert.equal(archive, `## 2026-12\n- [x] B ✅ ${S}\n- [x] C ✅ 2026-12-01 09:00\n`);
assert.equal(removeExactLines(prepared, entries.map((entry) => entry.line)), "- [ ] A\n");

// 面板：未完成列表，只取第 0 列的 - [ ]
assert.deepEqual(
  openTasks("- [ ] A\n  - [ ] 缩进\n- 普通\n- [x] 完成\n- [ ] B\n").map((task) => [
    task.text,
    task.index,
  ]),
  [["A", 0], ["B", 4]],
);
assert.deepEqual(
  openTasks("- [ ] A ➕ 2026-12-09\n- [ ] B\n").map((task) => [
    task.text,
    task.created,
  ]),
  [["A", "2026-12-09"], ["B", null]],
);
assert.deepEqual(
  openTasks("- [ ] A 📅 2026-12-15 ➕ 2026-12-09\n- [ ] B\n").map((task) => [
    task.text,
    task.due,
    task.created,
  ]),
  [["A", "2026-12-15", "2026-12-09"], ["B", null, null]],
);
assert.equal(dueDate("- [ ] A 📅 2026-12-15"), "2026-12-15");
assert.equal(dueDate("📅 2026-12-15 A"), "2026-12-15");
assert.equal(dueDate("- [ ] A"), null);
assert.equal(stripDue("A 📅 2026-12-15"), "A");
assert.equal(stripDue("📅 2026-12-15 A"), "A");

// 面板：完成一条（按索引优先，找不到再按行文本）
assert.equal(
  completeTask("- [ ] A\n- [ ] B\n", "- [ ] B", 1, S),
  `- [ ] A\n- [x] B ✅ ${S}\n`,
);
assert.equal(completeTask("- [ ] A\n", "- [ ] X", 0, S), "- [ ] A\n");

// 面板：编辑正文，保留添加日期
const editLine = "- [ ] A ➕ 2026-12-01";
assert.equal(
  editTaskText(`${editLine}\n- [ ] B\n`, editLine, 0, "A2"),
  "- [ ] A2 ➕ 2026-12-01\n- [ ] B\n",
);
assert.equal(editTaskText("- [ ] A\n", "- [ ] A", 0, "  "), "- [ ] A\n");
assert.equal(editTaskText("- [ ] A\n", "- [ ] X", 0, "B"), "- [ ] A\n");

// 面板：编辑保留截止日期，也可顺手改截止日期
const dueEditLine = "- [ ] A 📅 2026-12-15 ➕ 2026-12-01";
assert.equal(
  editTaskText(`${dueEditLine}\n- [ ] B\n`, dueEditLine, 0, "A2"),
  "- [ ] A2 📅 2026-12-15 ➕ 2026-12-01\n- [ ] B\n",
);
assert.equal(
  editTaskText(`${dueEditLine}\n`, dueEditLine, 0, "A2 📅 2026-12-20"),
  "- [ ] A2 📅 2026-12-20 ➕ 2026-12-01\n",
);

// 删除 / 撤销删除
assert.equal(deleteTask("- [ ] A\n- [ ] B\n", "- [ ] A", 0), "- [ ] B\n");
assert.equal(deleteTask("- [ ] A\n- [ ] B\n", "- [ ] B", 0), "- [ ] A\n");
assert.equal(deleteTask("- [ ] A\n", "- [ ] X", 0), "- [ ] A\n");
assert.equal(deleteTask("- [x] A\n", "- [x] A", 0), "- [x] A\n");
assert.equal(restoreTask("- [ ] B\n", "- [ ] A", 0), "- [ ] A\n- [ ] B\n");
assert.equal(restoreTask("- [ ] B\n", "- [ ] A", 9), "- [ ] B\n- [ ] A\n");
assert.equal(restoreTask("", "- [ ] A", 0), "- [ ] A\n");
assert.equal(
  restoreTask("- [ ] A\n- [ ] C\n", "- [ ] B", 1),
  "- [ ] A\n- [ ] B\n- [ ] C\n",
);
assert.equal(
  restoreTask("- [ ] A\n- [ ] C", "- [ ] B", 1),
  "- [ ] A\n- [ ] B\n- [ ] C",
);
assert.equal(openTaskText("- [ ] A ➕ 2026-12-01"), "A");
assert.equal(openTaskText("- [ ] A 📅 2026-12-15 ➕ 2026-12-01"), "A");

// 从归档恢复：去掉 ✅，保留 ➕ 和 📅
assert.equal(reopenLine(`- [x] A ➕ 2026-12-01 ✅ ${S}`), "- [ ] A ➕ 2026-12-01");
assert.equal(reopenLine(`- [x] A ✅ ${S}`), "- [ ] A");
assert.equal(
  reopenLine(`- [x] A 📅 2026-12-15 ➕ 2026-12-01 ✅ ${S}`),
  "- [ ] A 📅 2026-12-15 ➕ 2026-12-01",
);
assert.equal(appendLine("- [ ] B\n", "- [ ] A"), "- [ ] B\n- [ ] A\n");

// 面板：最近 7 天完成 = TODO 与归档中完成时间在窗口内的项，按时间倒序
const archived =
  "## 2026-12\n- [x] Old ✅ 2026-12-09 09:00\n- [x] Yesterday ✅ 2026-12-08 10:00\n- [x] TooOld ✅ 2026-12-02 10:00\n";
const justDone = "- [x] Fresh ➕ 2026-12-01 ✅ 2026-12-09 11:00\n";
assert.deepEqual(
  recentCompleted(justDone, archived, "2026-12-03").map((entry) => entryText(entry.line)),
  ["Fresh", "Old", "Yesterday"],
);
assert.deepEqual(
  recentCompleted("", archived, "2026-12-09").map((entry) => entryText(entry.line)),
  ["Old"],
);
assert.equal(entryText("- [x] A ➕ 2026-12-01 ✅ 2026-12-09 14:30"), "A");
assert.equal(
  entryText("- [x] A 📅 2026-12-15 ➕ 2026-12-01 ✅ 2026-12-09 14:30"),
  "A",
);

console.log("core tests passed");