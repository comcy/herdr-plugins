// "Screensaver: enable / disable" in the palette: flips the idle watcher (systemd user service `herdr-idle`,
// see idle/install.sh), says so, and goes away. Timeout and details: "Screensaver: settings".
import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, notify, checking } from "herdr";

const sc = (args) => exec("systemctl", ["--user", ...args]);

export default class ScreensaverToggle extends View {
  init(_p, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      let n;
      try {
        const state = (await sc(["is-enabled", "herdr-idle"])).stdout.trim();
        if (state !== "enabled" && state !== "disabled") n = { title: "Screensaver not installed", body: "Run herdr-app/idle/install.sh once.", level: "warning" };
        else {
          const on = state === "disabled", r = await sc([on ? "enable" : "disable", "--now", "herdr-idle"]);
          n = r.code === 0 ? { title: `Screensaver ${on ? "on" : "off"}`, level: "info" } : { title: "Screensaver", body: r.stderr.trim(), level: "error" };
        }
      } catch (e) { n = { title: "Screensaver", body: String(e?.message ?? e), level: "error" }; }
      notify({ ...n, timeout: 4000 });
      closeOverlay(props().overlay);
    });
  }
  render() { return div().size_full(); }
}
