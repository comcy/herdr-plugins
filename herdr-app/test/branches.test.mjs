// node herdr-app/test/branches.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkoutBranch, cloneBareRepository, createWorktree, filterBranches, focusedRepositoryLocation, inspectRepository, listWorktreeChanges, parseBranches, scratchBranch } from "../mods/branches-code/git.js";
import { adoProject, dailyNotePath, workEntry, workItemId, workMarker, upsertWorkEntry, workNotes } from "../mods/vault-watch/work.js";

const sorted = parseBranches("old\t100\nnew\t300\nmid\t200\n", "origin/old\t\t100\norigin/new\t\t300\norigin/mid\t\t200\norigin/HEAD\trefs/remotes/origin/new\t300\n", "origin");
assert.deepEqual(sorted.local.map((branch) => branch.branch), ["mid", "new", "old"]);
assert.deepEqual(sorted.remote.map((branch) => branch.remoteRef), ["origin/mid", "origin/new", "origin/old"]);
assert.deepEqual(filterBranches(sorted, "NEW").local.map((branch) => branch.branch), ["new"]);
assert.deepEqual(filterBranches(sorted, "origin/mid").remote.map((branch) => branch.remoteRef), ["origin/mid"]);
assert.deepEqual(filterBranches(sorted, "").local.map((branch) => branch.branch), ["mid", "new", "old"]);

