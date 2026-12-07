// Pure helpers of vault-todo (no herdr imports, runs under node): the targets a todo can go to (today's daily
// page, a fixed markdown file), a todo line from quick syntax, where in the file it goes, and a new daily page
// from the user's Templater template.

const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** moment-style date format, the subset daily notes use: YYYY YY MM M DD D and [literal]. */
export function formatDate(fmt, d) {
  let out = "";
  for (let i = 0; i < fmt.length;) {
    if (fmt[i] === "[") { const j = fmt.indexOf("]", i); if (j < 0) throw new Error(`daily format "${fmt}": missing ]`); out += fmt.slice(i + 1, j); i = j + 1; continue; }
    const m = /^(YYYY|YY|MM|M|DD|D)/.exec(fmt.slice(i));
    if (m) {
      out += { YYYY: String(d.getFullYear()), YY: pad(d.getFullYear() % 100), MM: pad(d.getMonth() + 1), M: String(d.getMonth() + 1), DD: pad(d.getDate()), D: String(d.getDate()) }[m[1]];
      i += m[1].length;
    } else if (/[A-Za-z]/.test(fmt[i])) throw new Error(`daily format "${fmt}": "${fmt[i]}" is not supported, set "daily": {"format": …} in vault.json to YYYY/MM/DD tokens`);
    else out += fmt[i++];
  }
  return out;
}

/** Daily-note settings: vault.json "daily" wins, then Periodic Notes, then the core Daily notes plugin. */
export function dailyConfig(own, periodic, core) {
  const p = periodic?.daily?.enabled === false ? null : periodic?.daily;
  const base = (p && (p.format || p.folder) ? p : core) ?? {};
  return {
    format: own?.format || base.format || "YYYY-MM-DD",
    folder: (own?.folder ?? base.folder ?? "").replace(/^\/+|\/+$/g, ""),
    template: own?.template ?? base.template ?? "",
    section: own?.section || "## Journal",
  };
}
export const dailyPath = (cfg, d) => `${cfg.folder ? cfg.folder + "/" : ""}${formatDate(cfg.format, d)}.md`;

/** "buy milk @morgen !1" -> { text, due, priority, line }. @heute/@today, @morgen/@tomorrow, @YYYY-MM-DD; !1..!3. */
export function parseTodo(input, now) {
  let due = null, priority = null;
  const words = [];
  for (const w of input.replace(/\s+/g, " ").trim().split(" ")) {
    let m;
    if ((m = /^@(\d{4}-\d{2}-\d{2})$/.exec(w))) due = m[1];
    else if (/^@(heute|today)$/i.test(w)) due = isoDay(now);
    else if (/^@(morgen|tomorrow)$/i.test(w)) due = isoDay(addDays(now, 1));
    else if ((m = /^!([123])$/.exec(w))) priority = Number(m[1]);
    else words.push(w);
  }
  const text = words.join(" ").trim();
  if (!text) return null;
  return { text, due, priority, line: `- [ ] ${text}${due ? ` [due:: ${due}]` : ""}${priority ? ` [priority:: ${priority}]` : ""}` };
}

/** `content` with `line` at the end of `section` (a heading line like "## Journal"), or at the end of the file when
 *  `section` is empty. Next to the last task if the block ends with one, else after a blank line. A missing
 *  section is added at the end. */
export function addTodo(content, line, section) {
  if (content.trim() === "") return `${section ? section + "\n\n" : ""}${line}\n`;
  const ls = content.replace(/\n$/, "").split("\n");
  const level = section ? /^#+/.exec(section)[0].length : 0;
  const start = section ? ls.findIndex((l) => l.trim() === section) : -1;
  if (section && start < 0) return `${ls.join("\n")}\n\n${section}\n\n${line}\n`;
  let end = ls.length;
  if (section) for (let i = start + 1; i < ls.length; i++) { const h = /^(#+)\s/.exec(ls[i]); if (h && h[1].length <= level) { end = i; break; } }
  if (end === ls.length) { while (ls.length > start + 1 && ls[ls.length - 1].trim() === "") ls.pop(); end = ls.length; }   // no stray blank lines at the end of the file
  let last = end - 1;
  while (last > start && ls[last].trim() === "") last--;
  const isTask = /^\s*- \[[ xX]\]/.test(ls[last]);
  ls.splice(last + 1, 0, ...(last > start && isTask ? [line] : ["", line]));
  return ls.join("\n") + "\n";
}

/** Where todos can go, from vault.json "todo": {"targets": [...]}. Default: today's daily page and
 *  <captureDir>/Todos.md. `daily`: { type, name?, folder?, format?, template?, section? } (settings fall back to
 *  Periodic Notes / Daily notes); `file`: { type, name?, path (relative to the vault), section? }. */
export function todoTargets(cfg, vaultCfg, periodic, core) {
  const list = cfg?.targets?.length ? cfg.targets : [{ type: "daily" }, { type: "file", path: `${vaultCfg.captureDir || "Inbox"}/Todos.md` }];
  const names = new Set();
  return list.map((t, i) => {
    let out;
    if (t.type === "daily") out = { type: "daily", name: t.name || "Daily", daily: dailyConfig({ ...vaultCfg.daily, ...t }, periodic, core) };
    else if (t.type === "file") {
      const path = String(t.path ?? "").replace(/^\/+/, "");
      if (!path || path.split("/").includes("..")) throw new Error(`vault.json todo.targets[${i}]: "path" must be a file inside the vault`);
      out = { type: "file", name: t.name || path.split("/").pop().replace(/\.md$/, ""), path: /\.md$/.test(path) ? path : `${path}.md`, section: t.section || "" };
    } else throw new Error(`vault.json todo.targets[${i}]: unknown type "${t.type}" (daily, file)`);
    if (names.has(out.name)) throw new Error(`vault.json todo.targets: name "${out.name}" twice, set "name"`);
    names.add(out.name);
    return out;
  });
}

/** A new daily page from a Templater template, for the few expressions daily templates use (title, creation_date,
 *  date.now and a block that builds prev/next links); null when anything else is in there. */
export function renderDaily(template, day, fmt) {
  const title = formatDate(fmt, day), date = (f) => formatDate(f, day);
  let out = template
    .replace(/<%\*([\s\S]*?)%>/g, (_m, code) => {
      const vars = {};
      for (const m of code.matchAll(/const (\w+) = moment\(tp\.file\.title, "([^"]+)"\)\.(subtract|add)\((\d+), "day"\)\.format\("([^"]+)"\);/g))
        vars[m[1]] = formatDate(m[5], addDays(day, (m[3] === "add" ? 1 : -1) * Number(m[4])));
      const t = /tR \+= `([^`]*)`;/.exec(code);
      return t ? t[1].replace(/\$\{(\w+)\}/g, (_x, v) => vars[v] ?? "\0") : "\0";
    })
    .replace(/<%\s*tp\.file\.title\s*%>/g, title)
    .replace(/<%\s*tp\.file\.creation_date\("([^"]+)"\)\s*%>/g, (_m, f) => date(f))
    .replace(/<%\s*tp\.date\.now\("([^"]+)"\)\s*%>/g, (_m, f) => date(f));
  return /<%|\0/.test(out) ? null : out;
}

/** What a day page looks like when there is no template (or it has expressions we cannot fill). */
export const skeleton = (day, fmt) => {
  const t = formatDate(fmt, day), iso = isoDay(day);
  return `---\ntitle: ${t}\ncreated: ${iso}\nupdated: ${iso}\ntype: journal\ntags: [journal]\n---\n\n# ${t}\n\n## Journal\n`;
};
