// panel.js — macOS 原生轻量分段阅读窗（JXA + AppKit，由 Config.js 后台拉起）
ObjC.import("Cocoa");
ObjC.import("Foundation");
ObjC.import("AppKit");
ObjC.import("stdlib");

function readAndRemove(path) {
  const fm = $.NSFileManager.defaultManager;
  const content = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
  try { fm.removeItemAtPathError(path, null); } catch (_) {}
  return content ? ObjC.unwrap(content) : "";
}

function replacePreviousInstance(pidPath) {
  const myPid = $.NSProcessInfo.processInfo.processIdentifier;
  try {
    const prev = $.NSString.stringWithContentsOfFileEncodingError(pidPath, $.NSUTF8StringEncoding, null);
    if (prev) {
      const pid = parseInt(ObjC.unwrap(prev).trim(), 10);
      if (pid > 1 && pid !== myPid) {
        const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
        if (app && !app.isNil()) app.terminate;
      }
    }
  } catch (_) {}
  try {
    $.NSString.stringWithString(String(myPid)).writeToFileAtomicallyEncodingError(pidPath, true, $.NSUTF8StringEncoding, null);
  } catch (_) {}
}

function screenForMouse() {
  const mouse = $.NSEvent.mouseLocation;
  const screens = $.NSScreen.screens;
  const count = screens.count;
  for (let i = 0; i < count; i++) {
    const s = screens.objectAtIndex(i);
    if ($.NSPointInRect(mouse, s.frame)) return s;
  }
  return $.NSScreen.mainScreen;
}

