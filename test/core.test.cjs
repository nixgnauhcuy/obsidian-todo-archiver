const assert = require("node:assert/strict");
const {
  TODO_PATH,
  addDays,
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
  projectStats,
  reconcileLine,
  recentCompleted,
  removeExactLines,
  renameProjectContent,
  reopenLine,
  restoreTask,
  setTaskDoing,
  stripDue,
  stripProject,
  stripProjectFromContent,
  taskProject,
  upcomingTasks,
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

// 进行中状态 - [/]
assert.deepEqual(
  openTasks("- [ ] A\n- [/] B 📅 2026-12-15 ➕ 2026-12-09\n- [x] C\n").map((task) => [
    task.text,
    task.doing,
    task.due,
    task.created,
  ]),
  [
    ["A", false, null, null],
    ["B", true, "2026-12-15", "2026-12-09"],
  ],
);
assert.equal(openTaskText("- [/] A ➕ 2026-12-01"), "A");
assert.equal(
  setTaskDoing("- [ ] A ➕ 2026-12-01\n", "- [ ] A ➕ 2026-12-01", 0, true),
  "- [/] A ➕ 2026-12-01\n",
);
assert.equal(
  setTaskDoing("- [/] A 📅 2026-12-15\n", "- [/] A 📅 2026-12-15", 0, false),
  "- [ ] A 📅 2026-12-15\n",
);
assert.equal(setTaskDoing("- [x] A\n", "- [x] A", 0, true), "- [x] A\n");
assert.equal(setTaskDoing("- [ ] A\n", "- [ ] X", 0, true), "- [ ] A\n");
assert.equal(
  completeTask("- [/] A 📅 2026-12-15\n", "- [/] A 📅 2026-12-15", 0, S),
  `- [x] A 📅 2026-12-15 ✅ ${S}\n`,
);
assert.equal(
  editTaskText("- [/] A ➕ 2026-12-01\n", "- [/] A ➕ 2026-12-01", 0, "A2"),
  "- [/] A2 ➕ 2026-12-01\n",
);
assert.equal(deleteTask("- [/] A\n- [ ] B\n", "- [/] A", 0), "- [ ] B\n");
assert.equal(reopenLine(`- [x] A ➕ 2026-12-01 ✅ ${S}`, true), "- [/] A ➕ 2026-12-01");
assert.equal(reopenLine(`- [x] A ✅ ${S}`, false), "- [ ] A");
assert.equal(reconcileLine("- [/] A", S), "- [/] A");
assert.equal(prepareTodo("- [/] A\n- [x] B\n", S), `- [/] A\n- [x] B ✅ ${S}\n`);

// 项目标记 📁
assert.equal(
  appendTask("", "新任务", "2026-12-09", "2026-12-15", "智能小车"),
  "- [ ] 新任务 📁 智能小车 📅 2026-12-15 ➕ 2026-12-09\n",
);
assert.equal(taskProject("- [ ] A 📁 智能小车 📅 2026-12-15 ➕ 2026-12-09"), "智能小车");
assert.equal(taskProject("- [ ] A"), null);
assert.equal(taskProject("- [x] A 📁 Web Dashboard 重构 ✅ 2026-12-09 14:30"), "Web Dashboard 重构");
assert.equal(stripProject("A 📁 智能小车 📅 2026-12-15"), "A 📅 2026-12-15");
assert.equal(openTaskText("- [ ] A 📁 智能小车 📅 2026-12-15 ➕ 2026-12-01"), "A");
assert.equal(entryText("- [x] A 📁 智能小车 ➕ 2026-12-01 ✅ 2026-12-09 14:30"), "A");
assert.equal(reopenLine(`- [x] A 📁 智能小车 ✅ ${S}`), "- [ ] A 📁 智能小车");
assert.deepEqual(
  openTasks("- [ ] A 📁 智能小车\n- [/] B\n").map((task) => [task.text, task.project, task.doing]),
  [
    ["A", "智能小车", false],
    ["B", null, true],
  ],
);

// 编辑保留项目，也可顺手改项目
const projLine = "- [ ] A 📁 旧项目 📅 2026-12-15 ➕ 2026-12-01";
assert.equal(
  editTaskText(`${projLine}\n`, projLine, 0, "A2"),
  "- [ ] A2 📁 旧项目 📅 2026-12-15 ➕ 2026-12-01\n",
);
assert.equal(
  editTaskText(`${projLine}\n`, projLine, 0, "A2 📁 新项目"),
  "- [ ] A2 📁 新项目 📅 2026-12-15 ➕ 2026-12-01\n",
);
assert.equal(completeTask("- [/] A 📁 P\n", "- [/] A 📁 P", 0, S), `- [x] A 📁 P ✅ ${S}\n`);
assert.equal(setTaskDoing("- [ ] A 📁 P\n", "- [ ] A 📁 P", 0, true), "- [/] A 📁 P\n");

// 重命名 / 删除项目标记
const renameSrc = `- [ ] A 📁 旧 📅 2026-12-15\n- [x] B 📁 别的 ✅ ${S}\n`;
assert.equal(
  renameProjectContent(renameSrc, "旧", "新 项目"),
  `- [ ] A 📁 新 项目 📅 2026-12-15\n- [x] B 📁 别的 ✅ ${S}\n`,
);
assert.equal(renameProjectContent("- [ ] A 📁 旧 ➕ 2026-12-01", "旧", "新"), "- [ ] A 📁 新 ➕ 2026-12-01");
assert.equal(renameProjectContent("- [ ] A", "旧", "新"), "- [ ] A");
assert.equal(
  stripProjectFromContent("- [ ] A 📁 旧 📅 2026-12-15\n- [ ] B 📁 旧\n- [ ] C\n", "旧"),
  "- [ ] A 📅 2026-12-15\n- [ ] B\n- [ ] C\n",
);

// 项目统计（归档保留项目标记）
const statTodo =
  "- [ ] A 📁 P1\n- [/] B 📁 P1\n- [x] C 📁 P1 ✅ 2026-12-09 14:30\n- [ ] D\n";
const statArchive =
  "## 2026-12\n- [x] E 📁 P1 ✅ 2026-12-08 10:00\n- [x] F ✅ 2026-12-08 09:00\n";
assert.deepEqual(projectStats(statTodo, statArchive), [
  { key: "P1", total: 4, todo: 1, doing: 1, done: 2, percent: 50 },
  { key: "", total: 2, todo: 1, doing: 0, done: 1, percent: 50 },
]);

// 未来 7 天到期（含逾期，不含无截止与已完成）
const upTodo =
  "- [ ] Old 📅 2026-12-01\n- [ ] Soon 📅 2026-12-30\n- [/] Today 📅 2026-12-28\n- [ ] Far 📅 2026-12-29\n- [ ] NoDue\n- [x] Done 📅 2026-12-29 ✅ 2026-12-28 10:00\n";
assert.deepEqual(
  upcomingTasks(upTodo, addDays("2026-12-28", 7)).map((task) => [task.text, task.due]),
  [
    ["Old", "2026-12-01"],
    ["Today", "2026-12-28"],
    ["Far", "2026-12-29"],
    ["Soon", "2026-12-30"],
  ],
);
assert.equal(addDays("2026-12-28", 7), "2027-01-04");
assert.equal(addDays("2026-12-28", -6), "2026-12-22");

console.log("core tests passed");