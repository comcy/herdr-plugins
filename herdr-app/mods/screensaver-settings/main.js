// Screensaver settings: on/off, timeout, preview. Palette: "Screensaver: settings".
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, closeOverlay, run } from "herdr";
import { status, setEnabled, setSeconds } from "./ctl.js";

const PRESETS = [1, 2, 5, 10, 15, 30, 60];

export default class ScreensaverSettings extends View {
  init(_p, cx) {
    this.s = null; this.error = null; this.busy = false;
    this.handle = cx.focus_handle(); this.handle.focus();
    this.reload(cx);
  }

  reload(cx) { cx.spawn(async (cx) => { this.s = await status(); cx.notify(); }); }

  /** Run a change, then show the real state again (and any error). */
  change(cx, fn) {
    if (this.busy) return;
    this.busy = true; this.error = null;
    cx.spawn(async (cx) => {
      try { await fn(); } catch (e) { this.error = String(e?.message ?? e); }
      this.s = await status(); this.busy = false; cx.notify();
    });
  }
  minutes(cx, m) { m = Math.min(180, Math.max(1, m)); this.change(cx, () => setSeconds(m * 60, this.s.enabled)); }

  btn(id, label, onClick, o = {}) {
    const t = theme();
    return h_flex().id(id).h(o.h ?? 32).px(o.px ?? 14).flex_none().rounded(6).items_center().justify_center().cursor_pointer()
      .bg(o.primary ? t.accent : o.on ? t.selected : t.raised).text_color(o.primary ? t.accent_foreground : t.foreground)
      .hover((s) => s.bg(o.primary ? t.accent : t.hover)).on_click((_e, cx) => onClick(cx)).child(label);
  }

  render() {
    const t = theme(), s = this.s, min = s ? Math.round(s.seconds / 60) : 0;
    const body = !s ? [div().text_color(t.dim).child("loading…")]
      : !s.installed ? [div().text_color(t.ansi3).child("The idle watcher is not installed."),
          div().text_color(t.muted).child("Run herdr-app/idle/install.sh once (needs gcc, wayland-scanner), then come back.")]
      : [
        h_flex().gap(12).items_center().h(36)
          .child(div().w(90).text_color(t.muted).child("Screensaver"))
          .child(this.btn("en", s.enabled ? "On" : "Off", (cx) => this.change(cx, () => setEnabled(!s.enabled)), { primary: s.enabled, px: 24 }))
          .child(div().text_size(12).text_color(t.dim).child(s.enabled ? (s.active ? "watching for input" : "enabled, not running") : "no screensaver")),
        h_flex().gap(8).items_center().h(36)
          .child(div().w(90).text_color(t.muted).child("Starts after"))
          .child(this.btn("m-", "−", (cx) => this.minutes(cx, min - 1), { h: 26, px: 10 }))
          .child(div().w(64).px(4).text_color(t.foreground).child(`${min} min`))
          .child(this.btn("m+", "+", (cx) => this.minutes(cx, min + 1), { h: 26, px: 10 })),
        h_flex().gap(6).pl(98).children(PRESETS.map((m) => this.btn(`p-${m}`, `${m}`, (cx) => this.minutes(cx, m), { h: 26, px: 11, on: min === m }))),
        div().pt(6).text_size(12).text_color(t.dim).child("Any key, click or pointer move closes it. Steam, agents and video do not hold it off."),
      ];
    return v_flex().id("ss-settings").size_full().bg(t.popover).p(20).gap(12).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e) => { if (e.key === "escape") closeOverlay(props().overlay); })
      .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Screensaver"))
      .children(body)
      .when(Boolean(this.error), (el) => el.child(div().text_color(t.ansi1).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(this.btn("preview", "Show now", () => { closeOverlay(props().overlay); run("mod.open", { name: "screensaver" }); }))
        .child(this.btn("close", "Close", () => closeOverlay(props().overlay), { primary: true })));
  }
}
