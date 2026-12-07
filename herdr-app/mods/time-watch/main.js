// time-watch: Pomodoro / countdown timer, stopwatch, and per-space + branch time tracking.
// Two faces of one mod:
//  - widget (`props.pill`): a small kept window. It IS the engine: its 1 s tick rings the timer and adds up
//    the time you are active in the shown space. Closing it stops tracking.
//  - dashboard (`mod.open:time-watch`): dialog with Timer / Stopwatch / Tracking. Opening it starts the widget.
// Active = the herdr window is in front, there was input within the last `idleMin` minutes (herdr-idle, Wayland,
// setting in the Tracking tab) and the screensaver is not showing. Otherwise the time is not added to the space.
// Tracked per space name (default: its repo) and git branch. State: timer + stopwatch in shared("time-watch"), log in data/time-watch/log.json (see engine.js).
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, appHome, theme, props, closeOverlay, openOverlay, shared, setShared, spaces, window as appWindow,
  notify, playSound, nextCommand, readTextFile, writeTextFile, checking } from "herdr";
import * as E from "./engine.js";

const KEY = "time-watch", SS_KEY = "screensaver.open", SS_FRESH = 40000, FLUSH = 20000, PILL = "time-watch-pill";
const PHASE = { work: "Focus", short: "Short break", long: "Long break", count: "Countdown" };
const TABS = [["timer", "Timer"], ["stopwatch", "Stopwatch"], ["tracking", "Tracking"]];
const RANGES = [["today", "Today"], ["week", "7 days"], ["month", "30 days"], ["all", "All"]];

// One engine per app run, shared by the widget and the dashboard (module code is shared by all copies).
const G = { timer: null, sw: null, log: null, text: null, dirty: false, last: 0, state: "away", idleSince: 0, idleMin: 1, idleOff: false,
  idleLoop: false, flushing: false, seen: 0, loading: null };

const logPath = () => `${appHome()}/data/time-watch/log.json`;
const ensureState = () => {
  if (G.timer) return;
  const s = shared(KEY) ?? {}, d = E.defaultTimer();
  G.timer = { ...d, ...(s.timer ?? {}), cfg: { ...d.cfg, ...(s.timer?.cfg ?? {}) } };
  G.sw = s.sw ?? E.defaultStopwatch();
  G.idleMin = s.idleAfter ?? 1;   // (idleAfter: new key, so the old default of 3 does not stick)
};
const save = () => setShared(KEY, { timer: G.timer, sw: G.sw, idleAfter: G.idleMin });
const setIdleMin = (m) => { G.idleMin = Math.min(60, Math.max(1, Math.round(m))); save(); };
const act = (fn) => { G.timer = fn(G.timer, Date.now()); save(); };
const actSw = (fn) => { G.sw = fn(G.sw, Date.now()); save(); };

const loadLog = () => (G.loading ??= (async () => {
  const text = await readTextFile(logPath());
  G.text = text;
  try { G.log = text ? JSON.parse(text) : E.emptyLog(); } catch { G.log = E.emptyLog(); }
})());

const flush = async () => {
  if (G.flushing || !G.dirty || !G.log) return;
  G.flushing = true; G.dirty = false;
  try {
    await exec("mkdir", ["-p", `${appHome()}/data/time-watch`]);
    const text = JSON.stringify(G.log, (_k, v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v));
    try { await writeTextFile(logPath(), text, G.text); }
    catch { await writeTextFile(logPath(), text, await readTextFile(logPath())); }   // changed behind our back: we own the file
    G.text = text;
  } catch { G.dirty = true; } finally { G.flushing = false; }
};

const activeSpace = () => spaces().find((s) => s.active) ?? null;

