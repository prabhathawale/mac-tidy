// Mac Tidy — native window UI (JavaScript for Automation + Cocoa).
// Usage: osascript -l JavaScript ui.js <message|checklist|progress> '<json>'
ObjC.import('Cocoa');

var RESULT = -1, BOXES = [], ITEMS = [], TOTAL = null, PRIMARY = null, CFG = {}, IS_LIST = false;
// Windows are ordinary (not modal), so Mac Tidy goes behind other apps like any app.
var DONE = false, SERVER_MODE = false, SHOWN_ONCE = false, MODAL = false;
// Which button the red close button (and Command-W) counts as, per window. -1 = none.
var CLOSE_TAG = -1;

// Read tick state straight from the checkboxes (never from cached counts)
function ticked() {
  var out = [];
  for (var i = 0; i < BOXES.length; i++) {
    if (Number(BOXES[i].state) === 1 && !ITEMS[i].disabled) out.push(i);
  }
  return out;
}

function hr(k) {
  if (k >= 1048576) return (k / 1048576).toFixed(1) + ' GB';
  if (k >= 1024) return Math.round(k / 1024) + ' MB';
  return k + ' KB';
}

ObjC.registerSubclass({
  name: 'MacTidyTarget',
  methods: {
    'pressed:': { types: ['void', ['id']], implementation: function (s) {
      var tag = Number(s.tag);
      if (IS_LIST && tag === 1 && !CFG.allowEmpty && ticked().length === 0) {
        $.NSBeep(); if (TOTAL) TOTAL.stringValue = 'Tick at least one item first'; return;
      }
      RESULT = tag; DONE = true;
      if (MODAL) $.NSApplication.sharedApplication.stopModal; } },
    'toggled:': { types: ['void', ['id']], implementation: function (s) { refresh(); } },
    'quitApp:': { types: ['void', ['id']], implementation: function (s) { onQuit(); } },
    'closeWin:': { types: ['void', ['id']], implementation: function (s) {
      if (CLOSE_TAG < 0) { $.NSBeep(); return; }
      RESULT = CLOSE_TAG; DONE = true;
      if (MODAL) $.NSApplication.sharedApplication.stopModal; } },
    'selectAll:': { types: ['void', ['id']], implementation: function (s) {
      BOXES.forEach(function (b) { if (b.enabled) b.state = 1; }); refresh(); } },
    'quickSelect:': { types: ['void', ['id']], implementation: function (s) {
      var want = {}; (CFG.quick.keys || []).forEach(function (k) { want[k] = true; });
      BOXES.forEach(function (b, j) { if (b.enabled && !ITEMS[j].disabled) b.state = want[ITEMS[j].key] ? 1 : 0; });
      refresh(); } },
    'selectNone:': { types: ['void', ['id']], implementation: function (s) {
      BOXES.forEach(function (b) { if (b.enabled) b.state = 0; }); refresh(); } }
  }
});
var TARGET = $.MacTidyTarget.alloc.init;

// Command-Q. Classic windows: close and report QUIT. The Mac Tidy app (server.js) replaces this.
var onQuit = function () { RESULT = -99; DONE = true; if (MODAL) $.NSApplication.sharedApplication.stopModal; };
function addQuitKey(view) {
  var q = $.NSButton.buttonWithTitleTargetAction('', TARGET, 'quitApp:');
  q.keyEquivalent = 'q'; q.keyEquivalentModifierMask = 1048576;   // Command
  q.transparent = true; q.bordered = false;
  q.frame = $.NSMakeRect(0, 0, 1, 1);
  view.addSubview(q);
}

function refresh() {
  var t = ticked(), n = t.length, k = 0, avail = 0;
  for (var i = 0; i < BOXES.length; i++) if (!ITEMS[i].disabled) avail++;
  t.forEach(function (j) { k += (ITEMS[j].kb || 0); });
  if (TOTAL) TOTAL.stringValue = n + ' of ' + avail + ' selected' + (k > 0 ? '  ·  ' + hr(k) : '');
  if (PRIMARY) {
    if (CFG.showSize) PRIMARY.title = k > 0 ? CFG.primary + ' ' + hr(k) : CFG.primary;
  }
}