function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || `git ${args.join(" ")} failed`);
  return (r.stdout ?? "").trim();
}
const execGit = async (command, args, { cwd }) => {
  const r = spawnSync(command, args, { cwd, encoding: "utf8" });
  return { code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
};

const pathText = (value) => String(value).replace(/\\/g, "/");
function initRepo(path) {
  mkdirSync(path, { recursive: true });
  git(path, ["init", "-q", "-b", "main"]);
  git(path, ["config", "user.name", "Herdr Test"]);
  git(path, ["config", "user.email", "herdr-test@example.invalid"]);
  git(path, ["config", "core.autocrlf", "false"]);
  writeFileSync(join(path, "file.txt"), "main\n");
  git(path, ["add", "file.txt"]);
  git(path, ["commit", "-qm", "main"]);
}
async function fixture(fn) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "herdr-branches-")));
  try { await fn(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

assert.deepEqual(focusedRepositoryLocation(
  { space: "target-space", pane: "actual", cwd: null },
  [{ pane: "stale", focused: true, cwd: "C:/w/herdr-plugins", tab: "plugin-tab" }, { pane: "actual", focused: true, cwd: "C:/work/target-repo", tab: "target-tab" }],
  [{ id: "plugin-space", active: true, folder: "C:/w/herdr-plugins", machine: null, tabs: [{ id: "plugin-tab" }] }, { id: "target-space", active: false, folder: "C:/work/target-repo", machine: "target-machine", tabs: [{ id: "target-tab" }] }],
), { cwd: "C:/work/target-repo", on: "target-machine" });

assert.deepEqual(focusedRepositoryLocation(
  { space: "target-space", pane: null, cwd: null },
  [{ pane: "stale", focused: true, cwd: "C:/w/herdr-plugins", tab: "plugin-tab" }, { pane: "target", focused: false, cwd: "C:/work/target-repo", tab: "target-tab" }],
  [{ id: "plugin-space", active: true, folder: "C:/w/herdr-plugins", machine: null, tabs: [{ id: "plugin-tab" }] }, { id: "target-space", active: false, folder: "C:/work/target-repo", machine: "target-machine", tabs: [{ id: "target-tab" }] }],
), { cwd: "C:/work/target-repo", on: "target-machine" });

assert.equal(workItemId("features/941790-AddUnmappedKeywordsToCSV"), "941790");
assert.equal(workItemId("scratch/no-ticket"), null);
assert.deepEqual(adoProject("https://dev.azure.com/acme/Platform/_git/api"), { organization: "https://dev.azure.com/acme", org: "acme", project: "Platform" });
assert.deepEqual(adoProject("https://dev.azure.com/acme/Platform/_git/api?version=GBmain"), { organization: "https://dev.azure.com/acme", org: "acme", project: "Platform" });
assert.equal(adoProject("https://github.com/acme/api.git"), null);
assert.equal(dailyNotePath({ folder: "journal", format: "YYYY/YYYY-MM/YYYY-MM-DD" }, new Date(2026, 11, 5, 12)), "journal/2026/2026-12/2026-12-05.md");
const marker = workMarker("Platform", "941790-AddUnmappedKeywordsToCSV", "features/941790-AddUnmappedKeywordsToCSV");
const entry = workEntry({ repo: "Platform", worktree: "941790-AddUnmappedKeywordsToCSV", branch: "features/941790-AddUnmappedKeywordsToCSV", marker, workItem: { id: "941790", type: "User Story", title: "Map keywords", url: "https://dev.azure.com/acme/Platform/_workitems/edit/941790" } });
assert.ok(entry.startsWith("- [User Story 941790: Map keywords](https://dev.azure.com/acme/Platform/_workitems/edit/941790)"));
const initial = upsertWorkEntry("# 2026-12-05\n\n## Notes\n\n- Note ...\n\n## Later\n", "## Notes", marker, entry);
assert.ok(initial.includes("## Notes\n\n- Note ...\n" + entry));
assert.ok(initial.includes("\n\n## Later"));
assert.equal(workNotes(initial, marker), "");
const added = upsertWorkEntry(initial, "## Notes", marker, entry, "Investigated parser\nFound edge case");
assert.equal(workNotes(added, marker), "Investigated parser\nFound edge case");
const updated = upsertWorkEntry(added, "## Notes", marker, entry, "Updated note");
assert.equal((updated.match(/<!-- herdr-work:/g) ?? []).length, 1);
assert.equal(workNotes(updated, marker), "Updated note");
assert.ok(upsertWorkEntry("# note\n", "## Notes", marker, entry).includes("## Notes\n\n" + entry));

await fixture(async (tmp) => {
  const repoPath = join(tmp, "repo");
  initRepo(repoPath);
  git(repoPath, ["branch", "feature/local"]);
  const repo = await inspectRepository(repoPath, null, execGit);
  assert.deepEqual(repo.branches.local.map((b) => b.branch), ["feature/local", "main"]);
  const result = await checkoutBranch(repo, { kind: "local", branch: "feature/local" }, null, execGit);
  assert.equal(pathText(result.path), pathText(repoPath));
  assert.equal(result.open, false);
  assert.equal(git(repoPath, ["branch", "--show-current"]), "feature/local");
});

await fixture(async (tmp) => {
  const repoPath = join(tmp, "repo"), remotePath = join(tmp, "origin.git");
  initRepo(repoPath);
  git(tmp, ["init", "--bare", "-q", remotePath]);
  git(repoPath, ["remote", "add", "origin", remotePath]);
  git(repoPath, ["push", "-qu", "origin", "main"]);
  git(repoPath, ["switch", "-q", "-c", "feature/remote"]);
  writeFileSync(join(repoPath, "remote.txt"), "remote\n");
  git(repoPath, ["add", "remote.txt"]);
  git(repoPath, ["commit", "-qm", "remote feature"]);
  git(repoPath, ["push", "-qu", "origin", "feature/remote"]);
  git(repoPath, ["switch", "-q", "main"]);
  git(repoPath, ["switch", "-q", "-c", "feature/worktree"]);
  writeFileSync(join(repoPath, "worktree.txt"), "worktree branch\n");
  git(repoPath, ["add", "worktree.txt"]);
  git(repoPath, ["commit", "-qm", "remote worktree branch"]);
  git(repoPath, ["push", "-qu", "origin", "feature/worktree"]);
  git(repoPath, ["switch", "-q", "main"]);
  git(repoPath, ["branch", "-D", "feature/remote"]);
  git(repoPath, ["branch", "-D", "feature/worktree"]);
  git(repoPath, ["fetch", "-q", "origin"]);

  const repo = await inspectRepository(repoPath, null, execGit);
  const target = repo.branches.remote.find((b) => b.remoteRef === "origin/feature/remote");
  assert.ok(target);
  const worktreeTarget = repo.branches.remote.find((b) => b.remoteRef === "origin/feature/worktree");
  assert.ok(worktreeTarget);
  const worktree = await createWorktree(repo, worktreeTarget, null, execGit);
  assert.equal(pathText(worktree.path), pathText(join(tmp, "repo.worktrees", "feature", "worktree")));
  assert.equal(git(worktree.path, ["branch", "--show-current"]), "feature/worktree");
  assert.equal(git(worktree.path, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]), "origin/feature/worktree");
  const result = await checkoutBranch(repo, target, null, execGit);
  assert.equal(pathText(result.path), pathText(repoPath));
  assert.equal(git(repoPath, ["branch", "--show-current"]), "feature/remote");
  assert.equal(git(repoPath, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]), "origin/feature/remote");
});