// Learn about idleness through blocking herdr-idle calls (built by idle/install.sh): wait for 5 s without
// input, remember since when, wait for the next input. The threshold (`idleMin`) is applied in tick(), so
// changing it needs no restart. Without herdr-idle, only "window in front" counts.
const watchIdle = (cx) => {
  if (G.idleLoop) return;
  G.idleLoop = true;
  cx.spawn(async () => {
    for (;;) {
      const t0 = Date.now();
      try {
        const r = await exec("herdr-idle", G.idleSince ? ["--wait", "active"] : ["--wait", "idle", "5"], { timeout: 600000 });
        if (r.code === 0) G.idleSince = G.idleSince ? 0 : Date.now() - 5000;
        else if (r.code !== 3) throw new Error(r.stderr);
      } catch { if (Date.now() - t0 < 5000) { G.idleOff = true; G.idleSince = 0; G.idleLoop = false; return; } }
    }
  });
};

const finished = (done, now) => {
  const t = G.timer, next = t.kind === "pomodoro" ? `${PHASE[t.phase]} ${E.clock(E.phaseMs(t))}${t.running ? "" : " (waiting)"}` : "";
  if (done === "work") {
    const sp = activeSpace();
    if (sp && G.log) { E.addPomodoro(G.log, E.dayKey(now), sp.name, sp.name); G.dirty = true; }
  }
  notify({ title: done === "work" ? "Focus phase done" : done === "count" ? "Timer done" : "Break over", body: next, level: "success", timeout: 15000 });
  playSound("done");
};

/** One second of the engine. `track`: only the widget adds up time. */
const tick = (now, track) => {
  const r = E.tickTimer(G.timer, now);
  if (r.done) { G.timer = r.timer; save(); finished(r.done, now); }
  if (!track) return;
  G.seen = now;
  const dt = G.last ? now - G.last : 0;
  G.last = now;
  const w = appWindow(), front = !w || w.active, sp = activeSpace();
  const saver = now - Number(shared(SS_KEY) ?? 0) < SS_FRESH;   // the screensaver mod beats every 15 s while it shows
  if (!front) G.state = "away";
  else if (saver || E.isIdle(G.idleSince, now, G.idleMin * 60000)) { G.state = saver ? "screensaver" : "idle"; if (G.log && dt > 0 && dt <= 5000) { E.accrueIdle(G.log, E.dayKey(now), dt / 1000); G.dirty = true; } }
  else if (sp && G.log) {
    G.state = "active";
    if (dt > 0 && dt <= 5000) { E.accrue(G.log, E.dayKey(now), sp.name, sp.name, sp.branch, dt / 1000); G.dirty = true; }
  } else G.state = "away";
};

const todaySecs = (sp) => {
  const d = G.log?.days[E.dayKey(Date.now())]?.spaces[sp.name];
  return d?.secs ?? 0;
};

const openDashboard = () => openOverlay({ mod: "time-watch", kind: "dialog", width: 720, height: 540 });

const ensurePill = async () => {
  if (Date.now() - G.seen < 3000) return;
  let at;
  try { const b = JSON.parse((await readTextFile(`${appHome()}/window.json`)) ?? "{}").bounds; if (b) at = { x: Math.max(0, b[2] / 2 - 140), y: Math.max(0, b[3] - 30) }; } catch { /* default spot */ }
  openOverlay({ mod: "time-watch", kind: "window", key: PILL, keep: true, frame: "none", props: { pill: true }, ...(at ? { at } : {}) });
};

const whyNot = () => ({ idle: `no input for ${G.idleMin} min`, screensaver: "screensaver is showing", away: "herdr is not in front" })[G.state] ?? G.state;
const stateColor = (t) => ({ active: t.ansi10 ?? t.working, idle: t.ansi11 ?? t.idle, screensaver: t.ansi11 ?? t.idle, away: t.dim })[G.state] ?? t.dim;