function txt(s, size, o) {
  o = o || {};
  var l = o.wrap ? $.NSTextField.wrappingLabelWithString(s) : $.NSTextField.labelWithString(s);
  l.font = o.bold ? $.NSFont.boldSystemFontOfSize(size) : $.NSFont.systemFontOfSize(size);
  if (o.secondary) l.textColor = $.NSColor.secondaryLabelColor;
  if (o.accent) l.textColor = $.NSColor.controlAccentColor;
  if (o.align) l.alignment = o.align;          // 1 = right, 2 = center
  if (!o.wrap) l.lineBreakMode = 4;            // truncate tail
  return l;
}

function measure(s, size, w, bold) {
  if (!s) return 0;
  var l = txt(s, size, { wrap: true, bold: bold });
  l.preferredMaxLayoutWidth = w;
  return Math.ceil(l.fittingSize.height) + 2;
}

// Tallest window that fits above the Dock and below the menu bar on this screen.
function maxWindowH() {
  try {
    var scr = $.NSScreen.mainScreen;
    if (scr && !scr.isNil()) return Math.max(360, Math.floor(scr.visibleFrame.size.height) - 24);
  } catch (e) {}
  return 700;
}

// Standard macOS window: close, minimize and (for list windows) vertical resizing.
// opts.flex = resizable; opts.noClose = no close button (progress windows).
function makeWindow(W, H, opts) {
  opts = opts || {};
  var mask = 1 | 4 | 32768;                    // titled | miniaturizable | full-size content
  if (!opts.noClose) mask |= 2;                // closable
  if (opts.flex) mask |= 8;                    // resizable
  var win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, W, H), mask, 2, false);
  win.titlebarAppearsTransparent = true;
  win.titleVisibility = 1;
  win.movableByWindowBackground = true;
  win.title = 'Mac Tidy';
  var fx = $.NSVisualEffectView.alloc.initWithFrame($.NSMakeRect(0, 0, W, H));
  fx.material = 21; fx.blendingMode = 0; fx.state = 1;   // under-window, behind-window, active
  win.contentView = fx;
  addQuitKey(fx);
  if (!opts.noClose) {
    try {                                      // red button = this window's Cancel/Back/Quit
      var cb = win.standardWindowButton(0);
      if (cb && !cb.isNil()) { cb.target = TARGET; cb.action = 'closeWin:'; }
    } catch (e) {}
    var w = $.NSButton.buttonWithTitleTargetAction('', TARGET, 'closeWin:');
    w.keyEquivalent = 'w'; w.keyEquivalentModifierMask = 1048576;   // Command-W
    w.transparent = true; w.bordered = false; w.frame = $.NSMakeRect(1, 0, 1, 1);
    fx.addSubview(w);
  }
  if (!opts.flex) { win.contentMinSize = $.NSMakeSize(W, H); win.contentMaxSize = $.NSMakeSize(W, H); }
  win.center;
  return win;
}

// Make a window resizable in height: everything above the flexible area stays pinned
// to the top, everything below it to the bottom, and the flexible views stretch.
function makeFlexible(win, W, H, flexViews, flexBottom, flexTop, minH, maxH) {
  try { pinViews(win, flexViews, flexTop); }
  catch (e) { win.contentMinSize = $.NSMakeSize(W, H); win.contentMaxSize = $.NSMakeSize(W, H); return; }   // not resizable, but still works
  win.contentMinSize = $.NSMakeSize(W, Math.min(minH, H));
  win.contentMaxSize = $.NSMakeSize(W, Math.max(maxH, H));
}
function pinViews(win, flexViews, flexTop) {
  var subs = win.contentView.subviews, n = Number(subs.count);
  for (var i = 0; i < n; i++) {
    var sv = subs.objectAtIndex(i), isFlex = false;
    for (var j = 0; j < flexViews.length; j++) if (flexViews[j] && sv.isEqual(flexViews[j])) isFlex = true;
    if (isFlex) { sv.autoresizingMask = 16; continue; }          // height sizable
    sv.autoresizingMask = (sv.frame.origin.y >= flexTop - 1) ? 8 : 32;   // pin top : pin bottom
  }
}

