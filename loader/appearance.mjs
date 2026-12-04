// =====[ inkstone-skin-manager appearance (外观中心悬浮面板) ]=====
// 快捷键 Ctrl+Alt+U 开/关。面板可切换皮肤、换壁纸、调智能配色与玻璃滑杆,
// 改动即写回当前皮肤 JSON 并立即生效 (通过 globalThis.__ismApplyAll)。
import { app as _apApp, BrowserWindow as _apBW, ipcMain as _apIpc, globalShortcut as _apShortcut,
  dialog as _apDialog, screen as _apScreen } from "electron";
import { existsSync as _apExists, readdirSync as _apReaddir, readFileSync as _apRead,
  writeFileSync as _apWrite, mkdirSync as _apMkdir, copyFileSync as _apCopy } from "node:fs";
import { join as _apJoin, extname as _apExt, basename as _apBase } from "node:path";

(() => {
  try {
    let _apWin = null;
    const _apLog = (msg) => {
      try {
        const dir = globalThis.__ismSkinsDir || _apJoin(_apApp.getPath("appData"), "inkstone-desktop", "skins");
        _apMkdir(dir, { recursive: true });
        _apWrite(_apJoin(dir, "loader.log"), `[${new Date().toISOString()}] [appearance] ${msg}\n`, { flag: "a" });
      } catch { /* 静默 */ }
    };

    const _apSkinsDir = () => globalThis.__ismSkinsDir
      || _apJoin(_apApp.getPath("appData"), "inkstone-desktop", "skins");
    const _apIgnore = new Set(["active-skin.json", "vars-reference.json", "loader.log"]);

    function _apListSkins() {
      const dir = _apSkinsDir();
      if (!_apExists(dir)) return [];
      return _apReaddir(dir)
        .filter((f) => f.endsWith(".json") && !_apIgnore.has(f))
        .map((f) => f.slice(0, -5));
    }
    function _apReadActive() {
      try {
        return JSON.parse(_apRead(_apJoin(_apSkinsDir(), "active-skin.json"), "utf8")).active || null;
      } catch { return null; }
    }
    function _apWriteActive(name) {
      _apWrite(_apJoin(_apSkinsDir(), "active-skin.json"), JSON.stringify({ active: name }, null, 2) + "\n");
    }
    function _apSkinPath(name, dir) { return _apJoin(dir || _apSkinsDir(), `${name}.json`); }
    function _apReadSkin(name) {
      return JSON.parse(_apRead(_apSkinPath(name), "utf8"));
    }
    function _apWriteSkin(name, skin) {
      // 运行时目录是生效来源; 项目侧由 sync-skins.mjs 决定是否带回
      _apWrite(_apSkinPath(name), JSON.stringify(skin, null, 2) + "\n");
    }
    const _apApply = () => { try { globalThis.__ismApplyAll?.(); } catch { /* 忽略 */ } };

    function _apToggle() {
      // 任何异常都必须留在这里: 主进程未捕获异常会让整个端砚退出
      try {
        if (_apWin && !_apWin.isDestroyed()) {
          if (_apWin.isVisible()) _apWin.hide();
          else { _apWin.show(); _apWin.focus(); }
          return;
        }
        _apWin = new _apBW({
          width: 380, height: 720, frame: false, resizable: true,
          alwaysOnTop: true, skipTaskbar: true,
          backgroundColor: "#17171b",
          webPreferences: { nodeIntegration: true, contextIsolation: false },
          title: "端砚外观中心",
        });
        _apWin.__ismOwnWindow = true; // 告知 skin-loader: 不给面板注入皮肤 CSS
        _apWin.setAlwaysOnTop(true, "screen-saver");
        // 优先运行时目录 (patch 部署, 改 UI 无需重打补丁); 回退到 asar 内
        const rtHtml = _apJoin(_apSkinsDir(), "appearance.html");
        const htmlPath = _apExists(rtHtml) ? rtHtml : _apJoin(_apApp.getAppPath(), "loader", "appearance.html");
        _apWin.loadFile(htmlPath).catch((err) => _apLog(`loadFile failed: ${err && err.message}`));
        _apWin.on("closed", () => { _apWin = null; });
      } catch (err) {
        _apLog(`toggle error: ${(err && err.stack) || err}`);
      }
    }

    _apApp.whenReady().then(() => {
      try {
        // ---- 皮肤数据 IPC ----
        _apIpc.handle("ism:get-state", () => {
          const active = _apReadActive();
          let skin = null;
          try { if (active) skin = _apReadSkin(active); } catch { /* 皮肤损坏 */ }
          return {
            active,
            skins: _apListSkins(),
            skin: skin || {},
            skinsDir: _apSkinsDir(),
          };
        });
        _apIpc.handle("ism:set-active", (_e, name) => {
          if (typeof name !== "string" || !_apExists(_apSkinPath(name))) return { ok: false, error: "皮肤不存在" };
          _apWriteActive(name);
          _apApply();
          return { ok: true };
        });
        _apIpc.handle("ism:update-skin", (_e, patch) => {
          const active = _apReadActive();
          if (!active) return { ok: false, error: "当前未启用任何皮肤" };
          const skin = _apReadSkin(active);
          for (const [k, v] of Object.entries(patch || {})) {
            if (v === null) delete skin[k];
            else skin[k] = v;
          }
          _apWriteSkin(active, skin);
          _apApply();
          return { ok: true, skin };
        });
        _apIpc.handle("ism:add-wallpaper", (_e, srcPath) => {
          if (typeof srcPath !== "string" || !_apExists(srcPath)) return { ok: false, error: "文件不存在" };
          const ok = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"];
          if (!ok.includes(_apExt(srcPath).toLowerCase())) return { ok: false, error: "不支持的图片格式" };
          const dir = _apSkinsDir();
          _apMkdir(_apJoin(dir, "backgrounds"), { recursive: true });
          const name = _apBase(srcPath);
          _apCopy(srcPath, _apJoin(dir, "backgrounds", name));
          const active = _apReadActive();
          if (!active) return { ok: false, error: "当前未启用任何皮肤" };
          const skin = _apReadSkin(active);
          skin.wallpaper = { ...(skin.wallpaper || {}), image: `backgrounds/${name}` };
          // 选了壁纸但皮肤没有玻璃时, 自动启用轻量玻璃让壁纸在主窗口透出
          if (!skin.glass || typeof skin.glass.opacity !== "number") {
            skin.glass = { ...(skin.glass || {}), opacity: 0.82, blur: 0 };
          }
          _apWriteSkin(active, skin);
          _apApply();
          return { ok: true, image: skin.wallpaper.image };
        });

        _apIpc.handle("ism:pick-wallpaper", async () => {
          // Electron 43 已移除 File.path, 文件选择必须在主进程用 dialog 完成
          const r = await _apDialog.showOpenDialog(_apWin, {
            title: "选择壁纸图片",
            properties: ["openFile"],
            filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"] }],
          });
          if (r.canceled || !r.filePaths.length) return { ok: false, error: "canceled" };
          const srcPath = r.filePaths[0];
          const okExt = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"];
          if (!okExt.includes(_apExt(srcPath).toLowerCase())) return { ok: false, error: "不支持的图片格式" };
          const dir = _apSkinsDir();
          _apMkdir(_apJoin(dir, "backgrounds"), { recursive: true });
          const name = _apBase(srcPath);
          _apCopy(srcPath, _apJoin(dir, "backgrounds", name));
          const active = _apReadActive();
          if (!active) return { ok: false, error: "当前未启用任何皮肤" };
          const skin = _apReadSkin(active);
          skin.wallpaper = { ...(skin.wallpaper || {}), image: `backgrounds/${name}` };
          // 选了壁纸但皮肤没有玻璃时, 自动启用轻量玻璃让壁纸在主窗口透出
          if (!skin.glass || typeof skin.glass.opacity !== "number") {
            skin.glass = { ...(skin.glass || {}), opacity: 0.82, blur: 0 };
          }
          _apWriteSkin(active, skin);
          _apApply();
          return { ok: true, image: skin.wallpaper.image };
        });

        // ---- 悬浮球: 常驻在主窗口右上角, 点击开关外观中心 ----
        let _apBall = null;
        const _apBallCfg = () => _apJoin(_apSkinsDir(), "ball.json");
        const _apBallEnabled = () => {
          // 默认关闭: 页面内注入的「砚」按钮是主入口; 此开关用于可选的独立悬浮窗
          try { return JSON.parse(_apRead(_apBallCfg(), "utf8")).enabled === true; }
          catch { return false; }
        };
        const _apFindMain = () => {
          let best = null;
          for (const w of _apBW.getAllWindows()) {
            if (w === _apWin || w === _apBall) continue;
            if (!w.isVisible()) continue;
            const b = w.getBounds();
            if (b.width < 300 || b.height < 200) continue;
            if (!best || b.width * b.height > best.getBounds().width * best.getBounds().height) best = w;
          }
          return best;
        };
        const _apPlaceBall = () => {
          if (!_apBall || _apBall.isDestroyed()) return;
          const main = _apFindMain();
          let x, y;
          if (main) {
            const b = main.getBounds();
            x = b.x + b.width - 84;
            y = b.y + 64;
          } else {
            // 主窗口不可见(最小化/登录中/关闭到托盘): 停靠屏幕右上角, 保持随时可用
            const d = _apScreen.getPrimaryDisplay().workArea;
            x = d.x + d.width - 76;
            y = d.y + 14;
          }
          try {
            _apBall.setPosition(x, y, true);
            if (!_apBall.isVisible()) _apBall.showInactive();
          } catch { /* 忽略 */ }
        };
        const _apCreateBall = () => {
          if (_apBall && !_apBall.isDestroyed()) return;
          _apBall = new _apBW({
            width: 56, height: 56, frame: false, resizable: false,
            alwaysOnTop: true, skipTaskbar: true, hasShadow: false,
            transparent: true,
            webPreferences: { nodeIntegration: true, contextIsolation: false },
          });
          _apBall.__ismOwnWindow = true; // 不给悬浮球注入皮肤 CSS
          _apBall.setAlwaysOnTop(true, "screen-saver");
          const rtHtml = _apJoin(_apSkinsDir(), "ball.html");
          const ballPath = _apExists(rtHtml) ? rtHtml : _apJoin(_apApp.getAppPath(), "loader", "ball.html");
          _apBall.loadFile(ballPath).catch((err) => _apLog(`ball loadFile failed: ${err && err.message}`));
          _apPlaceBall();
        };

        _apIpc.handle("ism:toggle-panel", () => { _apToggle(); return { ok: true }; });
        _apIpc.handle("ism:hide-ball", () => {
          _apWrite(_apBallCfg(), JSON.stringify({ enabled: false }, null, 2) + "\n");
          try { _apBall?.close(); } catch { /* 忽略 */ }
          return { ok: true };
        });
        _apIpc.handle("ism:show-ball", () => {
          _apWrite(_apBallCfg(), JSON.stringify({ enabled: true }, null, 2) + "\n");
          _apCreateBall();
          return { ok: true };
        });
        _apIpc.handle("ism:get-ball", () => ({ enabled: _apBallEnabled() }));

        if (_apBallEnabled()) _apCreateBall();
        setInterval(_apPlaceBall, 1000); // 跟随主窗口位置 (轻量轮询)
        _apShortcut.register("Ctrl+Alt+U", _apToggle);
        // 暴露面板开关给 skin-loader 的页面内按钮 (按钮点击 -> title 信号 -> 这里)
        globalThis.__ismTogglePanel = _apToggle;
        _apLog("appearance panel ready; hotkey Ctrl+Alt+U; floating ball " + (_apBallEnabled() ? "on" : "off"));
      } catch (err) {
        _apLog(`init error: ${err && err.message}`);
      }
    });
    _apApp.on("will-quit", () => {
      try { _apShortcut.unregister("Ctrl+Alt+U"); } catch { /* 忽略 */ }
    });
  } catch { /* 任何异常不得影响端砚启动 */ }
})();
// =====[/inkstone-skin-manager appearance]=====