export default class TimeWatch extends View {
  init(_p, cx) {
    this.pill = Boolean(props()?.pill);
    this.tab = "timer"; this.range = "today";
    ensureState();
    if (!this.pill) { this.handle = cx.focus_handle(); this.handle.focus(); }
    if (checking()) return;
    loadLog().then(() => cx.notify());
    if (this.pill) {
      watchIdle(cx);
      cx.timer.every(1000, (cx) => { if (G.log) tick(Date.now(), true); cx.notify(); if (Date.now() - (this.flushed ?? 0) > FLUSH) { this.flushed = Date.now(); flush(); } });
      cx.spawn(async (cx) => {
        for (;;) {
          const c = await nextCommand();
          if (c === "pomodoro") { if (G.timer.kind !== "pomodoro") act((t) => E.setKind(t, "pomodoro")); act(E.toggleTimer); }
          else if (c === "stopwatch") actSw(E.toggleSw);
          cx.notify();
        }
      });
    } else {
      cx.timer.every(1000, (cx) => { tick(Date.now(), false); cx.notify(); });
      ensurePill();
    }
  }

  async close() { if (this.pill) { G.seen = 0; await flush(); } }

  /* ---------- widget ---------- */
  // "Not counting right now" mark: two bars, drawn (a glyph may fall back to an emoji font).
  pauseIcon(color) { return h_flex().gap(2).flex_none().child(div().w(3).h(10).rounded(1).bg(color)).child(div().w(3).h(10).rounded(1).bg(color)); }

  renderPill(t) {
    const now = Date.now(), tm = G.timer, sp = activeSpace();
    const parts = [];
    const timerShown = tm.running || E.remaining(tm, now) !== E.phaseMs(tm) || tm.phase !== "work" && tm.kind === "pomodoro";
    if (timerShown) parts.push(div().text_color(tm.phase === "work" || tm.phase === "count" ? t.accent : t.ansi10 ?? t.working)
      .child(`${tm.running ? "" : "‖ "}${E.clock(E.remaining(tm, now))}`));
    if (G.sw.running || G.sw.acc > 0) parts.push(div().text_color(t.foreground).child(`⏱ ${E.clock(E.swElapsed(G.sw, now))}`));
    if (sp) parts.push(div().text_color(t.muted).max_w(180).truncate().child(`${sp.name}${sp.branch ? " · " + sp.branch : ""}  ${E.dur(todaySecs(sp))}`));
    return h_flex().id("tw-pill").h(26).px(10).gap(8).items_center().rounded(13).bg(t.popover).border_1().border_color(t.border)
      .text_size(12).cursor_pointer().hover((s) => s.bg(t.raised)).on_click(() => openDashboard())
      .tooltip(G.state === "active" ? "Counting. Click: timer, stopwatch, stats" : `Not counting: ${whyNot()}. Click: timer, stopwatch, stats`)
      .child(G.state === "active" ? div().w(8).h(8).rounded(4).bg(stateColor(t)) : this.pauseIcon(stateColor(t))).children(parts);
  }

  /* ---------- dashboard ---------- */
  btn(id, label, onClick, o = {}) {
    const t = theme();
    return h_flex().id(id).h(o.h ?? 34).px(o.px ?? 16).flex_none().rounded(6).items_center().justify_center().cursor_pointer()
      .bg(o.primary ? t.accent : o.on ? t.selected : t.raised).text_color(o.primary ? t.accent_foreground : t.foreground)
      .hover((s) => s.bg(o.primary ? t.accent : t.hover)).on_click((_e, cx) => { onClick(); cx.notify(); }).child(label);
  }
  stepper(id, label, value, unit, key, step = 1) {
    const t = theme();
    return h_flex().gap(8).items_center().h(32)
      .child(div().w(130).text_color(t.muted).child(label))
      .child(this.btn(`${id}-m`, "−", () => act((x) => E.setCfg(x, key, x.cfg[key] - step)), { h: 26, px: 10 }))
      .child(div().w(70).text_color(t.foreground).child(`${value} ${unit}`).flex_none().px(4))
      .child(this.btn(`${id}-p`, "+", () => act((x) => E.setCfg(x, key, x.cfg[key] + step)), { h: 26, px: 10 }));
  }
  bar(frac, color, h = 6) {
    const t = theme();
    return div().h(h).w_full().rounded(h / 2).bg(t.raised).overflow_hidden().child(div().h(h).rounded(h / 2).bg(color).w(`${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%`));
  }

