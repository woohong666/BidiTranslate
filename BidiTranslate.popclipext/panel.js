// panel.js — macOS 原生轻量分段阅读窗（JXA + AppKit，由 Config.js 后台拉起）
ObjC.import("Cocoa");
ObjC.import("Foundation");
ObjC.import("stdlib");

function readAndRemove(path) {
  const fm = $.NSFileManager.defaultManager;
  const err = Ref();
  const content = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, err);
  try { fm.removeItemAtPathError(path, null); } catch (_) {}
  return content ? ObjC.unwrap(content) : "";
}

function replacePreviousInstance(pidPath) {
  const fm = $.NSFileManager.defaultManager;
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

  // 段落样式：正常字号 + 舒适行距和段间距，适合分段长文阅读
  const paragraph = $.NSMutableParagraphStyle.alloc.init;
  paragraph.setLineSpacing(5);
  paragraph.setParagraphSpacing(10);
  paragraph.setLineBreakMode($.NSLineBreakByWordWrapping);

  const font = $.NSFont.systemFontOfSize(15);
  const attrs = $.NSDictionary.dictionaryWithObjectsForKeys(
    [font, $.NSColor.labelColor, paragraph],
    [$.NSFontAttributeName, $.NSForegroundColorAttributeName, $.NSParagraphStyleAttributeName]
  );
  const attrStr = $.NSAttributedString.alloc.initWithStringAttributes(text, attrs);

  // 预计算文本渲染高度，自适应窗口大小
  const textContainerWidth = width - padX * 2 - 20;
  const measureBounds = attrStr.boundingRectWithSizeOptionsContext(
    $.NSMakeSize(textContainerWidth, 100000),
    $.NSStringDrawingUsesLineFragmentOrigin | $.NSStringDrawingUsesFontLeading,
    null
  );
  const neededHeight = Math.ceil(measureBounds.size.height) + topInset + footerHeight + 28;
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

  // 滚动文本区域
  const scrollFrame = $.NSMakeRect(padX, footerHeight + 8, width - padX * 2, height - topInset - footerHeight - 8);
  const scrollView = $.NSScrollView.alloc.initWithFrame(scrollFrame);
  scrollView.setHasVerticalScroller(true);
  scrollView.setHasHorizontalScroller(false);
  scrollView.setAutohidesScrollers(true);
  scrollView.setDrawsBackground(false);
  scrollView.setAutoresizingMask($.NSViewWidthSizable | $.NSViewHeightSizable);

  const textView = $.NSTextView.alloc.initWithFrame($.NSMakeRect(0, 0, scrollFrame.size.width, scrollFrame.size.height));
  textView.setEditable(false);
  textView.setSelectable(true);
  textView.setDrawsBackground(false);
  textView.setVerticallyResizable(true);
  textView.setHorizontallyResizable(false);
  textView.setTextContainerInset($.NSMakeSize(2, 4));
  textView.setAutoresizingMask($.NSViewWidthSizable);
  textView.textContainer.setWidthTracksTextView(true);
  textView.textStorage.setAttributedString(attrStr);

  scrollView.setDocumentView(textView);
  contentView.addSubview(scrollView);

  // 底部轻量提示栏
  const hint = $.NSTextField.labelWithString("已复制到剪贴板 · Esc 或点击外部关闭");
  hint.setFrame($.NSMakeRect(padX, 8, width - padX * 2, 18));
  hint.setFont($.NSFont.systemFontOfSize(11));
  hint.setTextColor($.NSColor.secondaryLabelColor);
  hint.setAutoresizingMask($.NSViewWidthSizable | $.NSViewMaxYMargin);
  contentView.addSubview(hint);

  // 退出回调：关闭窗口 / 失焦 / 按 Esc 或 Cmd+W
  ObjC.registerSubclass({
    name: "BidiPanelDelegate",
    superclass: "NSObject",
    protocols: ["NSWindowDelegate", "NSApplicationDelegate"],
    methods: {
      "windowWillClose:": {
        types: ["void", ["id"]],
        implementation: function () { app.terminate(null); },
      },
      "applicationDidResignActive:": {
        types: ["void", ["id"]],
        implementation: function () { app.terminate(null); },
      },
    },
  });
  const delegate = $.BidiPanelDelegate.alloc.init;
  panel.setDelegate(delegate);
  app.setDelegate(delegate);

  // 快捷键监听：Esc / Cmd+W 关闭，Cmd+C 复制选中内容，Cmd+A 全选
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

  panel.makeKeyAndOrderFront(null);
  app.activateIgnoringOtherApps(true);
  app.run;
}