// Header: icon + title + subtitle. Returns its height.
var ICON = 56, HX = 24 + 56 + 16;
function headerHeight(W) {
  var subH = measure(CFG.subtitle, 13, W - HX - 24);
  return Math.max(ICON, 26 + (subH ? 4 + subH : 0));
}
function placeHeader(v, W, top) {
  var hh = headerHeight(W), subH = measure(CFG.subtitle, 13, W - HX - 24);
  if (CFG.icon) {
    var img = $.NSImage.alloc.initWithContentsOfFile(CFG.icon);
    if (img && !img.isNil()) {
      var iv = $.NSImageView.imageViewWithImage(img);
      iv.imageScaling = 3;                     // proportionally up or down
      iv.frame = $.NSMakeRect(24, top - (hh + ICON) / 2, ICON, ICON);
      v.addSubview(iv);
    }
  }
  var block = 26 + (subH ? 4 + subH : 0), ty = top - (hh - block) / 2;
  var t = txt(CFG.title || 'Mac Tidy', 20, { bold: true });
  t.frame = $.NSMakeRect(HX, ty - 26, W - HX - 24, 26); v.addSubview(t);
  if (subH) {
    var s = txt(CFG.subtitle, 13, { wrap: true, secondary: true });
    s.preferredMaxLayoutWidth = W - HX - 24;
    s.frame = $.NSMakeRect(HX, ty - 30 - subH, W - HX - 24, subH); v.addSubview(s);
  }
  return hh;
}

// Buttons, right-aligned, left-to-right order. Returns the button objects.
function placeButtons(v, W, y, titles, primaryIdx, cancelIdx) {
  var x = W - 24, made = [];
  for (var i = titles.length - 1; i >= 0; i--) {
    var b = $.NSButton.buttonWithTitleTargetAction(titles[i], TARGET, 'pressed:');
    b.tag = i; b.bezelStyle = 1; b.controlSize = 3;
    b.sizeToFit;
    var bw = Math.max(b.frame.size.width + 14, 96), bh = b.frame.size.height;
    x -= bw; b.frame = $.NSMakeRect(x, y, bw, bh); x -= 10;
    if (i === primaryIdx) b.keyEquivalent = '\r';
    else if (i === cancelIdx) b.keyEquivalent = '\u001b';
    v.addSubview(b); made[i] = b;
  }
  return made;
}

// Show a window at normal level. Only take focus when Mac Tidy is already the app
// you're using (or it's the first window); otherwise wait behind and bounce the Dock icon.
function present(app, win) {
  try { win.level = 0; } catch (e) {}              // normal window level, never floating
  var quiet = false;
  try { quiet = SERVER_MODE && SHOWN_ONCE && !app.active; } catch (e) {}
  if (quiet) {
    try { win.orderBack(null); win.makeKeyWindow; app.requestUserAttention(10); }   // one Dock bounce
    catch (e) { quiet = false; }
  }
  if (!quiet) { app.activateIgnoringOtherApps(true); win.makeKeyAndOrderFront(null); }
  SHOWN_ONCE = true;
}
// Wait for a button. Preferred: an ordinary window (goes behind other apps). If that
// event loop can't run for any reason, fall back to the classic modal session.
function runModal(app, win) {
  DONE = false; MODAL = false;
  present(app, win);
  try {
    var mask = 4294967295;                         // all common event types; safe as a JS number
    while (!DONE) {
      var ev = app.nextEventMatchingMaskUntilDateInModeDequeue(mask, $.NSDate.dateWithTimeIntervalSinceNow(0.25), $.NSDefaultRunLoopMode, true);
      if (ev && !ev.isNil()) app.sendEvent(ev);
    }
  } catch (e) {
    if (!DONE) { MODAL = true; app.runModalForWindow(win); MODAL = false; }
  }
  win.orderOut(null);
}

