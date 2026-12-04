// node herdr-app/test/vault-todo.test.mjs
import assert from "node:assert/strict";
import { formatDate, dailyConfig, dailyPath, parseTodo, addTodo, renderDaily, skeleton, todoTargets } from "../mods/vault-todo/todo.js";

const day = new Date(2026, 11, 4);   // 2026-12-04, local

// Date formats of daily notes; unsupported tokens fail loudly instead of writing a wrong file name.
assert.equal(formatDate("YYYY-MM-DD", day), "2026-12-04");
assert.equal(formatDate("YYYY/MM/YYYY-MM-DD", day), "2026/12/2026-12-04");
assert.equal(formatDate("D.M.YY [Tag]", day), "4.12.26 Tag");
assert.throws(() => formatDate("dddd", day), /not supported/);

// Settings: own > Periodic Notes (if enabled) > core Daily notes > defaults.
const periodic = { daily: { format: "YYYY-MM-DD", folder: "Journal", template: "Journal/_templates/daily.md", enabled: true } };
assert.deepEqual(dailyConfig(undefined, periodic, undefined), { format: "YYYY-MM-DD", folder: "Journal", template: "Journal/_templates/daily.md", section: "## Journal" });
assert.equal(dailyConfig({ folder: "/Daily/" }, periodic, null).folder, "Daily");
assert.equal(dailyConfig(null, { daily: { enabled: false, folder: "X" } }, { folder: "Core", format: "DD.MM.YYYY" }).folder, "Core");
assert.equal(dailyConfig(null, null, null).folder, "");
assert.equal(dailyPath(dailyConfig(null, periodic, null), day), "Journal/2026-12-04.md");
assert.equal(dailyPath(dailyConfig(null, null, null), day), "2026-12-04.md");

// Quick syntax.
assert.deepEqual(parseTodo("  Milch   kaufen  ", day), { text: "Milch kaufen", due: null, priority: null, line: "- [ ] Milch kaufen" });
assert.equal(parseTodo("Zahnarzt @morgen !1", day).line, "- [ ] Zahnarzt [due:: 2026-12-05] [priority:: 1]");
assert.equal(parseTodo("@heute Bericht", day).line, "- [ ] Bericht [due:: 2026-12-04]");
assert.equal(parseTodo("Steuer @2027-01-31", day).due, "2027-01-31");
assert.equal(parseTodo("mail@example.com !4", day).line, "- [ ] mail@example.com !4", "only whole-word tokens count");
assert.equal(parseTodo("@morgen !2", day), null, "tokens alone are no todo");
assert.equal(parseTodo(new Date(2026, 11, 31) && "x @morgen", new Date(2026, 11, 31)).due, "2027-01-01");

// Placement: end of the section, next to existing tasks; before a following section; section created if missing.
const L = "- [ ] neu";
assert.equal(addTodo("# T\n\n## Journal\n\n- [ ] a\n- [x] b\n", L, "## Journal"), "# T\n\n## Journal\n\n- [ ] a\n- [x] b\n- [ ] neu\n");
assert.equal(addTodo("# T\n\n## Journal\n\nText\n", L, "## Journal"), "# T\n\n## Journal\n\nText\n\n- [ ] neu\n");
assert.equal(addTodo("# T\n\n## Journal\n", L, "## Journal"), "# T\n\n## Journal\n\n- [ ] neu\n");
assert.equal(addTodo("## Journal\n- [ ] a\n\n\n## Später\nx\n", L, "## Journal"), "## Journal\n- [ ] a\n- [ ] neu\n\n\n## Später\nx\n");
assert.equal(addTodo("## Journal\n### Sub\n- [ ] a\n## Später\n", L, "## Journal"), "## Journal\n### Sub\n- [ ] a\n- [ ] neu\n## Später\n", "subsections belong to the section");
assert.equal(addTodo("# T\n", L, "## Journal"), "# T\n\n## Journal\n\n- [ ] neu\n");
assert.equal(addTodo("# T\n\n## Journal", L, "## Journal"), "# T\n\n## Journal\n\n- [ ] neu\n", "no trailing newline");

// Plain file target (no section): end of the file, next to trailing tasks; empty file; section variant.
assert.equal(addTodo("", L, ""), "- [ ] neu\n");
assert.equal(addTodo("\n", L, "## Todos"), "## Todos\n\n- [ ] neu\n");
assert.equal(addTodo("- [ ] a\n- [x] b\n", L, ""), "- [ ] a\n- [x] b\n- [ ] neu\n");
assert.equal(addTodo("# Todos\n\nnotiz\n", L, ""), "# Todos\n\nnotiz\n\n- [ ] neu\n");
assert.equal(addTodo("# Todos\n- [ ] a\n\n\n", L, ""), "# Todos\n- [ ] a\n- [ ] neu\n");

// Targets: default is daily + <captureDir>/Todos.md; names must be unique; file paths stay inside the vault.
{
  const d = todoTargets(null, { captureDir: "Inbox" }, periodic, null);
  assert.deepEqual(d.map((t) => [t.type, t.name]), [["daily", "Daily"], ["file", "Todos"]]);
  assert.equal(d[1].path, "Inbox/Todos.md");
  assert.equal(d[0].daily.folder, "Journal");
  const c = todoTargets({ targets: [{ type: "file", path: "Projects/x/backlog", name: "Backlog", section: "## Open" }, { type: "daily", name: "Heute", section: "## Aufgaben" }] }, { daily: { folder: "J" } }, null, null);
  assert.deepEqual(c[0], { type: "file", name: "Backlog", path: "Projects/x/backlog.md", section: "## Open" });
  assert.equal(c[1].daily.section, "## Aufgaben"); assert.equal(c[1].daily.folder, "J", "vault.json daily settings apply to daily targets");
  assert.throws(() => todoTargets({ targets: [{ type: "file", path: "../x.md" }] }, {}, null, null), /inside the vault/);
  assert.throws(() => todoTargets({ targets: [{ type: "file" }] }, {}, null, null), /"path"/);
  assert.throws(() => todoTargets({ targets: [{ type: "mail" }] }, {}, null, null), /unknown type/);
  assert.throws(() => todoTargets({ targets: [{ type: "file", path: "a/T.md" }, { type: "file", path: "b/T.md" }] }, {}, null, null), /twice/);
}

// New day page from a Templater template (title, creation_date, prev/next block); null for anything else.
const tpl = `---
title: <% tp.file.title %>
created: <% tp.file.creation_date("YYYY-MM-DD") %>
---
<%*
const prevDate = moment(tp.file.title, "YYYY-MM-DD").subtract(1, "day").format("YYYY-MM-DD");
const nextDate = moment(tp.file.title, "YYYY-MM-DD").add(1, "day").format("YYYY-MM-DD");
tR += \`⬅️ [[\${prevDate}]] · ➡️ [[\${nextDate}]]\`;
%>

# <% tp.file.title %>

## Journal
`;
assert.equal(renderDaily(tpl, day, "YYYY-MM-DD"), `---
title: 2026-12-04
created: 2026-12-04
---
⬅️ [[2026-12-03]] · ➡️ [[2026-12-05]]

# 2026-12-04

## Journal
`);
assert.equal(renderDaily(tpl + "<% tp.system.prompt('x') %>", day, "YYYY-MM-DD"), null);
assert.equal(renderDaily("<%* await foo(); %>", day, "YYYY-MM-DD"), null);
assert.match(skeleton(day, "YYYY-MM-DD"), /^---\ntitle: 2026-12-04\n[\s\S]*# 2026-12-04\n\n## Journal\n$/);
console.log("ok");