  timerTab(t) {
    const now = Date.now(), tm = G.timer, left = E.remaining(tm, now), total = E.phaseMs(tm);
    const isPomo = tm.kind === "pomodoro", color = tm.phase === "work" || tm.phase === "count" ? t.accent : t.ansi10 ?? t.working;
    const label = isPomo ? `${PHASE[tm.phase]}${tm.phase === "work" ? `  ${tm.cycle + 1}/${tm.cfg.every}` : ""}` : "Countdown";
    return v_flex().gap(12).p(16).items_center()
      .child(h_flex().gap(6)
        .child(this.btn("k-pomo", "Pomodoro", () => act((x) => E.setKind(x, "pomodoro")), { on: isPomo }))
        .child(this.btn("k-count", "Countdown", () => act((x) => E.setKind(x, "countdown")), { on: !isPomo })))
      .child(div().text_color(t.muted).child(label))
      .child(div().text_size(64).font_semibold().text_color(tm.running ? color : t.foreground).child(E.clock(left)))
      .child(div().w(420).child(this.bar(total ? 1 - left / total : 0, color)))
      .child(h_flex().gap(8)
        .child(this.btn("t-go", tm.running ? "Pause" : left === total ? "Start" : "Resume", () => act(E.toggleTimer), { primary: true, px: 28 }))
        .child(this.btn("t-reset", "Reset", () => act(E.resetTimer)))
        .when(isPomo, (el) => el.child(this.btn("t-skip", "Skip", () => act(E.skipTimer)))))
      .child(v_flex().gap(0).pt(4).items_start()
        .when(isPomo, (el) => el.child(this.stepper("c-work", "Focus", tm.cfg.work, "min", "work", 5))
          .child(this.stepper("c-short", "Short break", tm.cfg.short, "min", "short"))
          .child(this.stepper("c-long", "Long break", tm.cfg.long, "min", "long", 5))
          .child(this.stepper("c-every", "Long break after", tm.cfg.every, "focus", "every"))
          .child(h_flex().gap(8).items_center().h(32).child(div().w(130).text_color(t.muted).child("Next phase"))
            .child(this.btn("c-auto", tm.cfg.auto ? "starts by itself" : "waits for me", () => act((x) => E.setCfg(x, "auto", !x.cfg.auto)), { h: 26 }))))
        .when(!isPomo, (el) => el.child(this.stepper("c-count", "Length", tm.cfg.count, "min", "count", 5))
          .child(h_flex().gap(6).pt(6).children([5, 10, 15, 30, 45, 60].map((m) =>
            this.btn(`p-${m}`, `${m}`, () => act((x) => E.setCfg(x, "count", m)), { h: 26, px: 12, on: tm.cfg.count === m }))))));
  }

  stopwatchTab(t) {
    const now = Date.now(), s = G.sw, el = E.swElapsed(s, now);
    return v_flex().gap(22).p(24).pt(60).items_center()
      .child(div().text_size(64).font_semibold().text_color(s.running ? t.accent : t.foreground).child(E.clock(el)))
      .child(h_flex().gap(8)
        .child(this.btn("s-go", s.running ? "Pause" : el > 0 ? "Resume" : "Start", () => actSw(E.toggleSw), { primary: true, px: 28 }))
        .child(this.btn("s-reset", "Reset", () => actSw(E.resetSw))));
  }

