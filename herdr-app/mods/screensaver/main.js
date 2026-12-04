// Screensaver: pixelated planet bottom right (still) with drifting dust (background of comcy.github.io), in the
// colors of the current theme. Opens as a full-window overlay (`mod.open:screensaver`); any key, click or
// pointer move closes it. `idle/herdr-idle` opens it after a pause: see herdr-app/README.md.
import { View, div, image } from "gpui-kit";
import { exec, appHome, theme, props, closeOverlay, nextCommand, checking, setShared } from "herdr";

const DUST = 160;       // drifting particles; each one is three native loops, no script per frame
const GRACE = 700;      // ms after opening in which pointer moves are ignored (the click that opened it, jitter)
const MOVE = 6;         // px of pointer travel that wakes
const S = 3;            // pixel size, as in planet.py

const rnd = (a, b) => a + (b - a) * Math.random();
const hex = (v) => String(v ?? "").slice(0, 7);

export default class Screensaver extends View {
  init(_p, cx) {
    this.opened = Date.now();
    this.size = null; this.img = null; this.from = null;
    this.handle = cx.focus_handle(); this.handle.focus();
    if (checking()) return;
    // time-watch stops counting while this shows: a beat every 15 s (a stale one expires by itself), 0 on close.
    const beat = () => setShared("screensaver.open", Date.now());
    beat(); cx.timer.every(15000, beat);
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "close") return this.wake(); } });
  }

  async close() { if (!checking()) setShared("screensaver.open", 0); }

  wake() { const id = props()?.overlay; if (id) closeOverlay(id); }

  // The planet is a PNG for exactly this size and these colors, made by planet.py (stdlib only) and kept in data/.
  async paint({ width, height }) {
    const t = theme(), W = Math.round(width), H = Math.round(height);
    const sparks = [t.ansi10, t.ansi11, t.ansi13].filter(Boolean).map(hex).join(",");   // neon green, yellow, pink
    const c = [t.background, t.accent, t.ansi13 ?? t.ansi5 ?? t.accent, t.foreground].map(hex);
    const name = `planet-${W}x${H}-${[...c, sparks].map((s) => s.replace(/[#,]/g, "")).join("-")}.png`;
    this.dust = this.makeDust(W, H, t);
    const r = await exec("python3", [`${appHome()}/mods/screensaver/planet.py`, `${appHome()}/data/screensaver/${name}`, String(W), String(H), ...c, sparks]);
    if (r.code === 0) this.img = `data/screensaver/${name}`;
  }

  // Particles leave the planet's rim towards the upper left, like the radial dust of the web page.
  makeDust(W, H, t) {
    const w = Math.ceil(W / S), h = Math.ceil(H / S);
    const cx = w * 1.25 * S, cy = h * 2 * S, R = Math.hypot(w * .6 * S - cx, h * S - cy);
    const colors = [t.foreground, t.ansi10 ?? t.foreground, t.ansi11 ?? t.foreground, t.ansi13 ?? t.accent, t.accent];
    return Array.from({ length: DUST }, () => {
      const th = Math.PI * (1 + .5 * Math.random()), d0 = rnd(0, H * .35), d1 = d0 + rnd(H * .08, H * .3);
      const at = (d) => [cx + (R + d) * Math.cos(th), cy + (R + d) * Math.sin(th)];
      const [x0, y0] = at(d0), [x1, y1] = at(d1);
      return { x0, y0, x1, y1, a: rnd(.6, 1), period: rnd(6000, 16000), color: colors[(Math.random() * colors.length) | 0], size: Math.random() < .8 ? S : 2 * S };
    }).filter((p) => p.x0 > 0 && p.y0 > 0 && p.x0 < W && p.y0 < H);
  }

  render(cx) {
    const t = theme(), s = this.size;
    const root = div().id("screensaver").relative().size_full().overflow_hidden().bg(t.background)
      .track_focus(this.handle)
      .on_size_change((size, cx) => { if (!this.from) { this.from = size; this.size = size; cx.spawn(async (cx) => { await this.paint(size); cx.notify(); }); } })
      .on_key_down(() => this.wake())
      .on_mouse_down("left", () => this.wake())
      .on_mouse_down("right", () => this.wake())
      .on_mouse_move((e) => {
        if (Date.now() - this.opened < GRACE) return;
        this.last ??= e.position;
        if (Math.hypot(e.position.x - this.last.x, e.position.y - this.last.y) > MOVE) this.wake();
      });
    if (!s || !this.img) return root;
    // The planet stands still; only the dust moves.
    const planet = image(this.img).absolute().left(0).top(0).w(s.width).h(s.height);
    root.child(planet);
    for (const p of this.dust ?? []) {
      root.child(div().absolute().left(p.x0).top(p.y0).w(p.size).h(p.size).bg(p.color).opacity(p.a)
        .loop("left", { from: p.x0, to: p.x1, period: p.period, easing: "ease-in-out" })
        .loop("top", { from: p.y0, to: p.y1, period: p.period, easing: "ease-in-out" })
        .loop("opacity", { from: p.a, to: 0, period: p.period, easing: "ease-in-out" }));
    }
    return root;
  }
}
