// =====[ inkstone-skin-manager loader v3 ]=====
// 由 inkstone-skin-manager/tools/patch.mjs 注入到 out/main/index.js 末尾
// (与 loader/palette.mjs 拼接为一个文件)。
// 功能对齐 zcode-canvas (MIT):
//   - palette: 种子色 -> 整套端砚变量 (OKLCH + WCAG 对比度保护, 见 palette.mjs)
//   - wallpaper: 壁纸滤镜 (blur/dim/scale/saturate/brightness/contrast/grayscale/fit)
//   - glass: 分区毛玻璃 (frame/main/input 独立透明度, 主区与输入框 backdrop blur)
//   - vars: 普通 CSS 变量覆盖 (最优先)
// 皮肤文件变化约 2 秒内自动生效。
import { app as _ismApp, BrowserWindow as _ismBW } from "electron";
import { existsSync as _ismExists, readdirSync as _ismReaddir, readFileSync as _ismRead,
  writeFileSync as _ismWrite, mkdirSync as _ismMkdir, statSync as _ismStat } from "node:fs";
import { join as _ismJoin, isAbsolute as _ismIsAbs, extname as _ismExt } from "node:path";

(() => {
  try {
    const _ismSkinsDir = _ismJoin(_ismApp.getPath("appData"), "inkstone-desktop", "skins");
    let _ismLastState = "";
    const _ismLog = (msg) => {
      try {
        _ismMkdir(_ismSkinsDir, { recursive: true });
        _ismWrite(_ismJoin(_ismSkinsDir, "loader.log"),
          `[${new Date().toISOString()}] ${msg}\n`, { flag: "a" });
      } catch { /* 日志失败静默 */ }
    };

    // ---- 背景图缓存: path|mtime|size -> dataURI ----
    const _ismImgCache = new Map();
    const _ismMimes = {
      ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
      ".webp": "image/webp", ".gif": "image/gif", ".bmp": "image/bmp", ".svg": "image/svg+xml",
    };
    function _ismLoadImage(p) {
      try {
        const st = _ismStatSafe(p);
        if (!st) return null;
        const key = `${p}|${st.mtimeMs}|${st.size}`;
        if (_ismImgCache.has(key)) return _ismImgCache.get(key);
        const mime = _ismMimes[_ismExt(p).toLowerCase()] || "image/png";
        const uri = `data:${mime};base64,${_ismRead(p).toString("base64")}`;
        if (_ismImgCache.size > 8) _ismImgCache.clear();
        _ismImgCache.set(key, uri);
        return uri;
      } catch (err) {
        _ismLog(`loadImage error: ${err && err.message}`);
        return null;
      }
    }
    function _ismStatSafe(p) {
      try { return _ismStat(p); } catch { return null; }
    }
    const _ismStripImp = (v) => String(v).replace(/\s*!important\s*$/i, "");
    const _ismClamp = (v, a, b) => Math.min(b, Math.max(a, v));

    // ---- 端砚区域选择器 (CSS modules 类名前缀, 不含 hash, 跨版本稳定) ----
    const _ismSEL_MAIN = '[class*="workspace-layout-view-module__main___"]';
    const _ismSEL_COMPOSER = '[class*="chat-composer-frame-module__box___"]';

    // ---- 壁纸字段解析 (新 wallpaper 字段 + 旧 background* 字段兼容) ----
    function _ismResolveWallpaper(skin) {
      const w = (skin.wallpaper && typeof skin.wallpaper === "object") ? skin.wallpaper : {};
      const image = (typeof w.image === "string" && w.image.trim()) ? w.image
        : (typeof skin.background === "string" && skin.background.trim()) ? skin.background : null;
      if (!image) return null;
      return {
        image,
        dim: _ismClamp(typeof w.dim === "number" ? w.dim
          : (typeof skin.backgroundDim === "number" ? skin.backgroundDim : 0.35), 0, 0.9),
        fit: w.fit || "cover",
        position: w.position || "center center",
        blur: Math.max(typeof w.blur === "number" ? w.blur : 0, 0),
        scale: _ismClamp(typeof w.scale === "number" ? w.scale : 1, 0.1, 4),
        saturate: _ismClamp(typeof w.saturate === "number" ? w.saturate : 1, 0, 4),
        brightness: _ismClamp(typeof w.brightness === "number" ? w.brightness : 1, 0, 2),
        contrast: _ismClamp(typeof w.contrast === "number" ? w.contrast : 1, 0, 2),
        grayscale: _ismClamp(typeof w.grayscale === "number" ? w.grayscale : 0, 0, 1),
        overlay: (typeof w.overlay === "string" && w.overlay) || null,
      };
    }

    function _ismFitToCss(fit) {
      switch (fit) {
        case "contain": return { size: "contain", repeat: "no-repeat" };
        case "fill": return { size: "100% 100%", repeat: "no-repeat" };
        case "tile": return { size: "auto", repeat: "repeat" };
        case "center": return { size: "auto", repeat: "no-repeat" };
        default: return { size: "cover", repeat: "no-repeat" };
      }
    }

    // ---- 壁纸独立层: 滤镜只作用于图片, 遮罩与 UI 分开 (参考 zcode-canvas, MIT) ----
    function _ismWallpaperCss(wp) {
      const imgPath = _ismIsAbs(wp.image) ? wp.image : _ismJoin(_ismSkinsDir, wp.image);
      const uri = _ismLoadImage(imgPath);
      if (!uri) { _ismLog(`wallpaper not found: ${imgPath}`); return { css: "", state: "" }; }
      const { size, repeat } = _ismFitToCss(wp.fit);
      const filters = [
        `blur(${wp.blur}px)`, `saturate(${wp.saturate})`, `brightness(${wp.brightness})`,
        `contrast(${wp.contrast})`, `grayscale(${wp.grayscale})`,
      ].join(" ");
      const css = `\n/* wallpaper: ${wp.image} */\n` +
        `html { background: var(--ism-wallpaper-base, #f8f4ea) !important; }\n` +
        `body { position: relative; isolation: isolate; background: transparent !important; }\n` +
        `body::before {\n` +
        `  content: "" !important; position: fixed !important; inset: ${-wp.blur * 2}px !important;\n` +
        `  z-index: -2 !important; pointer-events: none !important;\n` +
        `  background: url("${uri}") ${wp.position} / ${size} ${repeat} !important;\n` +
        `  filter: ${filters} !important; transform: scale(${wp.scale}) !important;\n` +
        `  transform-origin: ${wp.position} !important;\n}\n` +
        `body::after {\n` +
        `  content: "" !important; position: fixed !important; inset: 0 !important;\n` +
        `  z-index: -1 !important; pointer-events: none !important; opacity: ${wp.dim} !important;\n` +
        `  background: ${wp.overlay || "#000000"} !important;\n}\n` +
        `body > #root { background: transparent !important; }\n`;
      const st = _ismStatSafe(imgPath);
      return { css, state: `wp:${wp.image}|${st ? st.mtimeMs : 0}|${JSON.stringify(wp)}` };
    }

    // ---- 汇总变量池: palette(底) + vars(覆盖) ----
    function _ismBuildVarPools(skin) {
      const pools = { dark: {}, light: {} };
      if (skin.palette && typeof skin.palette.seed === "string") {
        try {
          const gen = generateInkstoneVars(skin.palette);
          if (gen) {
            Object.assign(pools.dark, gen.dark);
            Object.assign(pools.light, gen.light);
          } else {
            _ismLog(`palette seed invalid: ${skin.palette.seed}`);
          }
        } catch (err) {
          _ismLog(`palette error: ${err && err.message}`);
        }
      }
      const userVars = (skin.vars && typeof skin.vars === "object") ? skin.vars : {};
      for (const [k, v] of Object.entries(userVars)) {
        if (typeof k === "string" && k.startsWith("--") && typeof v === "string") {
          pools.dark[k] = v;
          pools.light[k] = v;
        }
      }
      // 分模式细化: vars.dark / vars.light 只覆盖对应模式
      for (const mode of ["dark", "light"]) {
        const mv = userVars[mode];
        if (mv && typeof mv === "object") {
          for (const [k, v] of Object.entries(mv)) {
            if (typeof k === "string" && k.startsWith("--") && typeof v === "string") pools[mode][k] = v;
          }
        }
      }
      return pools;
    }

    const _ismVarBlock = (dict) => Object.entries(dict)
      .map(([k, v]) => `  ${k}: ${_ismStripImp(v)} !important;`).join("\n");

    // ---- glass 分区毛玻璃 ----
    // 参考 zcode-canvas 的区域分离与输入区可读性保护。
    // 端砚侧栏与主区并列, 根布局透明, 主区直接使用自身 alpha, 不反推 frame 叠加。
    function _ismGlassCss(skin, pools) {
      const g = (skin.glass && typeof skin.glass === "object") ? skin.glass : null;
      if (!g) {
        // 旧字段兼容: panelOpacity -> 整体透明
        if (typeof skin.panelOpacity === "number" && skin.panelOpacity < 1) {
          return _ismGlassCss({ glass: { opacity: skin.panelOpacity, blur: 0, regions: {} } }, pools);
        }
        return { css: "", state: "" };
      }
      const op = _ismClamp(typeof g.opacity === "number" ? g.opacity : 1, 0, 1);
      const blur = Math.max(typeof g.blur === "number" ? g.blur : 0, 0);
      const regions = (g.regions && typeof g.regions === "object") ? g.regions : {};
      // 全局不透明度作为总开关, 分区值只作为乘数; 旧 frame=1 不再挡住零透明度。
      const regionOpacity = (name) => op * _ismClamp(
        typeof regions[name]?.opacity === "number" ? regions[name].opacity : 1, 0, 1);
      const frameOp = regionOpacity("frame");
      const mainOp = regionOpacity("main");
      const inputOp = regionOpacity("input");
      const frameBlur = Math.max(typeof regions.frame?.blur === "number" ? regions.frame.blur : blur, 0);
      const mainBlur = Math.max(typeof regions.main?.blur === "number" ? regions.main.blur : blur, 0);
      const inputBlur = Math.max(typeof regions.input?.blur === "number" ? regions.input.blur : blur, 0);

      const frameAlpha = frameOp >= 1 ? 1 : frameOp * 0.7;
      const mainAlpha = mainOp;
      const raised = (o) => (o >= 1 ? 1 : 1 - (1 - o) * 0.5);
      const cardAlpha = raised(mainOp);
      const inputAlpha = raised(inputOp);

      const FRAME_VARS = ["--sidebar", "--window-background",
        "--sidebar-theme-background", "--sidebar-theme-sidebar"];
      const MAIN_VARS = ["--background", "--card", "--popover", "--muted", "--secondary",
        "--accent", "--accent-active", "--sidebar-theme-card", "--sidebar-theme-popover",
        "--sidebar-theme-muted", "--sidebar-theme-secondary", "--sidebar-theme-accent"];

      const selectors = skin.base === "light" ? ['[data-theme="light"]']
        : skin.base === "dark" ? ['[data-theme="dark"]']
        : ['[data-theme="dark"]', '[data-theme="light"]'];

      let css = `\n/* glass: frame ${Math.round(frameAlpha * 100)}% main ${Math.round(mainAlpha * 100)}% blur ${mainBlur}px */\n`;
      for (const sel of selectors) {
        const pool = sel === '[data-theme="dark"]' ? pools.dark : pools.light;
        const mix = (value, alpha) =>
          `color-mix(in srgb, ${_ismStripImp(value)} ${Math.round(_ismClamp(alpha, 0, 1) * 1000) / 10}%, transparent)`;
        const lines = [];
        for (const k of FRAME_VARS) if (pool[k]) lines.push(`  ${k}: ${mix(pool[k], frameAlpha)} !important;`);
        for (const k of MAIN_VARS) if (pool[k]) {
          const alpha = k.includes("popover") ? 1 : (k.includes("card") ? cardAlpha : mainAlpha);
          lines.push(`  ${k}: ${mix(pool[k], alpha)} !important;`);
        }
        if (lines.length) css += `${sel} {\n${lines.join("\n")}\n}\n`;
      }
      // 根布局与主区并列分层; 顶栏最后单独保持实色, 输入区保留可读性底色。
      const framePct = Math.round(frameAlpha * 1000) / 10;
      const mainPct = Math.round(mainAlpha * 1000) / 10;
      for (const [sel, pool] of [['[data-theme="dark"]', pools.dark], ['[data-theme="light"]', pools.light]]) {
        // root 布局层放行壁纸 (glass 激活时壁纸从最底层透出)
        css += `${sel} [class*="workspace-layout-view-module__root___"] { background: transparent !important; }\n`;
        // 侧栏容器: 毛玻璃 (frame 区域, 文字清晰)
        if (pool["--sidebar"]) {
          css += `${sel} [class*="workspace-layout-view-module__sidebar___"] {\n` +
            `  background: color-mix(in srgb, ${_ismStripImp(pool["--sidebar"])} ${framePct}%, transparent) !important;\n` +
            `  backdrop-filter: ${frameBlur > 0 ? `blur(${frameBlur}px)` : "none"} !important;\n}\n`;
        }
        // 标题栏 + 主区: 完全相同配方 (顶部与主区颜色一致; 都半透明透壁纸)
        if (pool["--background"]) {
          const mainBg = `color-mix(in srgb, ${_ismStripImp(pool["--background"])} ${mainPct}%, transparent) !important`;
          const mainGlass = mainBlur > 0 ? `  backdrop-filter: blur(${mainBlur}px) !important;\n` : "";
          css += `${sel} [class*="workspace-layout-view-module__titleBar___"],\n` +
            `${sel} .app-title-bar-module__titleBar,\n` +
            `${sel} [class*="workspace-layout-view-module__main___"] {\n` +
            `  background: ${mainBg};\n${mainGlass}}\n`;
        }
      }
      if (mainBlur > 0) css += `${_ismSEL_MAIN} {\n  backdrop-filter: blur(${mainBlur}px) !important;\n}\n`;
      if (inputBlur > 0 || inputAlpha < 1) {
        // 分模式注入: composer 背景跟随当前主题的 --card (修复浅色模式下被涂成深色卡色的问题)
        const pct = Math.round(inputAlpha * 1000) / 10;
        for (const [themeSel, pool] of [['[data-theme="dark"]', pools.dark], ['[data-theme="light"]', pools.light]]) {
          if (!pool["--card"]) continue;
          const bg = `color-mix(in srgb, ${_ismStripImp(pool["--card"])} ${pct}%, transparent) !important`;
          css += `${themeSel} ${_ismSEL_COMPOSER} {\n  background: ${bg};\n` +
            (inputBlur > 0 ? `  backdrop-filter: blur(${inputBlur}px) !important;\n` : "") + `}\n`;
        }
      }
      return { css, state: `g${op}|${blur}|f${frameOp}|m${mainOp}|i${inputOp}` };
    }

    // ---- 生成 CSS ----
    function _ismBuildCss() {
      try {
        if (!_ismExists(_ismSkinsDir)) return { cssList: [], state: "" };
        let active = null;
        try {
          active = JSON.parse(_ismRead(_ismJoin(_ismSkinsDir, "active-skin.json"), "utf8")).active || null;
        } catch { /* 缺失或损坏视为无皮肤 */ }
        if (!active) return { cssList: [], state: "none" };
        const skinFile = _ismJoin(_ismSkinsDir, `${active}.json`);
        if (!_ismExists(skinFile)) { _ismLog(`active skin not found: ${active}`); return { cssList: [], state: `missing:${active}` }; }
        const skin = JSON.parse(_ismRead(skinFile, "utf8"));
        const vars = (skin.vars && typeof skin.vars === "object") ? skin.vars : {};
        const base = skin.base || "both";
        const selectors =
          base === "light" ? ['[data-theme="light"]'] :
          base === "dark" ? ['[data-theme="dark"]'] :
          ['[data-theme="dark"]', '[data-theme="light"]'];

        const pools = _ismBuildVarPools(skin);
        let css = `/* inkstone-skin: ${active} (base: ${base}) */\n`;
        // 1) palette 生成的分模式变量
        if (skin.palette && typeof skin.palette.seed === "string") {
          css += `[data-theme="dark"] {\n${_ismVarBlock(pools.dark)}\n}\n` +
                 `[data-theme="light"] {\n${_ismVarBlock(pools.light)}\n}\n`;
        }
        // 2) 用户 vars: 顶层按 base 规则; vars.dark/vars.light 分模式细化
        const emitVars = (dict, sels) => {
          const lines = Object.entries(dict)
            .filter(([k, v]) => typeof k === "string" && k.startsWith("--") && typeof v === "string")
            .map(([k, v]) => `  ${k}: ${_ismStripImp(v)} !important;`)
            .join("\n");
          if (lines && sels.length) css += `${sels.join(",\n")} {\n${lines}\n}\n`;
        };
        const topVars = {};
        for (const [k, v] of Object.entries(vars)) {
          if (typeof k === "string" && k.startsWith("--") && typeof v === "string") topVars[k] = v;
        }
        emitVars(topVars, selectors);
        if (vars.dark && typeof vars.dark === "object") emitVars(vars.dark, ['[data-theme="dark"]']);
        if (vars.light && typeof vars.light === "object") emitVars(vars.light, ['[data-theme="light"]']);
        // 元素级基色覆盖: 0.2.13+ 的容器背景强制跟随皮肤 vars (双保险, 不依赖变量解析链)
        for (const [sel, pool] of [['[data-theme="dark"]', pools.dark], ['[data-theme="light"]', pools.light]]) {
          if (pool["--sidebar"]) {
            css += `${sel} [class*="workspace-layout-view-module__sidebar___"] { background: ${_ismStripImp(pool["--sidebar"])} !important; }\n`;
          }
          if (pool["--background"]) {
            css += `${sel} [class*="workspace-layout-view-module__main___"],\n` +
              `${sel} [class*="workspace-layout-view-module__titleBar___"],\n` +
              `${sel} .app-title-bar-module__titleBar { background: ${_ismStripImp(pool["--background"])} !important; }\n`;
          }
        }

        let state = `${active}`;
        // 3) 壁纸
        const wp = _ismResolveWallpaper(skin);
        if (wp) {
          const w = _ismWallpaperCss(wp);
          css += w.css;
          state += `|${w.state}`;
        }
        // 4) 玻璃
        const gl = _ismGlassCss(skin, pools);
        css += gl.css;
        state += `|${gl.state}`;

        // 5) 覆盖实际工作区顶栏及独立窗口顶栏, 不再使用 glass 的混色背景。
        for (const [sel, pool] of [['[data-theme="dark"]', pools.dark], ['[data-theme="light"]', pools.light]]) {
          const bg = pool["--background"];
          if (!bg) continue;
          css += `${sel} [data-app-title-bar="true"],\n` +
            `${sel} [class*="workspace-layout-view-module__titleBar___"],\n` +
            `${sel} [class*="app-title-bar-module__titleBar___"] {\n` +
            `  background: ${_ismStripImp(bg)} !important;\n}\n`;
        }

        // 6) 附加 CSS: 将文件变化纳入状态, 编辑样式也能触发热更新。
        const extraFile = _ismJoin(_ismSkinsDir, `${active}.css`);
        const extraStat = _ismStatSafe(extraFile);
        if (extraStat) {
          css += `\n/* extra css: ${active} */\n${_ismRead(extraFile, "utf8")}\n`;
          state += `|css:${extraStat.mtimeMs}|${extraStat.size}`;
        }
        // 窗口底色跟随皮肤, 与网页顶栏和原生窗口按钮区域保持一致。
        const bgColor = pools.light["--background"] || pools.dark["--background"] || null;
        // 顶栏覆盖层(symbolColor 用于窗口按钮)前景色
        const symbolColor = pools.light["--foreground"] || pools.dark["--foreground"] || null;
        return { cssList: [css], state, bgColor, symbolColor };
      } catch (err) {
        _ismLog(`buildCss error: ${err && err.message}`);
        return { cssList: [], state: "error" };
      }
    }

    // ---- 主窗口内注入「外观中心」按钮 (模仿 zcode-canvas 的页面内悬浮球) ----
    // 点击按钮 -> 改 document.title -> 主进程 page-title-updated 捕获 -> 开关面板
    // 可拖动: 按住移动位置, 松手记住 (localStorage); 位移超过 3px 视为拖动, 不触发打开
    const _ismBtnJs = `
      (function() {
        try {
          if (!window.__ismOrigTitle) window.__ismOrigTitle = document.title;
          if (!document.body) return;
          var old = document.getElementById("__ism_ball");
          if (old && old.__ismDragReady) return;
          if (old) old.remove();
          var KEY = "__ism_ball_pos";
          var SIZE = 44;
          var b = document.createElement("div");
          b.id = "__ism_ball";
          b.title = "外观中心 (点击打开, 按住可拖动)";
          b.textContent = "砚";
          b.style.cssText = "position:fixed;z-index:2147483000;width:" + SIZE + "px;height:" + SIZE + "px;" +
            "border-radius:50%;background:radial-gradient(circle at 32% 28%, #fffef6, #faf3dd 55%, #e8d9ae);" +
            "box-shadow:0 3px 10px rgba(0,0,0,.22);display:flex;align-items:center;justify-content:center;" +
            "font:600 18px/1 Georgia,serif;color:#8a744a;cursor:grab;user-select:none;touch-action:none;" +
            "transition:transform .15s;";

          function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
          function applyPos(x, y) {
            b.style.left = clamp(x, 0, Math.max(0, window.innerWidth - SIZE)) + "px";
            b.style.top  = clamp(y, 0, Math.max(0, window.innerHeight - SIZE)) + "px";
          }
          function savePos() {
            try {
              localStorage.setItem(KEY, JSON.stringify({
                x: parseInt(b.style.left, 10) || 0,
                y: parseInt(b.style.top, 10) || 0
              }));
            } catch (e) {}
          }

          var saved = null;
          try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
          if (saved && typeof saved.x === "number" && typeof saved.y === "number") applyPos(saved.x, saved.y);
          else applyPos(window.innerWidth - SIZE - 16, 64);

          var dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
          b.addEventListener("mousedown", function(e) {
            if (e.button !== 0) return;
            dragging = true; moved = false;
            sx = e.clientX; sy = e.clientY;
            ox = parseInt(b.style.left, 10) || 0;
            oy = parseInt(b.style.top, 10) || 0;
            b.style.cursor = "grabbing";
            e.preventDefault(); e.stopPropagation();
          });
          document.addEventListener("mousemove", function(e) {
            if (!dragging) return;
            var dx = e.clientX - sx, dy = e.clientY - sy;
            if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
            moved = true;
            applyPos(ox + dx, oy + dy);
            e.preventDefault();
          }, true);
          document.addEventListener("mouseup", function() {
            if (!dragging) return;
            dragging = false;
            b.style.cursor = "grab";
            if (moved) savePos();
          }, true);
          window.addEventListener("resize", function() {
            applyPos(parseInt(b.style.left, 10) || 0, parseInt(b.style.top, 10) || 0);
          });

          b.onmouseover = function() { if (!dragging) b.style.transform = "scale(1.1)"; };
          b.onmouseout  = function() { b.style.transform = ""; };
          b.onclick = function() {
            if (moved) { moved = false; return; }
            window.__ismFlip = !window.__ismFlip;
            document.title = window.__ismFlip ? "__ISM_TOGGLE_A" : "__ISM_TOGGLE_B";
          };
          b.__ismDragReady = true;
          document.body.appendChild(b);
          window.__ismBtn = b;
        } catch (e) {}
      })();`;

    function _ismEnsureButton(wc) {
      try {
        if (wc.isDestroyed()) return;
        const host = typeof _ismBW.fromWebContents === "function" ? _ismBW.fromWebContents(wc) : null;
        if (host && host.__ismOwnWindow) return; // 自有窗口不需要
        wc.executeJavaScript(_ismBtnJs, true).catch(() => {});
      } catch { /* 忽略 */ }
    }

    // ---- 对单个 webContents 应用（force=true 时先移除旧 CSS 再插入）----
    // 外观中心面板/悬浮球窗口 (__ismOwnWindow) 不注入, 保持自身样式
    function _ismApplyTo(wc, cssList, force) {
      try {
        if (wc.isDestroyed()) return;
        const host = typeof _ismBW.fromWebContents === "function" ? _ismBW.fromWebContents(wc) : null;
        if (host && host.__ismOwnWindow) return;
        _ismEnsureButton(wc);
      } catch { /* 继续尝试 */ }
      if (!force && wc.__ismApplied) return;
      const oldKeys = Array.isArray(wc.__ismKeys) ? wc.__ismKeys : [];
      Promise.all(oldKeys.map((k) =>
        (typeof wc.removeInsertedCSS === "function" ? wc.removeInsertedCSS(k).catch(() => {}) : Promise.resolve())
      )).then(() => {
        try {
          if (wc.isDestroyed()) return;
          wc.__ismKeys = [];
          for (const css of cssList) {
            wc.insertCSS(css, { cssOrigin: "author" })
              .then((key) => { try { wc.__ismKeys.push(key); } catch {} })
              .catch(() => {});
          }
          wc.__ismApplied = true;
        } catch { /* 窗口销毁竞态，忽略 */ }
      });
    }

    // ---- 窗口底色和原生标题栏: 按窗口缓存, 避免主窗口创建前的空列表吞掉更新 ----
    const _ismWindowChrome = new WeakMap();
    function _ismApplyWindowChrome(w, bgColor, symbolColor, force = false) {
      if (!bgColor || w.isDestroyed() || w.__ismOwnWindow) return;
      const background = _ismStripImp(bgColor);
      const foreground = _ismStripImp(symbolColor || "#363021");
      const key = `${background}|${foreground}`;
      const previous = _ismWindowChrome.get(w);
      try {
        // 端砚自身的主题服务也会改底色, 因此检测当前值后再同步。
        const actual = w.getBackgroundColor().toLowerCase();
        if (force || !previous || previous.key !== key || actual !== background.toLowerCase()) {
          w.setBackgroundColor(background);
        }
        if (process.platform === "win32" && (force || !previous || previous.key !== key)) {
          w.setTitleBarOverlay({ color: background, symbolColor: foreground });
          _ismLog(`window chrome applied: id=${w.id} background=${background} symbols=${foreground}`);
        }
        _ismWindowChrome.set(w, { key });
      } catch (err) {
        if (!previous || previous.error !== key) {
          _ismLog(`window chrome error: id=${w.id} ${err && err.message}`);
          _ismWindowChrome.set(w, { error: key });
        }
      }
    }

    // ---- 全量应用 ----
    function _ismApplyAll() {
      const { cssList, state, bgColor, symbolColor } = _ismBuildCss();
      const wins = _ismBW.getAllWindows();
      for (const w of wins) _ismApplyWindowChrome(w, bgColor, symbolColor);
      if (state === _ismLastState) {
        for (const w of wins) _ismApplyTo(w.webContents, cssList, false);
        return;
      }
      _ismLastState = state;
      _ismLog(`state changed -> cssBytes=${cssList.map((c) => c.length).join(",") || 0} | state=${state}`);
      for (const w of wins) _ismApplyTo(w.webContents, cssList, true);
    }

    // 窗口在 ready 回调之后创建时也必须同步, 页面加载后覆盖原生主题初始化的写入。
    _ismApp.on("browser-window-created", (_event, w) => {
      const sync = () => {
        const { bgColor, symbolColor } = _ismBuildCss();
        _ismApplyWindowChrome(w, bgColor, symbolColor, true);
      };
      setImmediate(sync);
      w.webContents.on("did-finish-load", () => {
        sync();
        if (w.__ismOwnWindow) return;
        setTimeout(() => {
          if (w.isDestroyed()) return;
          sync();
          w.webContents.executeJavaScript(`JSON.stringify({
            theme: document.documentElement.dataset.theme,
            titlebars: Array.from(document.querySelectorAll('[class*="app-title-bar-module__titleBar"]')).map(el => {
              const s = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              return {className: el.className, background: s.backgroundColor, opacity: s.opacity,
                filter: s.filter, height: r.height, width: r.width};
            }),
            top: document.elementFromPoint(200, 10)?.outerHTML.slice(0, 350)
          })`, true).then(result => _ismLog(`titlebar diagnostic: ${result}`))
            .catch(err => _ismLog(`titlebar diagnostic error: ${err.message}`));
        }, 2500);
      });
    });

    // ---- webContents 事件: 必须在模块顶层注册 (whenReady 里注册会错过主窗口的创建事件) ----
    _ismApp.on("web-contents-created", (_e, wc) => {
      wc.on("did-finish-load", () => _ismApplyTo(wc, _ismBuildCss().cssList, true));
      // 页面内悬浮按钮: 点击后通过标题信号触发面板开关
      wc.on("page-title-updated", (event, title) => {
        if (title === "__ISM_TOGGLE_A" || title === "__ISM_TOGGLE_B") {
          event.preventDefault();
          try { globalThis.__ismTogglePanel?.(); } catch { /* 忽略 */ }
          // 信号已消费: 延时恢复原标题 (下次点击仍是新值, 窗口标题也不残留信号文本)
          setTimeout(() => {
            try {
              if (!wc.isDestroyed()) {
                wc.executeJavaScript('document.title = window.__ismOrigTitle || "书生·端砚"', true).catch(() => {});
              }
            } catch { /* 忽略 */ }
          }, 150);
        }
      });
    });

    _ismApp.whenReady().then(() => {
      try {
        _ismMkdir(_ismSkinsDir, { recursive: true });
        _ismApplyAll();
        for (const wc of _ismBW.getAllWindows().map((w) => w.webContents)) {
          wc.on("did-finish-load", () => _ismApplyTo(wc, _ismBuildCss().cssList, true));
        }
        _ismApplyAll();
        setInterval(_ismApplyAll, 2000);
        // 暴露给 appearance.mjs (外观中心面板) 的钩子
        globalThis.__ismApplyAll = _ismApplyAll;
        globalThis.__ismSkinsDir = _ismSkinsDir;
        _ismLog(`skin loader v3 active; skins dir: ${_ismSkinsDir}`);
      } catch (err) {
        _ismLog(`init error: ${err && err.message}`);
      }
    });
  } catch { /* 任何异常不得影响端砚启动 */ }
})();
// =====[/inkstone-skin-manager loader]=====
