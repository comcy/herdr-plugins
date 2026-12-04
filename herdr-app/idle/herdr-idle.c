// herdr-idle: run a command when the Wayland session has been idle for N seconds, another when it resumes.
// Uses ext-idle-notify-v1 (KDE Plasma 6, GNOME, sway, Hyprland). Idle inhibitors (Steam, agents, video players)
// are ignored: only real input counts. With -i they hold the screensaver off like they hold off the screen lock.
// usage: herdr-idle [-i] SECONDS ON_IDLE_CMD [ON_RESUME_CMD]      (commands run with `sh -c`)
//        herdr-idle [-i] --wait idle SECONDS   exit 0 once idle that long; exit 3 after 540 s without it
//        herdr-idle [-i] --wait active         exit 0 on the next input after a quiet second (same 540 s limit)
// The --wait forms let a program (the time-watch mod) learn about idleness through one blocking call.
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <wayland-client.h>
#include "ext-idle-notify-v1-client-protocol.h"

static struct wl_seat *seat;
static struct ext_idle_notifier_v1 *notifier;
static uint32_t notifier_version;
static const char *on_idle, *on_resume;
static int wait_for;  // 0: run commands; 1: exit when idle; 2: exit when active again

static void run(const char *cmd) {
    if (!cmd || !*cmd) return;
    if (fork() == 0) { execl("/bin/sh", "sh", "-c", cmd, (char *)NULL); _exit(127); }
}
static void idled(void *d, struct ext_idle_notification_v1 *n) { if (wait_for == 1) exit(0); if (!wait_for) run(on_idle); }
static void resumed(void *d, struct ext_idle_notification_v1 *n) { if (wait_for == 2) exit(0); if (!wait_for) run(on_resume); }
static void give_up(int sig) { _exit(3); }
static const struct ext_idle_notification_v1_listener idle_listener = { idled, resumed };

static void global(void *d, struct wl_registry *r, uint32_t name, const char *iface, uint32_t ver) {
    if (!strcmp(iface, wl_seat_interface.name)) seat = wl_registry_bind(r, name, &wl_seat_interface, 1);
    else if (!strcmp(iface, ext_idle_notifier_v1_interface.name))
        notifier = wl_registry_bind(r, name, &ext_idle_notifier_v1_interface, notifier_version = ver >= 2 ? 2 : 1);
}
static void global_remove(void *d, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener registry_listener = { global, global_remove };

int main(int argc, char **argv) {
    int inhibit = argc > 1 && !strcmp(argv[1], "-i");
    argc -= inhibit; argv += inhibit;
    uint32_t ms;
    if (argc > 2 && !strcmp(argv[1], "--wait") && !strcmp(argv[2], "idle") && argc > 3 && atoi(argv[3]) > 0) { wait_for = 1; ms = (uint32_t)atoi(argv[3]) * 1000; }
    else if (argc > 2 && !strcmp(argv[1], "--wait") && !strcmp(argv[2], "active")) { wait_for = 2; ms = 1000; }
    else if (argc >= 3 && atoi(argv[1]) > 0) { on_idle = argv[2]; on_resume = argc > 3 ? argv[3] : NULL; ms = (uint32_t)atoi(argv[1]) * 1000; }
    else { fprintf(stderr, "usage: herdr-idle [-i] SECONDS ON_IDLE_CMD [ON_RESUME_CMD] | --wait idle SECONDS | --wait active\n"); return 2; }
    if (wait_for) { signal(SIGALRM, give_up); alarm(540); }
    signal(SIGCHLD, SIG_IGN);
    struct wl_display *dpy = wl_display_connect(NULL);
    if (!dpy) { fprintf(stderr, "herdr-idle: no Wayland display\n"); return 1; }
    struct wl_registry *reg = wl_display_get_registry(dpy);
    wl_registry_add_listener(reg, &registry_listener, NULL);
    wl_display_roundtrip(dpy);
    if (!seat || !notifier) { fprintf(stderr, "herdr-idle: compositor lacks ext-idle-notify-v1\n"); return 1; }
    if (!inhibit && notifier_version < 2) { fprintf(stderr, "herdr-idle: compositor too old to ignore inhibitors, honoring them\n"); inhibit = 1; }
    struct ext_idle_notification_v1 *n = inhibit ? ext_idle_notifier_v1_get_idle_notification(notifier, ms, seat)
                                                 : ext_idle_notifier_v1_get_input_idle_notification(notifier, ms, seat);
    ext_idle_notification_v1_add_listener(n, &idle_listener, NULL);
    while (wl_display_dispatch(dpy) != -1) {}
    return 1;  // compositor went away: let the service manager restart us
}
