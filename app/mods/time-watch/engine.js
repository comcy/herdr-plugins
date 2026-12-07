// Pure logic of time-watch (no herdr imports, so it runs under node): pomodoro/countdown timer, stopwatch,
// and the per-space/branch time log. All times are ms since the epoch unless named `secs`.

const MIN = 60000;

export const defaultTimer = () => ({
  kind: "pomodoro",                 // "pomodoro" | "countdown"
  phase: "work",                    // "work" | "short" | "long" | "count"
  running: false,
  endsAt: 0,                        // while running
  left: 25 * MIN,                   // while paused / stopped
  cycle: 0,                         // focus phases finished in the current set
  cfg: { work: 25, short: 5, long: 15, every: 4, auto: true, count: 10 },
});
export const defaultStopwatch = () => ({ running: false, since: 0, acc: 0 });

export const phaseMs = (t, phase = t.phase) =>
  (phase === "work" ? t.cfg.work : phase === "short" ? t.cfg.short : phase === "long" ? t.cfg.long : t.cfg.count) * MIN;
export const remaining = (t, now) => (t.running ? Math.max(0, t.endsAt - now) : t.left);

export const startTimer = (t, now) => (t.running ? t : { ...t, running: true, endsAt: now + t.left });
export const pauseTimer = (t, now) => (t.running ? { ...t, running: false, left: Math.max(0, t.endsAt - now) } : t);
export const toggleTimer = (t, now) => (t.running ? pauseTimer(t, now) : startTimer(t, now));
export const resetTimer = (t) => {
  const phase = t.kind === "pomodoro" ? "work" : "count";
  const r = { ...t, phase, running: false, cycle: 0, endsAt: 0 };
  return { ...r, left: phaseMs(r) };
};
export const setKind = (t, kind) => resetTimer({ ...t, kind });
/** Change one setting (minutes / count / auto). A stopped timer shows the new length at once. */
export const setCfg = (t, key, value) => {
  const lim = { work: [1, 180], short: [1, 60], long: [1, 90], every: [1, 12], count: [1, 600] }[key];
  const v = lim ? Math.min(lim[1], Math.max(lim[0], Math.round(value))) : value;
  const r = { ...t, cfg: { ...t.cfg, [key]: v } };
  const touches = (key === "count" && r.phase === "count") || key === r.phase;
  return !r.running && touches && r.left === phaseMs(t) ? { ...r, left: phaseMs(r) } : r;
};

/** What follows the current phase of a pomodoro set. */
export const nextPhase = (t) => {
  if (t.phase === "work") {
    const c = t.cycle + 1;
    return c >= t.cfg.every ? { phase: "long", cycle: 0 } : { phase: "short", cycle: c };
  }
  return { phase: "work", cycle: t.cycle };
};

/** Skip to the next phase without finishing this one. Stopped, so nothing rings. */
export const skipTimer = (t) => {
  if (t.kind !== "pomodoro") return resetTimer(t);
  const n = { ...t, ...nextPhase(t), running: false, endsAt: 0 };
  return { ...n, left: phaseMs(n) };
};

/** Advance a running timer whose time is up. Returns the new timer and what happened (`done`: the
 *  phase that just ended, or null). A pomodoro goes on by itself when `cfg.auto`, a countdown stops. */
export const tickTimer = (t, now) => {
  if (!t.running || now < t.endsAt) return { timer: t, done: null };
  const done = t.phase;
  if (t.kind !== "pomodoro") return { timer: { ...resetTimer(t) }, done };
  const n = { ...t, ...nextPhase(t), running: false, endsAt: 0 };
  n.left = phaseMs(n);
  return { timer: t.cfg.auto ? { ...n, running: true, endsAt: now + n.left } : n, done };
};

export const swElapsed = (s, now) => s.acc + (s.running ? now - s.since : 0);
export const startSw = (s, now) => (s.running ? s : { ...s, running: true, since: now });
export const pauseSw = (s, now) => (s.running ? { running: false, since: 0, acc: swElapsed(s, now) } : s);
export const toggleSw = (s, now) => (s.running ? pauseSw(s, now) : startSw(s, now));
export const resetSw = () => defaultStopwatch();

/* ---- tracking ---- */

export const emptyLog = () => ({ v: 1, days: {} });
const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

const entry = (log, day, key, name) => {
  const d = (log.days[day] ??= { idle: 0, spaces: {} });
  const e = (d.spaces[key] ??= { name, secs: 0, pomodoros: 0, branches: {} });
  e.name = name;
  return e;
};
/** `secs` of active time in a space (`key`: its folder, else name) on a branch. */
export const accrue = (log, day, key, name, branch, secs) => {
  const e = entry(log, day, key, name), b = branch || "-";
  e.secs += secs; e.branches[b] = (e.branches[b] ?? 0) + secs;
};
/** `secs` the herdr window was in front but nobody touched anything (past the idle threshold). */
export const accrueIdle = (log, day, secs) => { (log.days[day] ??= { idle: 0, spaces: {} }).idle += secs; };
export const addPomodoro = (log, day, key, name) => { entry(log, day, key, name).pomodoros += 1; };