// ---- Modes -----------------------------------------------------------------
function message(app) {
  var W = 520, pad = 24, top = 52;
  var headH = headerHeight(W);
  var bigH = CFG.big ? 42 : 0;
  var bodyH = measure(CFG.body, 13, W - 2 * pad);
  var H = top + headH + (bigH ? 18 + bigH : 0) + (bodyH ? 18 + bodyH : 0) + 26 + 34 + 22;
  if (H > maxWindowH()) {                                     // very long text: shorten the body to fit
    bodyH = Math.max(60, bodyH - (H - maxWindowH())); H = maxWindowH();
  }
  var win = makeWindow(W, H), v = win.contentView, y = H - top;
  placeHeader(v, W, y); y -= headH;
  if (bigH) {
    y -= 18;
    var b = txt(CFG.big, 32, { bold: true, accent: true });
    b.frame = $.NSMakeRect(pad, y - bigH, W - 2 * pad, bigH); v.addSubview(b); y -= bigH;
  }
  if (bodyH) {
    y -= 18;
    var l = txt(CFG.body, 13, { wrap: true });
    l.preferredMaxLayoutWidth = W - 2 * pad;
    l.frame = $.NSMakeRect(pad, y - bodyH, W - 2 * pad, bodyH); v.addSubview(l);
  }
  if (CFG.badge) {
    var bg = txt(CFG.badge, 11, { bold: true, accent: true, align: 1 });
    bg.frame = $.NSMakeRect(W - 24 - 200, H - 34, 200, 16); v.addSubview(bg);
  }
  var titles = CFG.buttons && CFG.buttons.length ? CFG.buttons : ['OK'];
  var cancelIdx = titles.length > 1 ? 0 : -1;
  CLOSE_TAG = cancelIdx >= 0 ? cancelIdx : 0;                 // close = Cancel, or the only button
  placeButtons(v, W, 22, titles, titles.length - 1, cancelIdx);
  runModal(app, win);
  if (Number(RESULT) === -99) return 'QUIT';
  return Number(RESULT) >= 0 ? titles[Number(RESULT)] : 'CANCEL';
}

