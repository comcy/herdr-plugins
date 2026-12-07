const pad = (value) => String(value).padStart(2, "0");
const addDays = (date, count) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);

export function dailyFormat(format, date) {
  const values = { YYYY: String(date.getFullYear()), YY: pad(date.getFullYear() % 100), MM: pad(date.getMonth() + 1), M: String(date.getMonth() + 1), DD: pad(date.getDate()), D: String(date.getDate()) };
  return String(format || "YYYY-MM-DD").replace(/\[([^\]]*)\]|YYYY|YY|MM|M|DD|D/g, (token, literal) => literal ?? values[token]);
}

export function dailyConfig(own, periodic, core) {
  const p = periodic?.daily?.enabled === false ? null : periodic?.daily;
  const base = (p && (p.format || p.folder) ? p : core) ?? {};
  return { format: own?.format || base.format || "YYYY-MM-DD", folder: (own?.folder ?? base.folder ?? "").replace(/^\/+|\/+$/g, ""), template: own?.template ?? base.template ?? "", section: own?.section || "## Journal" };
}

export function dailyNotePath(daily, date) {
  return `${daily.folder ? `${daily.folder}/` : ""}${dailyFormat(daily.format, date)}.md`;
}

function renderDaily(template, day, format) {
  const title = dailyFormat(format, day), date = (token) => dailyFormat(token, day);
  const out = String(template ?? "").replace(/\{\{date:([^}]+)\}\}/g, (_match, token) => date(token))
    .replace(/<%\*([\s\S]*?)%>/g, (_match, code) => {
      const vars = {};
      for (const match of code.matchAll(/const (\w+) = moment\(tp\.file\.title, "([^"]+)"\)\.(subtract|add)\((\d+), "day"\)\.format\("([^"]+)"\);/g)) vars[match[1]] = dailyFormat(match[5], addDays(day, (match[3] === "add" ? 1 : -1) * Number(match[4])));
      const text = /tR \+= `([^`]*)`;/.exec(code);
      return text ? text[1].replace(/\$\{(\w+)\}/g, (_x, name) => vars[name] ?? "\0") : "\0";
    })
    .replace(/<%\s*tp\.file\.title\s*%>/g, title)
    .replace(/<%\s*tp\.file\.creation_date\("([^"]+)"\)\s*%>/g, (_match, token) => date(token))
    .replace(/<%\s*tp\.date\.now\("([^"]+)"\)\s*%>/g, (_match, token) => date(token));
  return /<%|\0/.test(out) ? null : out;
}

function skeleton(day, format) {
  const title = dailyFormat(format, day), iso = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  return `---\ntitle: ${title}\ncreated: ${iso}\nupdated: ${iso}\ntype: journal\ntags: [journal]\n---\n\n# ${title}\n\n## Journal\n`;
}

