// Quick todo: one line, Enter, and `- [ ] …` is appended to a target in the vault (vault.json, same file as
// vault-watch): by default today's daily page (end of "## Journal", created from the daily template when it does
// not exist yet) or <captureDir>/Todos.md. Tab switches the target; more targets: vault.json "todo".
// Quick syntax: @heute / @morgen / @YYYY-MM-DD -> [due:: …], !1 !2 !3 -> [priority:: n].
// Open: palette "Vault: quick todo", the "+ Todo" button of the Vault panel, or key "mod.open:vault-todo".
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, theme, home, appHome, readTextFile, writeTextFile, props, closeOverlay, notify, window, shared, setShared } from "herdr";
import { dailyConfig, dailyPath, parseTodo, addTodo, renderDaily, skeleton, isoDay, todoTargets } from "./todo.js";

const win = () => window()?.platform === "windows";
const mkdir = (dir) => (win() ? exec("powershell", ["-NoProfile", "-Command", `New-Item -ItemType Directory -Force -LiteralPath '${dir}'`]) : exec("mkdir", ["-p", dir]));
const json = async (path) => { try { return JSON.parse((await readTextFile(path)) ?? "null"); } catch { return null; } };

async function loadConfig() {
  const text = await readTextFile(`${appHome()}/vault.json`);
  if (!text) throw new Error(`create ${appHome()}/vault.json  {"path": "~/path/to/vault"}`);
  const c = JSON.parse(text);
  if (!c.path) throw new Error("vault.json: \"path\" missing");
  const path = c.path.replace(/^~/, home()).replace(/\/$/, "");
  const targets = todoTargets(c.todo, c, await json(`${path}/.obsidian/plugins/periodic-notes/data.json`), await json(`${path}/.obsidian/daily-notes.json`));
  return { path, targets };
}

/** Path of a target's file for today, relative to the vault. */
const targetPath = (tg, now) => (tg.type === "daily" ? dailyPath(tg.daily, now) : tg.path);

/** Append `line` to a target; returns the file's path relative to the vault. */
async function addToTarget(cfg, tg, line) {
  const now = new Date(), rel = targetPath(tg, now), file = `${cfg.path}/${rel}`;
  const section = tg.type === "daily" ? tg.daily.section : tg.section;
  for (let attempt = 0; ; attempt++) {
    const old = await readTextFile(file);
    let base = old;
    if (old === null) {   // no file yet: daily page from the user's template (else a bare page), other files start empty
      if (tg.type === "daily") {
        const tpl = tg.daily.template && (await readTextFile(`${cfg.path}/${tg.daily.template.replace(/(\.md)?$/, ".md")}`));
        base = (tpl && renderDaily(tpl, now, tg.daily.format)) || skeleton(now, tg.daily.format);
      } else base = "";
      await mkdir(file.slice(0, file.lastIndexOf("/")));
    }
    try { await writeTextFile(file, addTodo(base, line, section), old); return rel; }   // rejects if the file changed meanwhile (Obsidian, sync)
    catch (e) { if (attempt >= 3) throw e; }
  }
}

export default class VaultTodo extends View {
  init(_p, cx) {
    this.cfg = null; this.err = null; this.busy = false; this.added = []; this.sel = 0;
    this.input = InputState.new({ placeholder: "New todo   (@heute @morgen @2026-12-24  !1 !2 !3)" });
    this.input.on("change", (_e, cx) => { this.err = null; cx.notify(); });
    this.input.on("submit", (_e, cx) => { if (!this.skip) this.save(cx, false); });
    this.input.focus(); cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => {
      try { this.cfg = await loadConfig(); this.sel = Math.max(0, this.cfg.targets.findIndex((t) => t.name === shared("vault-todo")?.target)); }
      catch (e) { this.err = String(e.message ?? e); }
      cx.notify();
    });
  }

  pick(i, cx) {
    const n = this.cfg?.targets.length;
    if (!n) return;
    this.sel = (i + n) % n; this.added = [];
    setShared("vault-todo", { target: this.cfg.targets[this.sel].name });   // remembered for next time
    this.input.focus(); cx.notify();
  }

  save(cx, keepOpen) {
    const todo = parseTodo(this.input.value(), new Date());
    if (!todo || !this.cfg || this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const rel = await addToTarget(this.cfg, this.cfg.targets[this.sel], todo.line);
        this.err = null; this.input.set_value("");
        if (keepOpen) { this.added.push(todo.text); this.input.focus(); }
        else { notify({ title: "Todo added", body: `${todo.text}  →  ${rel}`, level: "success", timeout: 3500 }); closeOverlay(props().overlay); }
      } catch (e) { this.err = String(e.message ?? e); }
      this.busy = false; cx.notify();
    });
  }

  render() {
    const t = theme(), today = isoDay(new Date());
    const tg = this.cfg?.targets[this.sel];
    const where = tg && `→ ${targetPath(tg, new Date())}${(tg.type === "daily" ? tg.daily.section : tg.section) ? " · " + (tg.type === "daily" ? tg.daily.section : tg.section) : ""}`;
    const hint = this.err ?? (this.added.length ? `✓ ${this.added.length} added: ${this.added[this.added.length - 1]}` : where ?? "loading…");
    return v_flex().id("vault-todo").track_focus(this.handle).w_full().p(16).gap(8).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); }
        else if (e.key === "tab") { this.pick(this.sel + (e.modifiers.shift ? -1 : 1), cx); cx.stop_propagation(); }
        else if (e.key === "enter" && (e.modifiers.control || e.modifiers.shift)) { this.skip = true; this.save(cx, true); cx.timer.after(80, () => { this.skip = false; }); cx.stop_propagation(); }
      })
      .child(h_flex().items_center().child(div().flex_1().text_size(14).font_semibold().child("Quick todo"))
        .child(div().text_size(11).text_color(t.dim).child(`Enter adds · Ctrl+Enter adds and stays · Tab target · Esc  (${today})`)))
      .when((this.cfg?.targets.length ?? 0) > 1, (el) => el.child(h_flex().gap(6).children(this.cfg.targets.map((x, i) =>
        div().id(`tg-${i}`).px(10).py(3).rounded(6).text_size(12).cursor_pointer().text_color(i === this.sel ? t.foreground : t.muted)
          .bg(i === this.sel ? t.selected : t.raised).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(i, cx)).child(x.name)))))
      .child(div().id("todo-input").h(34).px(10).flex().items_center().rounded(8).border_1().border_color(t.accent).bg(t.background).cursor_text()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(this.input).w_full().h_full().text_size(13).text_color(t.foreground)))
      .child(div().text_size(11.5).text_color(this.err ? t.ansi1 : t.dim).truncate().child(hint));
  }
}