await fixture(async (tmp) => {
  const repoPath = join(tmp, "repo"), worktreePath = join(tmp, "repo-feature");
  initRepo(repoPath);
  git(repoPath, ["branch", "feature"]);
  git(repoPath, ["worktree", "add", "-q", worktreePath, "feature"]);
  const repo = await inspectRepository(repoPath, null, execGit);
  const result = await checkoutBranch(repo, { kind: "local", branch: "feature" }, null, execGit);
  assert.deepEqual({ ...result, path: pathText(result.path) }, { path: pathText(worktreePath), open: true, created: false });
  assert.equal(git(repoPath, ["branch", "--show-current"]), "main");
  assert.equal(git(worktreePath, ["branch", "--show-current"]), "feature");
});

await fixture(async (tmp) => {
  const project = join(tmp, "project"), barePath = join(project, ".bare"), seed = join(tmp, "seed");
  mkdirSync(project, { recursive: true });
  initRepo(seed);
  git(seed, ["switch", "-q", "-c", "features/some-test-workztree"]);
  writeFileSync(join(seed, "bare.txt"), "bare feature\n");
  git(seed, ["add", "bare.txt"]);
  git(seed, ["commit", "-qm", "bare feature"]);
  git(seed, ["switch", "-q", "main"]);
  git(tmp, ["init", "--bare", "-q", barePath]);
  git(barePath, ["remote", "add", "origin", seed]);
  git(barePath, ["fetch", "-q", "origin"]);
  git(seed, ["remote", "add", "bare", barePath]);
  git(seed, ["push", "-q", "bare", "main:refs/heads/main"]);
  git(barePath, ["symbolic-ref", "HEAD", "refs/heads/main"]);

  const repo = await inspectRepository(barePath, null, execGit);
  assert.equal(repo.worktreeMode, true);
  assert.equal(repo.bareLayout, true);
  assert.equal(pathText(repo.repoRoot), pathText(project));
  const target = repo.branches.remote.find((b) => b.remoteRef === "origin/features/some-test-workztree");
  assert.ok(target);
  const result = await checkoutBranch(repo, target, null, execGit);
  assert.equal(pathText(result.path), pathText(join(project, "features", "some-test-workztree")));
  assert.equal(result.open, true);
  assert.equal(result.created, true);
  assert.equal(git(result.path, ["branch", "--show-current"]), "features/some-test-workztree");
  assert.equal(git(barePath, ["config", "--get", "branch.features/some-test-workztree.remote"]), "origin");
  const localMain = repo.branches.local.find((branch) => branch.branch === "main");
  const localResult = await createWorktree(repo, localMain, null, execGit);
  assert.equal(pathText(localResult.path), pathText(join(project, "main")));
  assert.equal(git(localResult.path, ["branch", "--show-current"]), "main");
});

