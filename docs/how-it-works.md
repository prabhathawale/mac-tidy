# How Mac Tidy works

A tour of the code for anyone changing it. Mac Tidy has no compiled code and no build step. It is a bash script (`tidy.sh`) plus a few JavaScript for Automation (JXA) files that draw native Cocoa windows. The `.app` folder is the whole app.

---

## The pieces

```
MacOS/MacTidy ──exec──▶ Resources/tidy.sh ── the app's logic (bash)
                              │
                              ├─ windows ──▶ "Mac Tidy" window app (ui.js + server.js, built on first run)
                              │               └─ fallback: one osascript per window (ui.js)
                              ├─ launch agents (all optional, all user-level):
                              │     local.mactidy.weekly    ── tidy.sh --auto, Sundays 10:00
                              │     local.mactidy.menubar   ── menubar.js + stats.sh
                              │     local.mactidy.announce  ── announce-status.sh (Bonjour)
                              └─ updates ──▶ GitHub Releases latest.json (signed)
```

`tidy.sh` runs in four modes:

| Mode | Started by | What it does |
|---|---|---|
| *(none)* | double-clicking the app | the home screen and every tool |
| `--clean` | menu bar › Scan & Clean… | opens straight into Scan & Clean |
| `--auto` | the weekly launch agent | logs, Xcode build products and download caches only, with no windows |
| `--demo` | Preview a Clean | every screen with sample numbers; nothing is touched |

A lock folder (`~/Library/Application Support/MacTidy/running.lock`) stops two copies from running at once, for example the weekly run while you have the app open.

---

## Who runs what (and why)

1. The Mac Tidy you open runs `tidy.sh` as a **launcher**. It builds the window app if needed (`WindowApp/Mac Tidy.app`), opens it, passes on any start option (`--clean`, `--demo`), waits for a `handoff` file and exits.
2. The window app starts `tidy.sh --worker` as its own child process (`server.js` `run()`). The worker does all the work and shows its windows through the window app.

This matters for privacy permissions. macOS gives folder access (Desktop, Documents, Downloads) and app control to the app that started a process. A bundle whose executable is a shell script can't receive them: macOS refused silently, never prompted, and never listed it in Files & Folders. The compiled window app can, so macOS asks for "Mac Tidy" and lists it there. Privacy mode resets both bundle IDs (`local.mactidy.ui` and the older `local.mactidy`). If the window app can't start, the launcher carries on itself with classic windows.

## Windows

The goal was real checkboxes (AppleScript's `choose from list` can't multi-select without Shift-clicking), windows that behave like a normal app's, and nothing to compile.

### The window app
- On first run, `build_ui_app` concatenates `ui.js` and `server.js`, compiles them with `osacompile -l JavaScript -s` into `~/Library/Application Support/MacTidy/WindowApp/MacTidyUI.app`, renames it "Mac Tidy" (bundle ID `local.mactidy.ui`), removes `NSRequiresAquaSystemAppearance` so it follows dark mode, and ad-hoc signs it.
- It is rebuilt only when the checksum of `ui.js`/`server.js` changes.
- It is the process that shows **Mac Tidy** in the menu bar and the Dock, and that ⌘Q quits.

### Talking to it
Bash and the window app talk through files in `…/MacTidy/ui/`:

1. `tidy.sh` writes `req` with a unique ID, the window mode and the data, using write-then-rename so the request is never half-written.
2. `server.js` polls every 0.15 s, shows the window, and writes `resp` starting with the same ID.
3. Quitting writes `quit` and sends SIGTERM to bash (its PID is in `bash.pid`). Bash then runs the privacy cleanup before exiting.

### Window modes (`ui.js`)
| Mode | Used for |
|---|---|
| `message` | alerts and choices (up to three buttons) |
| `checklist` | every tick list: checkbox, title, detail, size; greyed-out rows for empty categories |
| `menu` | the home screen |
| `progress` | an indeterminate bar while scanning or cleaning |

The checklist reads ticks directly from the checkboxes when **Next** is pressed, and beeps if nothing is ticked. An earlier version relied on each box's toggle action and could silently return nothing (the "Next did nothing" bug).

Every window has the standard close and minimize buttons (`makeWindow`). The close button and ⌘W press the window's `CLOSE_TAG` button: Cancel or Back in lists and alerts, Quit on the home screen. The progress window has no close button. The home screen's tool rows and every checklist sit in a scroll view, so the window is never taller than the screen's visible area (`maxWindowH`, above the Dock). `makeFlexible` makes those windows resizable in height only: views above the list stay pinned to the top, views below to the bottom, and the list stretches.

