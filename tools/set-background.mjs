#!/usr/bin/env node
// 换背景工具: 把任意图片设为端砚当前皮肤的背景
// 用法:
//   node set-background.mjs <图片路径>              用默认参数(dim/po 沿用皮肤现值)
//   node set-background.mjs <图片路径> --dim 0.35   调整压暗程度(0~0.9)
//   node set-background.mjs <图片路径> --po 0.3     调整面板透明度(0.05~1, 越小背景越明显)
// 同时更新运行时皮肤目录(%APPDATA%)与项目源 skins/, 两边保持一致。
import { copyFileSync, existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_SKINS = join(fileURLToPath(new URL("../skins", import.meta.url)));
const RT_SKINS = join(process.env.APPDATA || "", "inkstone-desktop", "skins");
const MIMES = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".gif": "image/gif", ".bmp": "image/bmp", ".svg": "image/svg+xml",
};
const log = (m) => console.log(`[换背景] ${m}`);
const die = (m) => { console.error(`[换背景][错误] ${m}`); process.exit(1); };
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---- 解析参数 ----
const args = process.argv.slice(2);
let img = null, dim = null, po = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--dim") dim = parseFloat(args[++i]);
  else if (args[i] === "--po") po = parseFloat(args[++i]);
  else if (args[i] === "--help" || args[i] === "-h") { console.log("见文件头注释"); process.exit(0); }
  else if (!img) img = args[i];
}
if (!img) die("缺少图片路径。把图片拖到 换背景.cmd 上, 或: node tools/set-background.mjs <图片路径> [--dim 0.35] [--po 0.3]");
if (!existsSync(img)) die(`图片不存在: ${img}`);
const ext = extname(img).toLowerCase();
if (!MIMES[ext]) die(`不支持的图片格式 ${ext} (支持: ${Object.keys(MIMES).join(" ")})`);
if (statSync(img).size > 15 * 1024 * 1024) die("图片超过 15MB, 太大会明显拖慢注入, 请压缩后再试");

// ---- 确定当前激活皮肤 ----
if (!existsSync(join(RT_SKINS, "active-skin.json"))) die("运行时皮肤目录未初始化, 请先运行过一次 tools/patch.mjs");
let active = null;
try { active = JSON.parse(readFileSync(join(RT_SKINS, "active-skin.json"), "utf8")).active || null; } catch { /* 损坏视为空 */ }
if (!active) {
  active = "玄墨·山水";
  writeFileSync(join(RT_SKINS, "active-skin.json"), JSON.stringify({ active }, null, 2) + "\n");
  log(`当前未启用皮肤, 已自动启用「${active}」`);
}
const rtSkinFile = join(RT_SKINS, `${active}.json`);
const projSkinFile = join(PROJECT_SKINS, `${active}.json`);
if (!existsSync(rtSkinFile) && !existsSync(projSkinFile)) {
  die(`激活皮肤「${active}」在运行时与项目目录都不存在, 请检查 active-skin.json`);
}
// 若运行时缺皮肤文件而项目里有, 先补过去
if (!existsSync(rtSkinFile) && existsSync(projSkinFile)) {
  copyFileSync(projSkinFile, rtSkinFile);
  log(`皮肤「${active}」已从项目同步到运行时目录`);
}

// ---- 复制图片到两边的 backgrounds/ ----
const imgName = basename(img);
for (const dir of [RT_SKINS, PROJECT_SKINS]) {
  mkdirSync(join(dir, "backgrounds"), { recursive: true });
  copyFileSync(img, join(dir, "backgrounds", imgName));
}

// ---- 更新两边皮肤 JSON 的 background 字段 ----
const updates = [];
for (const f of [rtSkinFile, projSkinFile]) {
  if (!existsSync(f)) continue;
  const skin = JSON.parse(readFileSync(f, "utf8"));
  skin.background = `backgrounds/${imgName}`;
  if (dim !== null && !Number.isNaN(dim)) skin.backgroundDim = clamp(dim, 0, 0.9);
  if (typeof skin.backgroundDim !== "number") skin.backgroundDim = 0.35;
  if (po !== null && !Number.isNaN(po)) skin.panelOpacity = clamp(po, 0.05, 1);
  if (typeof skin.panelOpacity !== "number") skin.panelOpacity = 0.3;
  writeFileSync(f, JSON.stringify(skin, null, 2) + "\n");
  updates.push(f);
}

log(`背景已换为: ${imgName} (皮肤「${active}」)`);
log(`参数: dim=${dim !== null ? dim : "(沿用)"} po=${po !== null ? po : "(沿用)"}`);
log(`约 2 秒自动生效, 无需重启端砚。`);
log(`微调透明度: 重新运行并加 --po 0.2 (更明显) 或 --po 0.5 (更含蓄); 压暗用 --dim。`);