  trackingTab(t) {
    const now = Date.now(), sum = E.summarize(G.log ?? E.emptyLog(), E.rangeStart(this.range, now));
    const live = now - G.seen < 3000, sp = activeSpace(), max = sum.spaces[0]?.secs || 1;
    const row = (s, i) => v_flex().id(`sp-${i}`).gap(3).py(6).flex_none()
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).font_semibold().child(s.name))
        .child(div().text_color(t.dim).child(s.pomodoros ? `${s.pomodoros} focus` : ""))
        .child(div().w(70).text_color(t.foreground).child(E.dur(s.secs)))
        .child(div().w(44).text_color(t.dim).child(`${Math.round((s.secs / (sum.active || 1)) * 100)}%`)))
      .child(this.bar(s.secs / max, t.accent, 5))
      .children(s.days.flatMap((d) => [
        h_flex().gap(10).pl(12).text_size(12)
          .child(div().flex_1().min_w(0).text_color(t.muted).child(d.day))
          .child(div().w(70).text_color(t.dim).child(E.dur(d.secs))),
        ...d.branches.map((b) => h_flex().gap(10).pl(24).text_size(11)
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(b.name))
          .child(div().w(70).text_color(t.dim).child(E.dur(b.secs)))),
      ]));
    return v_flex().size_full().min_h(0).p(16).gap(10)
      .child(h_flex().gap(6).items_center()
        .children(RANGES.map(([id, l]) => this.btn(`r-${id}`, l, () => { this.range = id; }, { h: 28, px: 12, on: this.range === id })))
        .child(div().flex_1())
        .child(div().text_color(live ? t.ansi10 ?? t.working : t.ansi3).child(live
          ? `tracking${sp ? ": " + sp.name + (sp.branch ? " · " + sp.branch : "") : ""} (${G.state})`
          : "tracking off: widget closed")))
      .child(h_flex().gap(8).items_center().text_color(t.muted)
        .child(div().child("Stops counting after"))
        .child(this.btn("i-m", "−", () => setIdleMin(G.idleMin - 1), { h: 24, px: 9 }))
        .child(div().w(54).px(4).text_color(t.foreground).child(`${G.idleMin} min`))
        .child(this.btn("i-p", "+", () => setIdleMin(G.idleMin + 1), { h: 24, px: 9 }))
        .child(div().text_color(t.dim).text_size(12).child(G.idleOff ? "without input (needs herdr-idle: not found)" : "without input, or while the screensaver shows")))
      .child(h_flex().gap(18).text_color(t.muted)
        .child(div().child(`Active ${E.dur(sum.active)}`))
        .child(div().child(`Idle in front ${E.dur(sum.idle)}`))
        .child(div().child(sum.focus === null ? "Focus –" : `Focus ${Math.round(sum.focus * 100)}%`))
        .child(div().child(`Focus phases ${sum.pomodoros}`)))
      .child(v_flex().id("tw-rows").flex_1().min_h(0).overflow_y_scrollbar().gap(2)
        .when(!G.log, (el) => el.child(div().p(10).text_color(t.dim).child("loading…")))
        .when(Boolean(G.log) && sum.spaces.length === 0, (el) => el.child(div().p(10).text_color(t.dim).child("nothing tracked yet")))
        .children(sum.spaces.map(row)));
  }

  renderDashboard(t) {
    const tab = ([id, l]) => div().id(`tab-${id}`).px(12).py(5).rounded(6).cursor_pointer()
      .text_color(this.tab === id ? t.foreground : t.muted).when(this.tab === id, (el) => el.bg(t.selected))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); }).child(l);
    const ids = TABS.map(([id]) => id);
    return v_flex().id("time-watch").size_full().min_h(0).bg(t.popover).text_size(13).p(8).gap(6)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "tab" || e.key === "right") { this.tab = ids[(ids.indexOf(this.tab) + 1) % ids.length]; cx.notify(); }
        else if (e.key === "left") { this.tab = ids[(ids.indexOf(this.tab) + ids.length - 1) % ids.length]; cx.notify(); }
        else if (e.key === "space" || e.key === " ") { if (this.tab === "timer") act(E.toggleTimer); else if (this.tab === "stopwatch") actSw(E.toggleSw); cx.notify(); }
      })
      .child(h_flex().gap(6).items_center().children(TABS.map(tab))
        .child(div().flex_1()).child(div().text_size(11).text_color(t.dim).child("Tab switches · Space start/pause · Esc closes")))
      .child(div().flex_1().min_h(0).child(this.tab === "timer" ? this.timerTab(t) : this.tab === "stopwatch" ? this.stopwatchTab(t) : this.trackingTab(t)));
  }

  render() {
    const t = theme();
    return this.pill ? this.renderPill(t) : this.renderDashboard(t);
  }
}