If the window app can't start (`start_ui_server` waits up to 30 s, then rebuilds once and retries), the fallback osascript windows switch to a regular activation policy with Mac Tidy's icon, so they still appear in the Dock and Command-Tab.

Windows run in a manual event loop (`nextEventMatchingMask…`) at normal window level, so clicking another app sends Mac Tidy behind it. If that loop fails, it falls back to `runModalForWindow`. If the window app can't start at all, `tidy.sh` falls back to a one-off `osascript` per window. Any error is shown with its **Details** rather than a bare "hit a problem".

---

## The remove flow

Every tool follows the same steps:

1. **Measure** each candidate (`size_<key>`). Items under 64 KB are shown greyed out as "Nothing to clean right now".
2. **Show** a checklist. Nothing is ticked except an app chosen for uninstall and its exact-bundle-ID files.
3. **Remove** only what was ticked:
   - Anything you might want back (installers, large files, old `node_modules`, uninstalled apps) goes through `to_trash`. It finds a free name in `~/.Trash` (`name`, `name (1)`, …), moves with `mv -n` so nothing is ever overwritten, and then checks that the source is really gone and the destination really exists.
   - Rebuildable things (logs, caches, Xcode build products) are deleted directly.
   - An old `node_modules` is offered only if the project has a `package.json` and **no** file in the project (outside `node_modules` folders) changed in 90 days (`project_recent`). Checking only `package.json` and the folder's own date listed projects still in use.
4. **Record** every path in this run's `~/Library/Logs/MacTidy/removed-<date>.txt` (via `record` / `record_stream`).
5. **Report** the real space freed. `settle_free` waits for the free-space number to stop changing, because APFS updates it a few seconds late.

### Duplicate Files
- `dup_candidates` lists files of at least `DUP_MIN_KB` (100 KB) in the six user folders with one `find` and one `stat` pass. It drops cloud-only files (the `SF_DATALESS` flag; reading them would download them), files mostly not on disk, and hard links (same device and inode). It keeps only sizes seen at least twice and stops collecting after `DUP_MAX_FILES` (50,000).
- `dup_groups` then checksums in two passes: the first 1 MB of each candidate (`md5`) to rule most files out cheaply, then the whole file only where size and first 1 MB both match another file. MD5 is used only to *find* likely copies; nothing is removed on a checksum alone.
- `dup_flow` shows each set as a "Keep all N copies of …" row followed by one row per copy titled with its folder. At most 60 sets or 160 rows are shown, biggest waste first.
- After **Move to Trash**: a ticked "Keep all" wins over ticked copies in the same set and is saved to `duplicates-keep.txt` as checksum + path lines. A set is hidden next time only if every current path is in that file. A set with every copy ticked is skipped. Every other ticked copy is compared with `cmp` against an unticked copy right before `to_trash`, and skipped if they no longer match.

### Uninstall Apps
- `is_protected_app` hides apps in `/System`, `com.apple.*` bundle IDs, apps marked `LSUIElement` or `LSBackgroundOnly` (menu bar and background apps), and the `PROTECTED_NAMES` list (sync, backup, window-manager, password and security apps).
- `leftovers_for` looks for:
  - **Bundle ID matches** in the usual Library folders: Application Support, Caches, Logs, Preferences, Containers, Group Containers, Application Scripts, Saved Application State, HTTPStorages, WebKit, Cookies and LaunchAgents in your Library, plus `/Library` Application Support, Caches, Logs, Preferences, LaunchAgents, LaunchDaemons and PrivilegedHelperTools. These are pre-ticked. Files named `<id>.something` (a helper, a sub-preference) count only if the ID has at least 3 parts and no other installed app owns that name (`prefix_ok`), so uninstalling `com.dev.app` never takes `com.dev.app.pro`'s files.
  - **App-name matches**, only in your own Application Support, Caches and Logs, and never for generic names like "Google", "Microsoft", "Helper" or "Update" (`GENERIC_NAMES`). These are never pre-ticked.
- `find_orphans` ("possible leftovers from deleted apps") only looks in Caches, Preferences, Saved Application State, HTTPStorages and WebKit. It lists bundle IDs whose developer prefix (like `com.citrix`) no installed app shares. It is never pre-ticked.
- Paths containing `|`, tabs or newlines are skipped (`safe_entry`), because `|` separates checklist fields.