function checklist(app) {
  IS_LIST = true;
  ITEMS = CFG.items || [];
  var W = 580, pad = 24, top = 52, rowH = 56;
  // Row styles: normal (56), "header" (a bold label for a group, no checkbox, 40) and
  // "small" (a compact checkbox, 34). Heights add up, so groups read as blocks.
  var n = ITEMS.length, H_OF = { header: 40, small: 34 };
  var heights = ITEMS.map(function (it) { return H_OF[it.style] || rowH; });
  var fullRows = heights.reduce(function (a, b) { return a + b; }, 0);
  var listH = Math.min(Math.max(fullRows, rowH), 7 * rowH) + 2, vis = 7;
  var headH = headerHeight(W);
  var fixedH = top + headH + 20 + 12 + 24 + 22 + 34 + 22;    // everything except the list
  var maxH = maxWindowH(), fullListH = Math.max(fullRows, rowH) + 2;
  if (fixedH + listH > maxH) listH = Math.max(2 * rowH + 2, maxH - fixedH);   // never behind the Dock
  var H = fixedH + listH;
  CLOSE_TAG = 0;                                              // close = Cancel / Back
  var win = makeWindow(W, H, { flex: true }), v = win.contentView, y = H - top;
  placeHeader(v, W, y); y -= headH + 20;

  var listY = y - listH;
  var card = $.NSBox.alloc.initWithFrame($.NSMakeRect(pad, listY, W - 2 * pad, listH));
  card.boxType = 4; card.titlePosition = 0; card.cornerRadius = 12; card.borderWidth = 1;
  card.borderColor = $.NSColor.separatorColor;
  card.fillColor = $.NSColor.controlBackgroundColor.colorWithAlphaComponent(0.6);
  v.addSubview(card);

  var docW = W - 2 * pad - 2, docH = Math.max(fullRows, listH - 2);
  var scroll = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(pad + 1, listY + 1, docW, listH - 2));
  scroll.drawsBackground = false;
  scroll.hasVerticalScroller = fullRows > listH - 2;
  scroll.autohidesScrollers = true;
  var doc = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, docW, docH));
  var yTop = docH;
  for (var i = 0; i < n; i++) {
    var it = ITEMS[i], hh = heights[i], ry = yTop - hh, rightW = it.right ? 110 : 0;
    yTop = ry;
    if (it.style === 'header') {                 // group title: bold label on a light band
      var band = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, ry, docW, hh));
      band.boxType = 4; band.titlePosition = 0; band.borderWidth = 0; band.cornerRadius = 0;
      band.fillColor = $.NSColor.labelColor.colorWithAlphaComponent(0.06);
      doc.addSubview(band);
      var ht = txt(it.title, 13.5, { bold: true });
      ht.frame = $.NSMakeRect(16, ry + (it.detail ? 19 : 11), docW - 32 - rightW, 18); doc.addSubview(ht);
      if (it.detail) { var hd = txt(it.detail, 11.5, { secondary: true }); hd.frame = $.NSMakeRect(16, ry + 4, docW - 32 - rightW, 15); doc.addSubview(hd); }
      if (it.right) { var hr2 = txt(it.right, 12.5, { bold: true, accent: true, align: 1 }); hr2.frame = $.NSMakeRect(docW - 16 - 104, ry + (hh - 17) / 2, 104, 17); doc.addSubview(hr2); }
      var dummy = $.NSButton.checkboxWithTitleTargetAction('', TARGET, 'toggled:');
      dummy.enabled = false; dummy.hidden = true; BOXES.push(dummy); it.disabled = true;
      continue;
    }
    if (it.style === 'small') {                  // compact option row, e.g. "Keep all"
      var sc = $.NSButton.checkboxWithTitleTargetAction(it.title, TARGET, 'toggled:');
      sc.font = $.NSFont.systemFontOfSize(12);
      sc.state = it.on && !it.disabled ? 1 : 0;
      sc.frame = $.NSMakeRect(38, ry + 7, docW - 54, 20);
      doc.addSubview(sc); BOXES.push(sc);
      if (i < n - 1) { var sp2 = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, ry, docW, 1)); sp2.boxType = 2; doc.addSubview(sp2); }
      continue;
    }
    var cb = $.NSButton.checkboxWithTitleTargetAction(it.title, TARGET, 'toggled:');
    cb.font = $.NSFont.systemFontOfSize(14);
    cb.state = it.on && !it.disabled ? 1 : 0;
    if (it.disabled) cb.enabled = false;
    cb.frame = $.NSMakeRect(16, ry + 27, docW - 32 - rightW, 22);
    doc.addSubview(cb); BOXES.push(cb);
    if (it.detail) {
      var d = txt(it.detail, 11.5, { secondary: true });
      d.frame = $.NSMakeRect(38, ry + 9, docW - 38 - 16 - rightW, 16); doc.addSubview(d);
    }
    if (it.right) {
      var r = txt(it.right, 13, { bold: !it.disabled, secondary: !!it.disabled, align: 1 });
      r.frame = $.NSMakeRect(docW - 16 - 104, ry + 19, 104, 18); doc.addSubview(r);
    }
    var nextHeader = i < n - 1 && ITEMS[i + 1].style === 'header';
    if (i < n - 1 && !nextHeader && ITEMS[i + 1].style !== 'small') {
      var sep = $.NSBox.alloc.initWithFrame($.NSMakeRect(38, ry, docW - 54, 1));
      sep.boxType = 2; doc.addSubview(sep);
    }
  }
  if (n === 0) {
    var e = txt(CFG.empty || 'Nothing to show.', 13, { secondary: true, align: 2 });
    e.frame = $.NSMakeRect(0, docH / 2 - 10, docW, 20); doc.addSubview(e);
  }
  scroll.documentView = doc;
  v.addSubview(scroll);
  scroll.contentView.scrollToPoint($.NSMakePoint(0, docH - (listH - 2)));
  scroll.reflectScrolledClipView(scroll.contentView);

  // Footer: Select all / none + live total
  var fy = listY - 12 - 22;
  if (n > 1 && !CFG.noSelectAll) {
    [['Select All', 'selectAll:'], ['Select None', 'selectNone:']].forEach(function (p, j) {
      var b = $.NSButton.buttonWithTitleTargetAction(p[0], TARGET, p[1]);
      b.bordered = false; b.font = $.NSFont.systemFontOfSize(12.5);
      b.contentTintColor = $.NSColor.controlAccentColor;
      b.sizeToFit;
      b.frame = $.NSMakeRect(pad + 4 + j * 96, fy, b.frame.size.width + 4, 22);
      v.addSubview(b);
    });
  }
  TOTAL = txt('', 12.5, { secondary: true, align: 1 });
  TOTAL.frame = $.NSMakeRect(W / 2, fy + 2, W / 2 - pad - 4, 18); v.addSubview(TOTAL);

  if (CFG.badge) {
    var bg2 = txt(CFG.badge, 11, { bold: true, accent: true, align: 1 });
    bg2.frame = $.NSMakeRect(W - 24 - 200, H - 34, 200, 16); v.addSubview(bg2);
  }
  var titles = [CFG.cancel || 'Cancel', CFG.primary || 'Continue'];
  var made = placeButtons(v, W, 22, titles, 1, 0);
  PRIMARY = made[1];
  // Drag the window edge to show more or fewer rows (from 2 rows up to all of them).
  makeFlexible(win, W, H, [card, scroll], listY, listY + listH,
               fixedH + 2 * rowH + 2, Math.min(maxH, fixedH + Math.max(fullListH, listH)));
  // Optional one-click selection, e.g. "Select Extra Copies" (ticks exactly CFG.quick.keys).
  if (CFG.quick && CFG.quick.title && n > 1) {
    var qb = $.NSButton.buttonWithTitleTargetAction(CFG.quick.title, TARGET, 'quickSelect:');
    qb.bezelStyle = 1; qb.controlSize = 3; qb.sizeToFit;
    var qw = qb.frame.size.width + 14;
    qb.frame = $.NSMakeRect(pad, 22, qw, qb.frame.size.height);
    qb.autoresizingMask = 32;
    v.addSubview(qb);
  }
  refresh();
  runModal(app, win);
  if (Number(RESULT) === -99) return 'QUIT';
  if (Number(RESULT) !== 1) return 'CANCEL';
  return ticked().map(function (j) { return ITEMS[j].key; }).join('\n');
}

