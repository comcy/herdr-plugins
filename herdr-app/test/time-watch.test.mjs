// node herdr-app/test/time-watch.test.mjs
import assert from "node:assert/strict";
import * as E from "../mods/time-watch/engine.js";

const MIN = 60000, T0 = Date.UTC(2026, 11, 4, 10, 0, 0);

// Pomodoro: 4 focus phases, short breaks between, long break after the 4th, then a new set.
{
  let t = E.startTimer(E.defaultTimer(), T0), now = T0, seq = [], dones = [];
  for (let i = 0; i < 8; i++) {
    seq.push(t.phase);
    now = t.endsAt;
    const r = E.tickTimer(t, now); t = r.timer; dones.push(r.done);
  }
  assert.deepEqual(seq, ["work", "short", "work", "short", "work", "short", "work", "long"]);
  assert.deepEqual(dones.slice(0, 2), ["work", "short"]);
  assert.equal(t.phase, "work"); assert.equal(t.cycle, 0);
  assert.ok(t.running, "auto continues");
}
// Not yet due: nothing happens. Auto off: next phase waits stopped with its full length.
{
  const t = E.startTimer(E.defaultTimer(), T0);
  assert.equal(E.tickTimer(t, T0 + 24 * MIN).done, null);
  const manual = E.startTimer(E.setCfg(E.defaultTimer(), "auto", false), T0);
  const r = E.tickTimer(manual, T0 + 25 * MIN);
  assert.equal(r.done, "work"); assert.equal(r.timer.phase, "short");
  assert.equal(r.timer.running, false); assert.equal(r.timer.left, 5 * MIN);
}
// Pause keeps the rest; resume continues from it.
{
  let t = E.startTimer(E.defaultTimer(), T0);
  t = E.pauseTimer(t, T0 + 10 * MIN);
  assert.equal(E.remaining(t, T0 + 99 * MIN), 15 * MIN);
  t = E.startTimer(t, T0 + 50 * MIN);
  assert.equal(E.remaining(t, T0 + 55 * MIN), 10 * MIN);
}
// Countdown stops at zero, reports done once, and is ready for another run.
{
  let t = E.setKind(E.defaultTimer(), "countdown");
  t = E.setCfg(t, "count", 3);
  assert.equal(t.left, 3 * MIN, "stopped timer shows the new length");
  t = E.startTimer(t, T0);
  const r = E.tickTimer(t, T0 + 3 * MIN);
  assert.equal(r.done, "count"); assert.equal(r.timer.running, false); assert.equal(r.timer.left, 3 * MIN);
}
// Settings are clamped; changing a running timer's length does not touch the running phase.
{
  let t = E.setCfg(E.defaultTimer(), "work", 0); assert.equal(t.cfg.work, 1);
  t = E.startTimer(E.defaultTimer(), T0);
  t = E.setCfg(t, "work", 50); assert.equal(E.remaining(t, T0), 25 * MIN);
}
// Skip: next phase, stopped; reset: back to the first focus phase.
{
  let t = E.skipTimer(E.defaultTimer()); assert.equal(t.phase, "short"); assert.equal(t.cycle, 1);
  t = E.resetTimer(t); assert.equal(t.phase, "work"); assert.equal(t.cycle, 0); assert.equal(t.left, 25 * MIN);
}
// Stopwatch: start, pause, resume, reset.
{
  let s = E.startSw(E.defaultStopwatch(), T0);
  assert.equal(E.swElapsed(s, T0 + 5000), 5000);
  s = E.pauseSw(s, T0 + 7000); assert.equal(E.swElapsed(s, T0 + 99999), 7000);
  s = E.startSw(s, T0 + 10000); assert.equal(E.swElapsed(s, T0 + 12000), 9000);
  assert.deepEqual(E.resetSw(), E.defaultStopwatch());
}
// Tracking: per day, space and branch; ranges; focus ratio; spaces sorted by time.
{
  const log = E.emptyLog();
  E.accrue(log, "2026-12-01", "/w/a", "a", "main", 600);
  E.accrue(log, "2026-12-03", "/w/a", "a", "feat/x", 1200);
  E.accrue(log, "2026-12-04", "/w/b", "b", null, 300);
  E.accrue(log, "2026-12-04", "/w/a", "a-renamed", "main", 60);
  E.accrueIdle(log, "2026-12-04", 360);
  E.addPomodoro(log, "2026-12-04", "/w/a", "a-renamed");
  const all = E.summarize(log);
  assert.equal(all.active, 2160);
  assert.deepEqual(all.spaces.map((s) => [s.name, s.secs]), [["a-renamed", 1860], ["b", 300]]);
  assert.deepEqual(all.spaces[0].days, [
    { day: "2026-12-04", secs: 60, branches: [{ name: "main", secs: 60 }] },
    { day: "2026-12-03", secs: 1200, branches: [{ name: "feat/x", secs: 1200 }] },
    { day: "2026-12-01", secs: 600, branches: [{ name: "main", secs: 600 }] },
  ]);
  assert.deepEqual(all.spaces[0].branches, [{ name: "feat/x", secs: 1200 }, { name: "main", secs: 660 }]);
  assert.deepEqual(all.spaces[1].days, [{ day: "2026-12-04", secs: 300, branches: [{ name: "-", secs: 300 }] }]);
  assert.equal(all.pomodoros, 1);
  assert.equal(all.focus, 2160 / (2160 + 360));
  const today = E.summarize(log, "2026-12-04");
  assert.equal(today.active, 360); assert.equal(today.idle, 360);
  assert.equal(E.summarize(log, "2026-12-03").active, 1560);
  assert.equal(E.summarize(E.emptyLog()).focus, null);
}
// Range starts are local calendar days.
{
  const now = new Date(2026, 11, 4, 12).getTime();
  assert.equal(E.rangeStart("today", now), "2026-12-04");
  assert.equal(E.rangeStart("week", now), "2026-11-28");
  assert.equal(E.rangeStart("all", now), "");
}
// Idle counts only after the threshold; 0 means input just happened.
assert.equal(E.isIdle(0, T0, 3 * MIN), false);
assert.equal(E.isIdle(T0, T0 + 3 * MIN - 1, 3 * MIN), false);
assert.equal(E.isIdle(T0, T0 + 3 * MIN, 3 * MIN), true);
// Formatting.
assert.equal(E.clock(25 * MIN), "25:00"); assert.equal(E.clock(3725000), "1:02:05"); assert.equal(E.clock(-5), "00:00");
assert.equal(E.dur(30), "<1m"); assert.equal(E.dur(0), "0m"); assert.equal(E.dur(4320), "1h 12m"); assert.equal(E.dur(300), "5m");
console.log("ok");
