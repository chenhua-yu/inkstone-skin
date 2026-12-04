#!/usr/bin/env node
// 把 zcode-canvas 主题转换成端砚皮肤
// 用法:
//   node tools/import-canvas-theme.mjs <主题目录|内置主题id> [输出皮肤名]
//   例: node tools/import-canvas-theme.mjs yorha          导入内置「尼尔·寄叶」主题
//       node tools/import-canvas-theme.mjs D:/path/theme  导入自定义主题目录
//       node tools/import-canvas-theme.mjs sakura 樱花    指定输出名
// 支持字段: colors/accent/wallpaper/glass/palette/radius/vars;
// startup(启动画面)与桌宠端砚没有对应能力, 忽略。
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import { join, resolve, basename, extname } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = resolve(dirname2(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(PROJECT, "skins");
// zcode-canvas 主题库位置: 用环境变量 ZCODE_CANVAS_THEMES 指定 (本工具可选功能)
const CANVAS_THEMES = process.env.ZCODE_CANVAS_THEMES || "";
const log = (m) => console.log(`[导入] ${m}`);
const die = (m) => { console.error(`[导入][错误] ${m}`); process.exit(1); };
function dirname2(p) { const parts = p.split(/[\\/]/); parts.pop(); return parts.join("\\"); }

// ---- 参数 ----
const args = process.argv.slice(2);
if (!args.length) die("用法: node tools/import-canvas-theme.mjs <主题目录|内置主题id> [输出皮肤名]");
let srcDir = args[0];
if (!existsSync(srcDir)) {
  const builtin = CANVAS_THEMES ? join(CANVAS_THEMES, srcDir) : "";
  if (builtin && existsSync(builtin)) srcDir = builtin;
  else die(`找不到主题: ${args[0]}\n` +
    "  请传入 zcode-canvas 主题目录的完整路径, 例如:\n" +
    '    node tools\\import-canvas-theme.mjs "D:\\zcode-canvas\\themes\\yorha" 尼尔\n' +
    "  或先设置环境变量 ZCODE_CANVAS_THEMES 指向 themes 目录后再用主题 id。");
}
const themeFile = join(srcDir, "theme.json");
if (!existsSync(themeFile)) die(`目录里没有 theme.json: ${srcDir}`);
const theme = JSON.parse(readFileSync(themeFile, "utf8"));
const outName = args[1] || theme.name || basename(srcDir);

// ---- ZCode token -> 端砚 CSS 变量 (与 loader/palette.mjs 的映射保持一致) ----
const MAP = {
  "background-win-alt": ["--sidebar", "--window-background"],
  "background-alt": ["--sidebar"],
  sidebar: ["--sidebar", "--window-background"],
  background: ["--background"],
  panel: ["--card"],
  header: ["--card"],
  card: ["--card"],
  input: ["--card"],
  popover: ["--popover"],
  menu: ["--popover"],
  toast: ["--card"],
  secondary: ["--secondary", "--accent"],
  tab: ["--sidebar-accent", "--sidebar-theme-sidebar-accent"],
  "tab-active": ["--accent-active"],
  "menu-hover": ["--accent-active"],
  hover: ["--accent", "--sidebar-theme-sidebar-accent"],
  surface: ["--muted", "--sidebar-theme-muted"],
  "surface-hover": ["--accent-active"],
  selected: ["--selection", "--text-selection"],
  "card-selected": ["--selection"],
  tag: ["--muted"],
  tooltip: ["--card"],
  border: ["--border", "--separator", "--input", "--sidebar-theme-border", "--sidebar-theme-separator"],
  "border-hover": ["--border-strong", "--sidebar-theme-border-strong"],
  foreground: ["--foreground", "--foreground-hover", "--sidebar-foreground", "--sidebar-theme-foreground", "--sidebar-theme-sidebar-foreground", "--sidebar-theme-sidebar-accent-foreground"],
  "foreground-subtle": ["--muted-foreground", "--sidebar-theme-muted-foreground", "--sidebar-theme-sidebar-foreground"],
  "foreground-subtlest": ["--disabled-foreground", "--sidebar-theme-disabled-foreground"],
  "foreground-inverse": ["--toast-foreground"],
  primary: ["--primary", "--sidebar-theme-primary"],
  "primary-foreground": ["--primary-foreground", "--sidebar-theme-primary-foreground"],
  brand: ["--link", "--ring", "--brand-mark", "--sidebar-theme-brand-mark", "--status-unread"],
  ring: ["--ring"],
  accent: ["--accent-active"],
  success: ["--status-success-foreground", "--toast-success"],
  warning: ["--status-warning-foreground", "--toast-warning"],
  destructive: ["--error", "--error-active", "--toast-error"],
};

function luminance(hexLike) {
  const m = hexLike.match(/^#([0-9a-f]{6})$/i);
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const pickInk = (bg) => (luminance(bg) > 0.35 ? "#101010" : "#ffffff");

// ---- 转换 colors -> vars (分模式) ----
function convertColors(colors, mode) {
  const vars = {};
  if (!colors || typeof colors !== "object") return vars;
  const unknown = new Set();
  for (const [token, value] of Object.entries(colors)) {
    const key = token.startsWith("--") ? token.slice(2) : token;
    const targets = MAP[key];
    if (!targets) { unknown.add(key); continue; }
    for (const t of targets) vars[t] = value;
  }
  if (unknown.size) log(`  未映射的 token 已忽略: ${[...unknown].join(", ")}`);
  return vars;
}

// ---- 组装皮肤 ----
const skin = {
  name: outName,
  description: `来自 zcode-canvas 主题「${theme.name || outName}」`,
  author: theme.author || "zcode-canvas",
  base: Array.isArray(theme.modes) && theme.modes.length === 1 ? theme.modes[0] : "both",
  vars: {},
};

const modes = Array.isArray(theme.modes) && theme.modes.length ? theme.modes : ["dark", "light"];
for (const mode of modes) {
  const vars = convertColors(theme.colors?.[mode], mode);
  if (Object.keys(vars).length) skin.vars[mode] = vars;
}
// accent: 补强调色 (colors 显式值优先, 已在 vars 里的不覆盖)
if (theme.accent) {
  for (const mode of modes) {
    const accent = typeof theme.accent === "string" ? theme.accent : theme.accent[mode];
    if (!accent) continue;
    const v = skin.vars[mode] ||= {};
    v["--primary"] ||= accent;
    v["--primary-hover"] ||= accent;
    v["--link"] ||= accent;
    v["--link-hover"] ||= accent;
    v["--link-active"] ||= accent;
    v["--ring"] ||= accent;
    v["--brand-mark"] ||= accent;
    v["--selection-border"] ||= accent;
    v["--primary-foreground"] ||= pickInk(accent);
  }
}
// radius: 倍数 -> --radius-* 缩放
if (typeof theme.radius === "number" && theme.radius !== 1) {
  const base = { xs: 2, sm: 4, md: 6, lg: 8, xl: 12, "2xl": 16, "3xl": 24, "4xl": 32 };
  const r = Math.max(0, theme.radius);
  for (const [k, v] of Object.entries(base)) {
    for (const mode of modes) (skin.vars[mode] ||= {})[`--radius-${k}`] = `${Math.round(v * r)}px`;
  }
}
// 壁纸
if (theme.wallpaper && (theme.wallpaper.image || theme.wallpaper.dark?.image || theme.wallpaper.light?.image)) {
  const wp = { ...theme.wallpaper };
  mkdirSync(join(OUT_DIR, "backgrounds"), { recursive: true });
  const copyBg = (rel) => {
    const src = join(srcDir, rel);
    if (!existsSync(src)) { log(`壁纸文件缺失, 忽略: ${rel}`); return null; }
    copyFileSync(src, join(OUT_DIR, "backgrounds", basename(rel)));
    log(`壁纸已复制: ${basename(rel)}`);
    return `backgrounds/${basename(rel)}`;
  };
  // 顶层 image 优先; 否则用暗色分图 (loader 暂不支持按模式分图)
  let picked = typeof wp.image === "string" ? wp.image : (wp.dark?.image || null);
  if (picked) {
    const copied = copyBg(picked);
    if (copied) wp.image = copied; else delete wp.image;
  } else {
    delete wp.image;
  }
  delete wp.dark;
  delete wp.light;
  skin.wallpaper = wp;
}
// glass / palette 透传 (loader 原生支持)
if (theme.glass) skin.glass = theme.glass;
if (theme.palette) skin.palette = theme.palette;
// 主题自带 vars
if (theme.vars && typeof theme.vars === "object") {
  for (const [k, v] of Object.entries(theme.vars)) {
    if (k === "dark" || k === "light") {
      skin.vars[k] = { ...(skin.vars[k] || {}), ...v };
    } else skin.vars[k] = v;
  }
}

// ---- 写出 ----
const outFile = join(OUT_DIR, `${outName}.json`);
writeFileSync(outFile, JSON.stringify(skin, null, 2) + "\n");
log(`皮肤已生成: ${outFile}`);
log(`部署到端砚: node tools/sync-skins.mjs`);
log(`启用: 把 %APPDATA%\\inkstone-desktop\\skins\\active-skin.json 的 active 设为 "${outName}"`);