await fixture(async (tmp) => {
  const repoPath = join(tmp, "repo");
  initRepo(repoPath);
  git(repoPath, ["switch", "-q", "-c", "feature"]);
  writeFileSync(join(repoPath, "file.txt"), "feature\n");
  git(repoPath, ["add", "file.txt"]);
  git(repoPath, ["commit", "-qm", "feature"]);
  git(repoPath, ["switch", "-q", "main"]);
  writeFileSync(join(repoPath, "file.txt"), "uncommitted user data\n");
  const repo = await inspectRepository(repoPath, null, execGit);
  await assert.rejects(checkoutBranch(repo, { kind: "local", branch: "feature" }, null, execGit));
  assert.equal(git(repoPath, ["branch", "--show-current"]), "main");
  assert.equal(readFileSync(join(repoPath, "file.txt"), "utf8"), "uncommitted user data\n");
});
 
await fixture(async (tmp) => {
  const repoPath = join(tmp, "repo");
  initRepo(repoPath);
  git(repoPath, ["branch", "feature/existing"]);
  const repo = await inspectRepository(repoPath, null, execGit);
  const existing = await createWorktree(repo, { kind: "local", branch: "feature/existing" }, null, execGit);
  assert.equal(pathText(existing.path), pathText(join(tmp, "repo.worktrees", "feature", "existing")));
  assert.equal(git(existing.path, ["branch", "--show-current"]), "feature/existing");
  assert.equal(git(repoPath, ["branch", "--show-current"]), "main");
  await assert.rejects(createWorktree(repo, { kind: "local", branch: "feature/existing" }, null, execGit), /already checked out/);

  const baseCommit = git(repoPath, ["rev-parse", "HEAD"]);
  const fresh = await createWorktree(repo, { kind: "new", branch: "feature/dialog" }, null, execGit);
  assert.equal(pathText(fresh.path), pathText(join(tmp, "repo.worktrees", "feature", "dialog")));
  assert.equal(git(fresh.path, ["branch", "--show-current"]), "feature/dialog");
  assert.equal(git(fresh.path, ["rev-parse", "HEAD"]), baseCommit);
  assert.equal(git(repoPath, ["branch", "--show-current"]), "main");
});

await fixture(async (tmp) => {
  const seed = join(tmp, "seed"), remote = join(tmp, "remote.git");
  initRepo(seed);
  git(tmp, ["init", "--bare", "-q", remote]);
  git(seed, ["push", "-q", remote, "main:refs/heads/main"]);
  git(remote, ["symbolic-ref", "HEAD", "refs/heads/main"]);

  const cloned = await cloneBareRepository(tmp, remote, "", null, execGit);
  assert.equal(cloned.name, "remote");
  assert.equal(pathText(cloned.repoRoot), pathText(join(tmp, "remote")));
  assert.equal(pathText(cloned.barePath), pathText(join(tmp, "remote", ".bare")));
  assert.equal(pathText(cloned.path), pathText(join(tmp, "remote", "main")));
  assert.equal(git(cloned.path, ["show", "HEAD:file.txt"]), "main");
  const repo = await inspectRepository(cloned.path, null, execGit);
  assert.equal(repo.bareLayout, true);
  assert.equal(repo.repoRoot, cloned.repoRoot);
  assert.equal(repo.currentBranch, "main");
  assert.equal(git(cloned.path, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]), "origin/main");
  assert.equal(git(cloned.path, ["remote", "get-url", "origin"]), remote);
  await assert.rejects(cloneBareRepository(tmp, remote, "remote", null, execGit), /already exists/);
});