// Home screen: a list of tools as large clickable rows. Returns the row key.
function homeMenu(app) {
  ITEMS = CFG.items || [];
  var W = 560, pad = 24, top = 52, rowH = 64, gap = 8;
  var n = ITEMS.length, headH = headerHeight(W);
  var bigH = CFG.big ? 40 : 0;
  var fixedH = top + headH + (bigH ? 14 + bigH : 0) + 18 + 14 + 34 + 22;
  var rowsFull = Math.max(n * (rowH + gap) - gap, rowH), rowsH = rowsFull, maxH = maxWindowH();
  if (fixedH + rowsH > maxH) rowsH = Math.max(2 * (rowH + gap), maxH - fixedH);   // never behind the Dock
  var H = fixedH + rowsH;
  CLOSE_TAG = 0;                                              // close = Quit
  var win = makeWindow(W, H, { flex: true }), v = win.contentView, y = H - top;
  placeHeader(v, W, y); y -= headH;
  if (bigH) {
    y -= 14;
    var b = txt(CFG.big, 28, { bold: true, accent: true });
    b.frame = $.NSMakeRect(pad, y - bigH, W - 2 * pad, bigH); v.addSubview(b); y -= bigH;
  }
  y -= 18;
  // The tool rows live in a scroll area: if the screen is small, the list scrolls.
  var areaY = y - rowsH, sx = pad - 6, docW = W - 2 * pad + 12, docH = rowsFull;
  var area = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(sx, areaY, docW, rowsH));
  area.drawsBackground = false; area.hasVerticalScroller = true; area.autohidesScrollers = true;
  var rows = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, docW, docH));
  var outer = v; v = rows; pad = 6; W = docW; y = docH;
  for (var i = 0; i < n; i++) {
    var it = ITEMS[i], ry = y - rowH;
    var card = $.NSBox.alloc.initWithFrame($.NSMakeRect(pad, ry, W - 2 * pad, rowH));
    card.boxType = 4; card.titlePosition = 0; card.cornerRadius = 12; card.borderWidth = 1;
    card.borderColor = it.primary ? $.NSColor.controlAccentColor : $.NSColor.separatorColor;
    card.fillColor = $.NSColor.controlBackgroundColor.colorWithAlphaComponent(it.primary ? 0.85 : 0.55);
    v.addSubview(card);
    if (it.icon) {
      var img = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription(it.icon, it.title);
      if (img && !img.isNil()) {
        var iv = $.NSImageView.imageViewWithImage(img);
        iv.symbolConfiguration = $.NSImageSymbolConfiguration.configurationWithPointSizeWeight(20, 0);
        iv.contentTintColor = $.NSColor.controlAccentColor;
        iv.frame = $.NSMakeRect(pad + 16, ry + (rowH - 28) / 2, 28, 28); v.addSubview(iv);
      }
    }
    var tx = pad + 58, badgeW = it.badge ? 110 : 0;
    var t = txt(it.title, 14, { bold: true });
    t.frame = $.NSMakeRect(tx, ry + rowH / 2 + 1, W - tx - pad - 16 - badgeW, 19); v.addSubview(t);
    if (it.detail) {
      var d = txt(it.detail, 12, { secondary: true });
      d.frame = $.NSMakeRect(tx, ry + rowH / 2 - 19, W - tx - pad - 16 - badgeW, 17); v.addSubview(d);
    }
    if (it.badge) {
      var bd = txt(it.badge, 12, { bold: true, secondary: !it.badgeAccent, accent: !!it.badgeAccent, align: 1 });
      bd.frame = $.NSMakeRect(W - pad - 16 - 104, ry + (rowH - 17) / 2, 104, 17); v.addSubview(bd);
    }
    // Invisible button over the whole row so the entire card is clickable
    var hit = $.NSButton.buttonWithTitleTargetAction('', TARGET, 'pressed:');
    hit.transparent = true; hit.bordered = false; hit.tag = 100 + i;
    hit.accessibilityLabel = it.title + (it.detail ? '. ' + it.detail : '');
    hit.frame = $.NSMakeRect(pad, ry, W - 2 * pad, rowH);
    if (it.primary) hit.keyEquivalent = '\r';
    v.addSubview(hit);
    y = ry - gap;
  }
  v = outer; pad = 24; W = 560;
  area.documentView = rows;
  v.addSubview(area);
  area.contentView.scrollToPoint($.NSMakePoint(0, docH - rowsH));
  area.reflectScrolledClipView(area.contentView);
  if (CFG.footer) {
    var f = txt(CFG.footer, 11.5, { secondary: true });
    f.frame = $.NSMakeRect(pad, 28, W - 2 * pad - 120, 16); v.addSubview(f);
  }
  placeButtons(v, W, 22, [CFG.cancel || 'Quit'], -1, 0);
  makeFlexible(win, W, H, [area], areaY, areaY + rowsH, fixedH + 2 * (rowH + gap), Math.min(maxH, fixedH + rowsFull));
  runModal(app, win);
  if (Number(RESULT) === -99) return 'QUIT';
  return Number(RESULT) >= 100 ? ITEMS[Number(RESULT) - 100].key : 'CANCEL';
}

