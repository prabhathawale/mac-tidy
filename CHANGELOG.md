# What's new

## 1.3 — December 2026

- **New: Duplicate Files.** Finds files over 100 KB with exactly the same content in Desktop, Documents, Downloads, Movies, Music and Pictures, even if they have different names.
  - Easy-to-read groups: each file gets a bold title with its number of copies and the space they waste, then one row per copy, named by its folder ("Documents › GC & VISA › Anshika").
  - **Select Extra Copies:** one click ticks every copy except one of each (the one with the original name, or else the oldest). Then click Move to Trash. Nothing is ticked until you choose.
  - **Keep all:** mark copies you keep on purpose and they won't be listed again, unless a new copy appears.
  - At least one copy of every file is always kept, and each copy is checked byte for byte just before it moves to the Trash.
  - Files only in iCloud are never downloaded to check them.
- **Standard Mac window buttons:** every window has the red close button and the yellow minimize button. Close (or ⌘W) means Cancel or Back in a list, and Quit on the home screen; your privacy cleanup still runs. The progress window can be minimized but not closed.
- **Windows fit your screen and can be resized:** the home screen and lists are never taller than the space between the menu bar and the Dock. Drag the bottom edge to show more or fewer rows, and the list scrolls if it doesn't fit.
- **Fixed: macOS never asked for folder access, so Mac Tidy couldn't read Desktop, Documents or Downloads.** A script-based app can't receive macOS privacy permissions, so macOS refused silently, never prompted, and never listed Mac Tidy in Files & Folders. Mac Tidy's own window app (a real app) now starts the cleanup work itself. macOS asks "Mac Tidy would like to access files in your Documents folder", lists Mac Tidy in Privacy & Security, and the access is still removed when you quit.
- **Fixed: no Dock icon, wrong name and wrong icon.** The window app was deleted every time it was built, because its folder (`UI`) and the message folder (`ui`) were the same folder on a Mac disk. It now has its own folder, is called **Mac Tidy**, and shows Mac Tidy's icon instead of the Script Editor one.
- **Choose what each tool may use, in one window.** When you open Large & Old Files, Duplicate Files, Scan & Clean or Uninstall Apps, a checkbox window lists the folders it reads and the other permissions it may need (like quitting apps). Untick anything you don't want to allow; macOS then asks only for what's ticked. Unticked folders are left out of the results. If you don't allow quitting, busy apps are only listed, and Uninstall Apps asks you to quit the app yourself. If a folder stays off, Mac Tidy offers **Open Settings** or **Continue Without Them**. Everything is removed again when you quit.

## 1.2 — 2 December 2026

- **Old `node_modules` folders now go to the Trash** instead of being deleted, as the user guide always said. They're offered only if **no** file in the project changed in 90 days; before, only `package.json` and the folder's own date were checked, so a project still in use could be listed.
- **Safer updates:** after unzipping, Mac Tidy checks that the app inside really is the version `latest.json` promised and is newer than yours. The signature covers the zip but not the version number, so an older signed release could otherwise have been passed off as new.
- **Uninstall Apps no longer catches a sibling app's files.** Files named `<app ID>.something` count as leftovers only if the ID has 3+ parts and no other installed app owns that name (uninstalling `com.dev.app` no longer lists `com.dev.app.pro`'s settings).
- **Fixed:** after an automatic update, Phone Tidy kept showing the old Mac Tidy version. The status launch agent no longer stores a version number; it's rewritten on update, and on first launch for anyone who already had the switch on.

## 1.1 — 1 December 2026

- **Show Status on iPhone** (off by default). The Phone Tidy iPhone app's "Your Mac" card can now show this Mac's free space, CPU, memory, and the last clean over your Wi-Fi. It's read-only: only numbers and the Mac's name are announced, and nothing can be changed from the phone. Format: [docs/phone-tidy-status.md](docs/phone-tidy-status.md).
- Mac Tidy now saves the date and size of each clean as `last_run.json` for the status card.
- Fixed: the status announcer couldn't read the last-clean file (`plutil` can't read JSON).

## 1.0 — November 2026

First public release.

- **Large & Old Files:** files over 500 MB, and files over 100 MB not opened in a year.
- **Uninstall Apps:** shows each app's leftovers. Exact-bundle-ID files are ticked; name-only matches and orphan guesses are not. Apple, background, menu bar and sync apps are never listed.
- **Scan & Clean:** developer files, old `node_modules`, old installers, package caches, logs, app caches (listed last, with a note), and Time Machine local snapshots. Nothing is pre-ticked.
- **Menu Bar Monitor:** CPU, memory, disk and the busiest apps, kept under 120 MB.
- **Weekly Auto-Clean:** logs, Xcode build products and download caches only.
- **Privacy mode:** no Full Disk Access, and folder and app-control access is reset when you quit.
- **Signed automatic updates** from GitHub Releases.
- Native checkbox windows that follow light or dark mode, don't float above other apps, and support ⌘Q everywhere.
- A record of every removal in `~/Library/Logs/MacTidy/`.

### Before 1.0
Private betas (numbered 2.x) were shared with a few friends. Their feedback and a full safety review shaped 1.0:

- The Uninstall **Next** button now always responds.
- The admin step no longer uses a script file and has no permanent-delete fallback.
- Trash moves never overwrite.
- System cleaning and the "free memory" step were removed.