await fixture(async (tmp) => {
  const repoPath = join(tmp, "repo"), now = Date.UTC(2026, 0, 2, 3, 4, 5);
  initRepo(repoPath);
  const baseCommit = git(repoPath, ["rev-parse", "HEAD"]);
  git(repoPath, ["branch", "scratch/20260102T030405Z"]);
  writeFileSync(join(repoPath, "file.txt"), "staged\n");
  git(repoPath, ["add", "file.txt"]);
  writeFileSync(join(repoPath, "file.txt"), "unstaged\n");
  writeFileSync(join(repoPath, "new.txt"), "untracked\n");

  const repo = await inspectRepository(repoPath, null, execGit);
  const branch = await scratchBranch(repo, null, execGit, now);
  assert.equal(branch, "scratch/20260102T030405Z-2");
  assert.equal(git(repoPath, ["branch", "--show-current"]), branch);
  assert.equal(git(repoPath, ["show", ":file.txt"]), "staged");
  assert.equal(readFileSync(join(repoPath, "file.txt"), "utf8"), "unstaged\n");
  assert.equal(readFileSync(join(repoPath, "new.txt"), "utf8"), "untracked\n");
  assert.equal(git(repoPath, ["rev-parse", "HEAD"]), baseCommit);
  assert.match(git(repoPath, ["status", "--porcelain", "--untracked-files=all"]), /MM file\.txt/);
  assert.match(git(repoPath, ["status", "--porcelain", "--untracked-files=all"]), /\?\? new\.txt/);
  git(repoPath, ["add", "file.txt", "new.txt"]);
  git(repoPath, ["commit", "-qm", "scratch"]);
  await assert.rejects(scratchBranch(repo, null, execGit, now + 1000), /no uncommitted changes/);
});
 
await fixture(async (tmp) => {
  const root = join(tmp, "repo");
  initRepo(root);
  git(root, ["branch", "destination"]);
  git(root, ["branch", "other"]);
  git(root, ["switch", "-q", "-c", "source"]);
  writeFileSync(join(root, "file.txt"), "staged\n");
  git(root, ["add", "file.txt"]);
  writeFileSync(join(root, "file.txt"), "unstaged\n");
  writeFileSync(join(root, "new file.txt"), "untracked\n");
  writeFileSync(join(root, "skip.txt"), "keep\n");
  const repo = await inspectRepository(root, null, execGit);
  const status = await listWorktreeChanges(root, null, execGit);
  assert.deepEqual(status.find((f) => f.path === "file.txt"), { path: "file.txt", staged: true, unstaged: true, untracked: false });
  assert.equal(status.find((f) => f.path === "new file.txt")?.untracked, true);
  const picked = [{ path: "file.txt", staged: true, unstaged: true }, { path: "new file.txt", untracked: true }];
  const destination = await createWorktree(repo, { kind: "local", branch: "destination" }, null, execGit, { source: root, branch: "source", files: picked, removeSource: false });
  assert.equal(git(destination.path, ["show", ":file.txt"]), "staged");
  assert.equal(readFileSync(join(destination.path, "file.txt"), "utf8"), "unstaged\n");
  assert.equal(readFileSync(join(destination.path, "new file.txt"), "utf8"), "untracked\n");
  assert.equal(git(destination.path, ["status", "--porcelain", "--untracked-files=all"]), "MM file.txt\n?? \"new file.txt\"");
  assert.equal(git(root, ["show", ":file.txt"]), "staged");
  assert.equal(readFileSync(join(root, "skip.txt"), "utf8"), "keep\n");

  const moved = await createWorktree(repo, { kind: "local", branch: "other" }, null, execGit, { source: root, branch: "source", files: picked, removeSource: true });
  assert.equal(git(moved.path, ["show", ":file.txt"]), "staged");
  assert.equal(readFileSync(join(moved.path, "file.txt"), "utf8"), "unstaged\n");
  assert.throws(() => readFileSync(join(root, "new file.txt"), "utf8"), { code: "ENOENT" });
  assert.equal(git(root, ["status", "--porcelain", "--untracked-files=all"]), "D  file.txt\n?? skip.txt");
  assert.equal(readFileSync(join(root, "skip.txt"), "utf8"), "keep\n");
});