export function adoProject(remote) {
  const value = String(remote ?? "");
  const https = /^(https?:\/\/)([^/]+)\/([^/]+)\/([^/]+)\/_git\/[^/?#]+/i.exec(value);
  if (https) return { organization: `${https[1]}${https[2]}/${encodeURIComponent(decodeURIComponent(https[3]))}`, org: decodeURIComponent(https[3]), project: decodeURIComponent(https[4]) };
  const ssh = /(?:ssh:\/\/git@ssh\.dev\.azure\.com\/v3\/|git@ssh\.dev\.azure\.com:v3\/)([^/]+)\/([^/]+)\/[^/?#]+/i.exec(value);
  return ssh ? { organization: `https://dev.azure.com/${encodeURIComponent(ssh[1])}`, org: decodeURIComponent(ssh[1]), project: decodeURIComponent(ssh[2]) } : null;
}

export const workItemId = (branch) => /(?:^|[^0-9])([0-9]{3,})(?=$|[^0-9])/.exec(String(branch ?? ""))?.[1] ?? null;

export async function resolveWorkItem(branch, remote, exec, options = {}) {
  const id = workItemId(branch), project = adoProject(remote);
  if (!id || !project) return null;
  try {
    const command = options.platform === "windows" ? "az.cmd" : "az";
    const args = ["boards", "work-item", "show", "--id", id, "--organization", project.organization, "--project", project.project, "--output", "json"];
    const result = await exec(command, args, { cwd: options.cwd, on: options.on, timeout: 30000 });
    if (result.code !== 0) return null;
    const item = JSON.parse(result.stdout), fields = item.fields ?? {};
    return { id: String(item.id ?? id), type: fields["System.WorkItemType"] ?? "Work item", title: fields["System.Title"] ?? "", url: item._links?.html?.href ?? `${project.organization}/${encodeURIComponent(project.project)}/_workitems/edit/${id}` };
  } catch { return null; }
}

export const workMarker = (repo, worktree, branch) => `<!-- herdr-work:${[repo, worktree, branch].map((value) => encodeURIComponent(String(value ?? ""))).join(":")} -->`;

export function workEntry({ repo, worktree, branch, workItem, marker }) {
  const item = workItem?.url
    ? `[${String(workItem.type ?? "Work item").replace(/[\[\]\\]/g, "\\$&")} ${workItem.id}${workItem.title ? `: ${String(workItem.title).replace(/[\[\]\\]/g, "\\$&")}` : ""}](${String(workItem.url).replace(/[()\\]/g, "\\$&")})`
    : null;
  const location = `${repo} · ${worktree}${branch && branch !== worktree ? ` · ${branch}` : ""}`;
  return `- ${item ? `${item} — ` : ""}${location} ${marker}`;
}

export function workNotes(content, marker) {
  const lines = String(content ?? "").replace(/\r\n?/g, "\n").split("\n"), index = lines.findIndex((line) => line.includes(marker));
  if (index < 0) return "";
  const notes = [];
  for (let i = index + 1; i < lines.length && /^ {2,}-\s/.test(lines[i]);) {
    let value = lines[i++].replace(/^ {2,}-\s/, "");
    while (i < lines.length && /^ {4,}\S/.test(lines[i])) value += `\n${lines[i++].replace(/^ {4}/, "")}`;
    notes.push(value);
  }
  return notes.join("\n");
}

export function upsertWorkEntry(content, section, marker, entry, note) {
  const lines = String(content ?? "").replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && lines.at(-1) === "") lines.pop();
  const level = /^#+/.exec(section)?.[0].length ?? 2;
  let start = lines.findIndex((line) => line.trim() === section);
  if (start < 0) { if (lines.length) lines.push(""); lines.push(section, ""); start = lines.length - 2; }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) { const heading = /^(#+)\s/.exec(lines[i]); if (heading && heading[1].length <= level) { end = i; break; } }
  if (end === start + 1 && lines[start + 1] !== "") { lines.splice(start + 1, 0, ""); end++; }
  let index = lines.findIndex((line, i) => i > start && i < end && line.includes(marker));
  if (index < 0) { while (end > start + 2 && lines[end - 1] === "") end--; index = end; lines.splice(index, 0, entry); } else lines[index] = entry;
  if (note !== undefined) {
    let childEnd = index + 1;
    while (childEnd < lines.length && /^ {2,}(?:-|\S)/.test(lines[childEnd])) childEnd++;
    lines.splice(index + 1, childEnd - index - 1);
    const children = String(note ?? "").trim().split("\n").filter(Boolean).map((line, i) => i ? `    ${line}` : `  - ${line}`);
    if (children.length) lines.splice(index + 1, 0, ...children);
  }
  return lines.join("\n") + "\n";
}

export async function saveWorkEntry({ vault, daily, now, repo, worktree, branch, workItem, marker, note, entry, readTextFile, writeTextFile, mkdir }) {
  if (!vault || !daily?.format) throw new Error("Configure vault.path and Daily Notes settings to enable work notes.");
  const date = new Date(now), path = dailyNotePath(daily, date), file = `${vault}/${path}`;
  entry ??= workEntry({ repo, worktree, branch, workItem, marker });
  for (let attempt = 0; ; attempt++) {
    const old = await readTextFile(file);
    let content = old;
    if (content === null) {
      const template = daily.template && await readTextFile(`${vault}/${daily.template.replace(/(\.md)?$/, ".md")}`);
      content = template ? renderDaily(template, date, daily.format) ?? skeleton(date, daily.format) : skeleton(date, daily.format);
      if (mkdir) await mkdir(file.slice(0, file.lastIndexOf("/")));
    }
    try { await writeTextFile(file, upsertWorkEntry(content, daily.section || "## Notes", marker, entry, note), old); return path; }
    catch (error) { if (attempt >= 3) throw error; }
  }
}

export async function workDailyConfig(vault, readTextFile, own) {
  const readJson = async (path) => { try { return JSON.parse((await readTextFile(path)) ?? "null"); } catch { return null; } };
  const config = await readJson(`${vault}/.obsidian/daily-notes.json`), periodic = await readJson(`${vault}/.obsidian/plugins/periodic-notes/data.json`);
  return dailyConfig(own, periodic, config);
}

async function configuredWork({ appHome, home, readTextFile }) {
  const raw = await readTextFile(`${appHome()}/vault.json`), config = raw ? JSON.parse(raw) : {};
  const vault = config.path?.replace(/^~/, home()).replace(/\\/g, "/").replace(/\/$/, "");
  if (!vault) throw new Error(`set "path" in ${appHome()}/vault.json to enable work notes`);
  const daily = await workDailyConfig(vault, readTextFile, config.daily);
  return { vault, daily: { ...daily, section: "## Notes" } };
}

export async function createWorkNote({ work, appHome, home, readTextFile, writeTextFile, mkdir, exec, platform, openOverlay }) {
  const { vault, daily } = await configuredWork({ appHome, home, readTextFile });
  const marker = workMarker(work.repo, work.worktree, work.branch);
  const remote = work.workItem ? null : await exec("git", ["remote", "get-url", "origin"], { cwd: work.folder, on: work.on });
  const workItem = work.workItem ?? await resolveWorkItem(work.branch, remote.code === 0 ? remote.stdout.trim() : "", exec, { cwd: work.folder, on: work.on, platform: platform() });
  const entry = workEntry({ ...work, workItem, marker }), now = new Date(), path = dailyNotePath(daily, now);
  const old = await readTextFile(`${vault}/${path}`), note = workNotes(old ?? "", marker);
  await saveWorkEntry({ vault, daily, now: now.getTime(), ...work, workItem, marker, note, readTextFile, writeTextFile, mkdir });
  const result = { ...work, workItem, marker, entry, note, path };
  if (openOverlay) openOverlay({ mod: "vault-watch", kind: "dialog", width: 560, height: 430, props: { mode: "work-note", work: result } });
  return result;
}

export async function saveWorkNote({ work, text, appHome, home, readTextFile, writeTextFile, mkdir }) {
  const { vault, daily } = await configuredWork({ appHome, home, readTextFile });
  const marker = work.marker, entry = workEntry({ ...work, marker, workItem: work.workItem });
  return saveWorkEntry({ vault, daily, now: Date.now(), ...work, marker, entry, note: text, readTextFile, writeTextFile, mkdir });
}

export async function currentWorktree({ focused, spaces, panes, exec }) {
  const focus = focused(), space = spaces().find((item) => item.id === focus?.space) ?? spaces().find((item) => item.active);
  const pane = focus?.pane ? panes().find((item) => item.pane === focus.pane) : panes().find((item) => item.focused && item.cwd);
  const on = space?.machine ?? null, folder = pane?.cwd ?? focus?.cwd ?? space?.folder;
  if (!folder) throw new Error("Open a repository before adding work notes.");
  const [top, common, branch] = await Promise.all([
    exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, on }),
    exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on }),
    exec("git", ["branch", "--show-current"], { cwd: folder, on }),
  ]);
  if (top.code !== 0 || common.code !== 0 || branch.code !== 0) throw new Error("The focused folder is not inside a Git repository.");
  const commonDir = String(common.stdout).trim().replace(/\\/g, "/"), parts = commonDir.split("/").filter(Boolean), leaf = parts.at(-1);
  const repo = leaf === ".git" || leaf === ".bare" ? parts.at(-2) : leaf.replace(/\.git$/i, "");
  return { repo, worktree: branch.stdout.trim() || "detached HEAD", branch: branch.stdout.trim() || "HEAD", folder: top.stdout.trim(), on };
}
