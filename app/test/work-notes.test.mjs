import assert from "node:assert/strict";
import { adoProject, dailyNotePath, saveWorkEntry, upsertWorkEntry, workEntry, workItemId, workMarker, workNotes } from "../mods/vault-watch/work.js";

const day = new Date(2026, 11, 7, 12);
const marker = workMarker("repo", "worktree", "features/941790-task");
const item = { id: "941790", type: "User Story", title: "Map keywords", url: "https://dev.azure.com/acme/Platform/_workitems/edit/941790" };

assert.equal(workItemId("features/941790-task"), "941790");
assert.equal(workItemId("feature/42-fix"), null);
assert.deepEqual(adoProject("https://dev.azure.com/acme/Platform/_git/api"), { organization: "https://dev.azure.com/acme", org: "acme", project: "Platform" });
assert.equal(adoProject("https://github.com/acme/api.git"), null);
assert.equal(dailyNotePath({ folder: "journal", format: "YYYY/YYYY-MM/YYYY-MM-DD" }, day), "journal/2026/2026-12/2026-12-07.md");

const entry = workEntry({ repo: "api", worktree: "941790-task", branch: "features/941790-task", workItem: item, marker });
assert.match(entry, /^- \[User Story 941790: Map keywords\]\(https:\/\/dev\.azure\.com\/acme\/Platform\/_workitems\/edit\/941790\)/);
const template = "# Daily\n\n## Notes\n\n- Note ...\n\n## Later\n";
const created = upsertWorkEntry(template, "## Notes", marker, entry);
assert.ok(created.includes("## Notes\n\n- Note ...\n" + entry));
assert.ok(created.includes("\n\n## Later"));
assert.equal(workNotes(created, marker), "");
const noted = upsertWorkEntry(created, "## Notes", marker, entry, "Investigated parser\nFound edge case");
assert.equal(workNotes(noted, marker), "Investigated parser\nFound edge case");
assert.equal((upsertWorkEntry(noted, "## Notes", marker, entry).match(/<!-- herdr-work:/g) ?? []).length, 1);
assert.equal(workNotes(upsertWorkEntry(noted, "## Notes", marker, entry), marker), "Investigated parser\nFound edge case");

const files = new Map();
const readTextFile = async (path) => files.get(path) ?? null;
const writeTextFile = async (path, text, expected) => {
  assert.equal(files.get(path) ?? null, expected);
  files.set(path, text);
  return null;
};
const options = {
  vault: "vault", daily: { folder: "journal", format: "YYYY/YYYY-MM/YYYY-MM-DD", section: "## Notes" }, now: day.getTime(),
  repo: "api", worktree: "941790-task", branch: "features/941790-task", workItem: item, marker, readTextFile, writeTextFile,
};
assert.equal(await saveWorkEntry({ ...options, entry }), "journal/2026/2026-12/2026-12-07.md");
await saveWorkEntry({ ...options, entry, note: "first note" });
await saveWorkEntry({ ...options, entry, note: "updated note" });
const saved = files.get("vault/journal/2026/2026-12/2026-12-07.md");
assert.equal((saved.match(/<!-- herdr-work:/g) ?? []).length, 1);
assert.equal(workNotes(saved, marker), "updated note");

const createdFiles = new Map([["vault/templates/daily.md", "# {{date:YYYY-MM-DD}}\n\n## Notes\n\n- Note ...\n"]]);
const directories = [];
const createRead = async (path) => createdFiles.get(path) ?? null;
const createWrite = async (path, text, expected) => { assert.equal(createdFiles.get(path) ?? null, expected); createdFiles.set(path, text); return null; };
assert.equal(await saveWorkEntry({ ...options, daily: { ...options.daily, template: "templates/daily" }, readTextFile: createRead, writeTextFile: createWrite, mkdir: async (path) => directories.push(path) }), "journal/2026/2026-12/2026-12-07.md");
const createdPage = createdFiles.get("vault/journal/2026/2026-12/2026-12-07.md");
assert.ok(createdPage.startsWith("# 2026-12-07\n"));
assert.ok(createdPage.includes("## Notes\n\n- Note ...\n" + entry));
assert.deepEqual(directories, ["vault/journal/2026/2026-12"]);
console.log("ok: daily work journal entries, ADO links, idempotent visits, notes, and template creation");