await fixture(async (tmp) => {
  const root = join(tmp, "repo");
  initRepo(root);
  git(root, ["branch", "target"]);
  git(root, ["switch", "-q", "-c", "source"]);
  writeFileSync(join(root, "file.txt"), "staged\n");
  git(root, ["add", "file.txt"]);
  writeFileSync(join(root, "file.txt"), "unstaged\n");
  const repo = await inspectRepository(root, null, execGit);
  const target = await createWorktree(repo, { kind: "local", branch: "target" }, null, execGit, { source: root, branch: "source", files: [{ path: "file.txt", staged: true }], removeSource: false });
  assert.equal(git(target.path, ["show", ":file.txt"]), "staged");
  assert.equal(readFileSync(join(target.path, "file.txt"), "utf8"), "staged\n");
  assert.equal(readFileSync(join(root, "file.txt"), "utf8"), "unstaged\n");
  await assert.rejects(createWorktree(repo, { kind: "new", branch: "reject" }, null, execGit, { source: root, branch: "source", files: [{ path: "file.txt", staged: true }], removeSource: true }), /Select every state/);
  assert.equal(readFileSync(join(root, "file.txt"), "utf8"), "unstaged\n");
});

await fixture(async (tmp) => {
  const root = join(tmp, "repo");
  initRepo(root);
  git(root, ["branch", "target"]);
  git(root, ["branch", "mixed"]);
  git(root, ["switch", "-q", "-c", "source"]);
  writeFileSync(join(root, "file.txt"), "source edit\n");
  const repo = await inspectRepository(root, null, execGit);
  const result = await createWorktree(repo, { kind: "local", branch: "target" }, null, execGit, { source: root, branch: "source", files: [{ path: "file.txt", unstaged: true }], removeSource: false });
  assert.equal(git(result.path, ["status", "--porcelain"]), "M file.txt");
  assert.equal(readFileSync(join(result.path, "file.txt"), "utf8"), "source edit\n");
  git(root, ["add", "file.txt"]);
  writeFileSync(join(root, "file.txt"), "later edit\n");
  await assert.rejects(createWorktree(repo, { kind: "local", branch: "mixed" }, null, execGit, { source: root, branch: "source", files: [{ path: "file.txt", unstaged: true }], removeSource: false }), /Select the staged state/);
  assert.equal(readFileSync(join(root, "file.txt"), "utf8"), "later edit\n");
});

await fixture(async (tmp) => {
  const root = join(tmp, "repo"), source = join(tmp, "source-tree");
  initRepo(root);
  git(root, ["switch", "-q", "-c", "source"]);
  writeFileSync(join(root, "file.txt"), "source commit\n");
  git(root, ["add", "file.txt"]);
  git(root, ["commit", "-qm", "source commit"]);
  git(root, ["switch", "-q", "main"]);
  git(root, ["worktree", "add", "-q", source, "source"]);
  writeFileSync(join(source, "file.txt"), "source change\n");
  const repo = await inspectRepository(root, null, execGit);
  const selection = { source, branch: "source", files: [{ path: "file.txt", unstaged: true }], removeSource: false };
  const created = await createWorktree(repo, { kind: "new", branch: "from-source" }, null, execGit, selection);
  assert.equal(git(created.path, ["rev-parse", "HEAD"]), git(source, ["rev-parse", "HEAD"]));
  assert.equal(readFileSync(join(created.path, "file.txt"), "utf8"), "source change\n");
  git(root, ["branch", "different"]);
  await assert.rejects(createWorktree(repo, { kind: "local", branch: "different" }, null, execGit, { ...selection, removeSource: true }), /Transfer failed/);
  assert.equal(readFileSync(join(source, "file.txt"), "utf8"), "source change\n");
  assert.equal(git(source, ["status", "--porcelain"]), "M file.txt");
});

console.log("ok: recency, worktrees, cloning, scratch branches, selective staged/unstaged/untracked transfer, source removal, and conflicts");