function run(argv) {
  if (!argv || !argv.length) return;
  const filePath = String(argv[0]);
  const text = readAndRemove(filePath);
  if (!text.trim()) return;

  const pidPath = "/tmp/bidi-translate-panel.pid";
  replacePreviousInstance(pidPath);

  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);

  const screen = screenForMouse();
  const visible = screen ? screen.visibleFrame : $.NSMakeRect(0, 0, 1280, 800);

  const width = Math.min(580, Math.max(380, Math.floor(visible.size.width * 0.42)));
  const maxHeight = Math.min(640, Math.floor(visible.size.height * 0.65));
  const minHeight = 140;
  const padX = 20;
  const topInset = 28;
  const footerHeight = 32;

  const scrollWidth = width - padX * 2;
  const scrollView = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(padX, footerHeight + 8, scrollWidth, 300));
  scrollView.setHasVerticalScroller(true);
  scrollView.setHasHorizontalScroller(false);
  scrollView.setAutohidesScrollers(true);
  scrollView.setDrawsBackground(false);
  scrollView.setAutoresizingMask($.NSViewWidthSizable | $.NSViewHeightSizable);

  const textView = $.NSTextView.alloc.initWithFrame($.NSMakeRect(0, 0, scrollWidth, 300));
  textView.setEditable(false);
  textView.setSelectable(true);
  textView.setDrawsBackground(false);
  textView.setVerticallyResizable(true);
  textView.setHorizontallyResizable(false);
  textView.setTextContainerInset($.NSMakeSize(2, 4));
  textView.setAutoresizingMask($.NSViewWidthSizable);
  textView.textContainer.setContainerSize($.NSMakeSize(scrollWidth - 16, 100000));
  textView.textContainer.setWidthTracksTextView(true);

  const paragraph = $.NSMutableParagraphStyle.alloc.init;
  paragraph.setLineSpacing(5);
  paragraph.setParagraphSpacing(10);
  paragraph.setLineBreakMode($.NSLineBreakByWordWrapping);

  textView.setFont($.NSFont.systemFontOfSize(15));
  textView.setTextColor($.NSColor.labelColor);
  textView.setDefaultParagraphStyle(paragraph);
  textView.setString(text);
  const fullRange = $.NSMakeRange(0, textView.textStorage.length);
  textView.textStorage.addAttributeValueRange($.NSParagraphStyleAttributeName, paragraph, fullRange);

  // 用 layoutManager 精确计算排版后的文本高度
  textView.layoutManager.ensureLayoutForTextContainer(textView.textContainer);
  const usedRect = textView.layoutManager.usedRectForTextContainer(textView.textContainer);
  const neededHeight = Math.ceil(usedRect.size.height) + topInset + footerHeight + 28;
  const height = Math.max(minHeight, Math.min(maxHeight, neededHeight));

  const x = Math.round(visible.origin.x + (visible.size.width - width) / 2);
  const y = Math.round(visible.origin.y + (visible.size.height - height) * 0.62);

  const style = $.NSWindowStyleMaskTitled |
    $.NSWindowStyleMaskClosable |
    $.NSWindowStyleMaskResizable |
    $.NSWindowStyleMaskFullSizeContentView;

  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer(
    $.NSMakeRect(x, y, width, height),
    style,
    $.NSBackingStoreBuffered,
    false
  );
  panel.setTitleVisibility($.NSWindowTitleHidden);
  panel.setTitlebarAppearsTransparent(true);
  panel.setFloatingPanel(true);
  panel.setLevel($.NSFloatingWindowLevel);
  panel.setMovableByWindowBackground(true);
  panel.setReleasedWhenClosed(false);
  panel.setMinSize($.NSMakeSize(320, 120));

  const contentView = panel.contentView;
  const scrollHeight = height - topInset - footerHeight - 8;
  scrollView.setFrame($.NSMakeRect(padX, footerHeight + 8, scrollWidth, scrollHeight));
  textView.setFrame($.NSMakeRect(0, 0, scrollWidth, Math.max(scrollHeight, Math.ceil(usedRect.size.height) + 12)));
  scrollView.setDocumentView(textView);
  contentView.addSubview(scrollView);

  const hint = $.NSTextField.labelWithString("已复制到剪贴板 · Esc 或点击外部关闭");
  hint.setFrame($.NSMakeRect(padX, 8, scrollWidth, 18));
  hint.setFont($.NSFont.systemFontOfSize(11));
  hint.setTextColor($.NSColor.secondaryLabelColor);
  hint.setAutoresizingMask($.NSViewWidthSizable | $.NSViewMaxYMargin);
  contentView.addSubview(hint);

  let shownAt = 0;

  ObjC.registerSubclass({
    name: "BidiPanelDelegate",
    superclass: "NSObject",
    methods: {
      "windowWillClose:": {
        types: ["void", ["id"]],
        implementation: function () { app.terminate(null); },
      },
      "applicationDidResignActive:": {
        types: ["void", ["id"]],
        implementation: function () {
          if (shownAt && Date.now() - shownAt < 350) return;
          app.terminate(null);
        },
      },
    },
  });
  const delegate = $.BidiPanelDelegate.alloc.init;
  panel.setDelegate(delegate);
  app.setDelegate(delegate);

  $.NSEvent.addLocalMonitorForEventsMatchingMaskHandler($.NSEventMaskKeyDown, function (event) {
    const keyCode = event.keyCode;
    const flags = event.modifierFlags & $.NSEventModifierFlagDeviceIndependentFlagsMask;
    const cmd = (flags & $.NSEventModifierFlagCommand) !== 0;
    const chars = ObjC.unwrap(event.charactersIgnoringModifiers || "").toLowerCase();
    if (keyCode === 53 || (cmd && chars === "w")) {
      app.terminate(null);
      return null;
    }
    if (cmd && chars === "c") {
      textView.copy(null);
      return null;
    }
    if (cmd && chars === "a") {
      textView.selectAll(null);
      return null;
    }
    return event;
  });

  if (String(argv[1] || "") === "--self-test") {
    return "OK:" + width + "x" + height;
  }

  shownAt = Date.now();
  panel.makeKeyAndOrderFront(null);
  app.activateIgnoringOtherApps(true);
  app.run;
}
