// Control of the screensaver's idle watcher: the systemd user service `herdr-idle` (idle/install.sh) decides
// *whether* it runs (enabled), data/screensaver/seconds says *when* (read by idle/herdr-idle-run at start).
import { exec, appHome, readTextFile, writeTextFile } from "herdr";

const UNIT = "herdr-idle", DEFAULT = 300;
const file = () => `${appHome()}/data/screensaver/seconds`;
const sc = (args) => exec("systemctl", ["--user", ...args]);

/** { installed, enabled, active, seconds } */
export async function status() {
  let enabled = "", active = "";
  try { enabled = (await sc(["is-enabled", UNIT])).stdout.trim(); active = (await sc(["is-active", UNIT])).stdout.trim(); } catch { /* no systemd */ }
  const n = parseInt(await readTextFile(file()), 10);
  return { installed: enabled === "enabled" || enabled === "disabled", enabled: enabled === "enabled", active: active === "active", seconds: n > 0 ? n : DEFAULT };
}

export async function setEnabled(on) {
  const r = await sc([on ? "enable" : "disable", "--now", UNIT]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `systemctl exited with ${r.code}`);
}

/** Save the timeout; a running watcher restarts to pick it up. */
export async function setSeconds(seconds, running) {
  await exec("mkdir", ["-p", `${appHome()}/data/screensaver`]);
  await writeTextFile(file(), `${seconds}\n`, await readTextFile(file()));
  if (running) await sc(["restart", UNIT]);
}