function progress(app) {
  onQuit = function () {
    if (CFG.ppid) {
      var t = $.NSTask.alloc.init; t.launchPath = '/bin/kill'; t.arguments = ['-TERM', String(CFG.ppid)]; t.launch; t.waitUntilExit;
    }
    $.NSApplication.sharedApplication.terminate(null);
  };
  var win = buildProgressWindow();
  win.level = 0;
  app.activateIgnoringOtherApps(true);
  win.makeKeyAndOrderFront(null);
  app.run;                                     // stays up until Mac Tidy closes it
  return '';
}

// Spinner window (no buttons); shared by classic mode and the Mac Tidy app
function buildProgressWindow() {
  var W = 440, H = 150;
  CLOSE_TAG = -1;
  var win = makeWindow(W, H, { noClose: true }), v = win.contentView;
  var sp = $.NSProgressIndicator.alloc.initWithFrame($.NSMakeRect(28, H - 52 - 32, 32, 32));
  sp.style = 1; sp.indeterminate = true; sp.startAnimation(null);
  v.addSubview(sp);
  var t = txt(CFG.title || 'Working…', 17, { bold: true });
  t.frame = $.NSMakeRect(76, H - 52 - 24, W - 100, 24); v.addSubview(t);
  var bh = measure(CFG.body, 12.5, W - 100);
  if (bh) {
    var s = txt(CFG.body, 12.5, { wrap: true, secondary: true });
    s.preferredMaxLayoutWidth = W - 100;
    s.frame = $.NSMakeRect(76, H - 52 - 30 - bh, W - 100, bh); v.addSubview(s);
  }
  return win;
}

function run(argv) {
  var raw = argv[1] || '{}';
  if (raw.charAt(0) === '@') {                 // data passed in a file (no size limit)
    raw = $.NSString.stringWithContentsOfFileEncodingError(raw.slice(1), 4, null).js;
  }
  CFG = JSON.parse(raw);
  var app = $.NSApplication.sharedApplication;
  // Fallback windows (when the Mac Tidy window app can't start): still show a Dock icon,
  // with Mac Tidy's own picture, so the window can be found and brought to the front.
  app.setActivationPolicy(0);                  // regular app: Dock icon + Command-Tab
  try {
    if (CFG.icon) { var di = $.NSImage.alloc.initWithContentsOfFile(CFG.icon); if (di && !di.isNil()) app.applicationIconImage = di; }
  } catch (e) {}
  try { app.finishLaunching; } catch (e) {}
  if (argv[0] === 'progress') return progress(app);
  if (argv[0] === 'checklist') return checklist(app);
  if (argv[0] === 'menu') return homeMenu(app);
  return message(app);
}