/** First day (inclusive) of a range ending today: "today" | "week" | "month" | "all". */
export const rangeStart = (range, now) => {
  const back = { today: 0, week: 6, month: 29 }[range];
  return back === undefined ? "" : dayKey(now - back * 86400000);
};

/** Totals over days from `from` to `to` inclusive ("" = open end), by repo (space key) and, inside it, by worktree
 *  (branch), each with the days it was worked on (newest first). Biggest first. */
export const summarize = (log, from = "", to = "") => {
  const repos = new Map();
  let active = 0, idle = 0, pomodoros = 0;
  for (const [day, d] of Object.entries(log.days)) {
    if (day < from || (to && day > to)) continue;
    idle += d.idle ?? 0;
    for (const [key, e] of Object.entries(d.spaces)) {
      const r = repos.get(key) ?? { key, name: e.name, secs: 0, pomodoros: 0, branches: new Map(), days: new Map() };
      r.name = e.name; r.secs += e.secs; r.pomodoros += e.pomodoros ?? 0;
      const dayBranches = [];
      for (const [b, v] of Object.entries(e.branches)) {
        const w = r.branches.get(b) ?? { name: b, secs: 0, days: [] };
        w.secs += v; w.days.push({ day, secs: v });
        r.branches.set(b, w);
        dayBranches.push({ name: b, secs: v });
      }
      r.days.set(day, { secs: e.secs, branches: dayBranches.sort((a, b) => b.secs - a.secs) });
      repos.set(key, r);
      active += e.secs; pomodoros += e.pomodoros ?? 0;
    }
  }
  const list = [...repos.values()].sort((a, b) => b.secs - a.secs).map((r) => ({
    ...r,
    branches: [...r.branches.values()].sort((a, b) => b.secs - a.secs).map((w) => ({ ...w, days: w.days.sort((a, b) => b.day.localeCompare(a.day)) })),
    days: [...r.days].sort(([a], [b]) => b.localeCompare(a)).map(([day, data]) => ({ day, ...data })),
  }));
  return { spaces: list, active, idle, pomodoros, focus: active + idle > 0 ? active / (active + idle) : null };
};

/** Repo name from `git rev-parse --git-common-dir --show-toplevel` (absolute paths): the folder holding `.git` or
 *  `.bare` (so every worktree of a repo gives the same name), `foo` for a bare `foo.git`. */
export const repoName = (commonDir, toplevel) => {
  const base = (p) => p.replace(/\/+$/, "").split("/").pop();
  if (!commonDir) return toplevel ? base(toplevel) : null;
  const b = base(commonDir);
  if (b === ".git" || b === ".bare") return base(commonDir.replace(/\/+$/, "").split("/").slice(0, -1).join("/")) || null;
  if (b.endsWith(".git")) return b.slice(0, -4);
  return base(toplevel || commonDir);
};

/** Idle since `since` (ms, 0 = not idle) counts once it lasted `afterMs`. */
export const isIdle = (since, now, afterMs) => since > 0 && now - since >= afterMs;

/** "Today · Fri 2026-12-05", "Yesterday · Thu 2026-12-04", else "Wed 2026-12-03". */
export const dayLabel = (day, now) => {
  const [y, m, d] = day.split("-").map(Number);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(y, m - 1, d).getDay()];
  const prev = new Date(now); prev.setDate(prev.getDate() - 1);
  const pre = day === dayKey(now) ? "Today · " : day === dayKey(prev.getTime()) ? "Yesterday · " : "";
  return `${pre}${wd} ${day}`;
};

/** Newest day first, each with its own totals (see summarize). Days with data only, but today and yesterday are
 *  always there, so an empty day shows as empty instead of missing. At most `limit` days. */
export const byDay = (log, now, limit = 30) => {
  const prev = new Date(now); prev.setDate(prev.getDate() - 1);
  const days = new Set([dayKey(now), dayKey(prev.getTime()), ...Object.keys(log.days)]);
  return [...days].sort().reverse().slice(0, limit).map((day) => ({ day, label: dayLabel(day, now), ...summarize(log, day, day) }));
};

/* ---- formatting ---- */

export const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
};
export const dur = (secs) => {
  const m = Math.floor(secs / 60);
  if (secs > 0 && m < 1) return "<1m";
  return m >= 60 ? `${Math.floor(m / 60)}h ${pad(m % 60)}m` : `${m}m`;
};