### The admin password
Only `/Library` items left by an app you're uninstalling need it.

- `admin_trash` builds one command, with every path quoted by `printf %q`, and passes it straight to `do shell script … with administrator privileges`.
- There is no temporary script file, so nothing can be swapped between writing it and running it.
- As root, the command moves each item to your Trash with the same never-overwrite naming, then gives ownership back to you.
- Anything that can't be moved is reported and left in place. There is no `rm -rf` fallback.

---

## Privacy mode

- **No Full Disk Access.** macOS's normal folder prompts (Downloads, Desktop, Documents) and the Automation prompt (to quit apps through Finder) cover everything the app does.
- **On quit** (button, ⌘Q, or the window app closing), `end_session` runs `tccutil reset` for `SystemPolicyDownloadsFolder`, `SystemPolicyDesktopFolder`, `SystemPolicyDocumentsFolder` and `AppleEvents`, for bundle ID `local.mactidy` only. It then shows a checklist of what was removed. If Full Disk Access is still on from an old version, it opens the right Settings page, because only the user can switch that off.
- The weekly run and the menu bar monitor only touch `~/Library` and developer folders, which need no prompts.

---

## Menu bar monitor

- `stats.sh` writes CPU, memory and disk numbers to a small file every 5 seconds. `menubar.js` (a JXA `NSStatusItem`) only reads that file, which keeps the always-running process small.
- If the monitor's own memory goes over 120 MB, it exits with code 75. Its launch agent has `KeepAlive` → `SuccessfulExit = false`, so launchd starts a fresh one.
- **Scan & Clean…** in its menu runs `open "Mac Tidy.app" --args --clean`.

---

## Signed updates

```
publisher's Mac                          GitHub Releases                 a friend's Mac
~/.mactidy-signing/private.pem ──sign──▶ MacTidy-x.y.zip + latest.json ──▶ tidy.sh (once a day)
(RSA-3072, never committed)              {version,url,sha256,sig,notes}    Resources/update-pubkey.pem
```

An installed copy installs an update only if **all** of these hold:

1. The feed and download URLs are `https://`. curl runs with `--proto =https --proto-redir =https`, so it can't be downgraded by a redirect.
2. The version is newer than the installed one.
3. `openssl dgst -sha256 -verify update-pubkey.pem` accepts the signature on the zip.
4. The zip's SHA-256 matches `latest.json`.
5. The new app's `update-pubkey.pem` is byte-identical to the installed one, so a hijacked feed can't swap in a new key.
6. The version in the new app's own `Info.plist` equals `latest.json`'s and is newer than the installed one. The signature covers the zip, not the version number, so without this an older signed release could be offered as new (a downgrade).

The old copy is moved to the Trash (never deleted). The launch agents are rewritten or reloaded so they point at the new code, and the new version opens. The status announcer's agent holds no version number: `announce-status.sh` reads it from the app's `Info.plist`, so the phone shows the right version after an update.

`latest.json` is read with JXA's `JSON.parse`, because `plutil` can't read JSON. That bug once broke both the publish script and the status announcer.

---

## Logs and records

| File | What |
|---|---|
| `~/Library/Logs/MacTidy.log` | Activity and errors. When it passes 1 MB it is moved to `.old` and a new one starts. |
| `~/Library/Logs/MacTidy/removed-<date>_<time>-<pid>.txt` | One per run: every path deleted, trashed or thinned. The last 20 are kept. |
| `~/Library/Application Support/MacTidy/last_run.json` | Date and KB freed by the last clean (read by the iPhone status). |

---

## Known pitfalls

- **JXA and Cocoa constants:** `NSEventMaskAny` overflows in JXA. Use the literal `4294967295`. Assigning `null` to `window.appearance` crashes, so leave it unset to follow the system appearance.
- **`plutil` and JSON:** `plutil -lint` / `-extract` reject JSON files ("Unexpected character {"). Use JXA or a fixed-format `sed`.
- **APFS free space lags** for a few seconds after deletes. Measure with `settle_free`, not straight after.
- **Folder names ending in `.app`** inside caches aren't apps. Only real bundles with an `Info.plist` are treated as apps.
- **Freshly emptied folders** have a new modification date, so they look "recently used". Ages are taken before cleaning, not after.
- **Testing:** a dry-run harness can run `tidy.sh` on Linux by stubbing `osascript`, `mdfind`, `tmutil` and friends, with the `osascript` stub playing the user. `tidy.sh` sets its own `PATH`, so the stubs must be put first after that line.
