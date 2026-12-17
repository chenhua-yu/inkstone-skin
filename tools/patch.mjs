#!/usr/bin/env node
// 端砚皮肤管理器 - 补丁工具
// 用法:
//   node patch.mjs                 打补丁(幂等, 更新端砚后可重跑)
//   node patch.mjs --app-dir <路径>  指定端砚安装目录(默认 D:\软件\端砚\inkstone)
//   node patch.mjs --no-skins      不部署示例皮肤
// 步骤: 备份原 asar -> 解包 -> 注入 loader -> 重打包(保留 *.node unpacked) -> 替换
import { spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, writeSync,
  readdirSync, statSync, copyFileSync, renameSync, unlinkSync, openSync, readSync, closeSync,
} from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { locateAppDir, saveAppDir, activeAppDir } from "./app-locator.mjs";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = resolve(TOOL_DIR, "..");
const MARKER_BEGIN = "// =====[ inkstone-skin-manager injection BEGIN ]=====";
const MARKER_END = "// =====[ inkstone-skin-manager injection END ]=====";
// 兼容清理: 旧版注入(v2/v3 早期)没有外层标记, 按内部段标记逐段剥离
const LEGACY_MARKER_RE = /\/\/ =====\[ inkstone-skin-manager[\s\S]*?\/\/ =====\[\/inkstone-skin-manager[^\n]*\n?/g;
const UNPACK_GLOB = "**/*.node"; // native 二进制必须保持 unpacked 状态

// ---- 参数 ----
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
// 端砚安装目录: --app-dir > INKSTONE_APP_DIR > tools/app-dir.txt > 注册表 > 常见路径
const APP_DIR_ARG = argValue("--app-dir");
const LOCATED = locateAppDir(APP_DIR_ARG);
const APP_DIR = LOCATED.dir || resolve(APP_DIR_ARG || process.env.INKSTONE_APP_DIR || ".");
// 0.2.18+ 启动器布局: 真正的 exe 与 app.asar 在根目录下的版本子目录(哈希名)内
const ACTIVE = activeAppDir(APP_DIR);
const DEPLOY_SKINS = !args.includes("--no-skins");
const ASAR = join(ACTIVE.active, "resources", "app.asar");
const BAK = ASAR + ".bak";
const UNPACKED_DIR = ASAR + ".unpacked";
const MANIFEST = join(ACTIVE.active, ".inkstone-files"); // 版本文件清单(含 sha256, 启动器可能校验)
// 每次使用独立目录, 保留中间文件供核验, 不递归清理既有目录。
let WORK;
const SKINS_SRC = join(PROJECT_DIR, "skins");
const SKINS_DST = join(process.env.APPDATA || join(process.env.USERPROFILE || "", "AppData", "Roaming"),
  "inkstone-desktop", "skins");

const log = (m) => console.log(`[patch] ${m}`);
const die = (m) => { console.error(`[patch][错误] ${m}`); process.exit(1); };

// ================= asar 读写(自包含实现, 无第三方依赖) =================
function readAsarHeader(asarPath) {
  const fd = openSync(asarPath, "r");
  try {
    const sizeBuf = Buffer.alloc(8);
    if (readSync(fd, sizeBuf, 0, 8, 0) !== 8) throw new Error("无法读取 header 长度");
    const pickleSize = sizeBuf.readUInt32LE(4);
    const headerBuf = Buffer.alloc(pickleSize);
    if (readSync(fd, headerBuf, 0, pickleSize, 8) !== pickleSize) throw new Error("无法读取 header 内容");
    const jsonLen = headerBuf.readUInt32LE(4);
    return {
      header: JSON.parse(headerBuf.toString("utf8", 8, 8 + jsonLen)),
      pickleSize,
      baseOffset: 8 + pickleSize,
    };
  } finally { closeSync(fd); }
}

function walkFiles(node, cb, prefix = "") {
  if (node.files) {
    for (const [name, child] of Object.entries(node.files)) {
      walkFiles(child, cb, `${prefix}/${name}`);
    }
  } else {
    cb(prefix.slice(1), node);
  }
}

function extractAsar(asarPath, destDir, unpackedSrcDir) {
  const { header, baseOffset } = readAsarHeader(asarPath);
  const fd = openSync(asarPath, "r");
  try {
    walkFiles(header, (rel, node) => {
      const out = join(destDir, rel);
      mkdirSync(dirname(out), { recursive: true });
      if (node.unpacked) {
        // unpacked 文件从 app.asar.unpacked 复制, 保持解包树完整
        const src = join(unpackedSrcDir, rel);
        if (existsSync(src)) { copyFileSync(src, out); return; }
        log(`警告: unpacked 文件缺失, 跳过 ${rel}`);
        return;
      }
      const buf = Buffer.alloc(node.size);
      const start = baseOffset + Number(node.offset);
      let read = 0;
      while (read < node.size) {
        const n = readSync(fd, buf, read, node.size - read, start + read);
        if (n <= 0) throw new Error(`读取越界: ${rel}`);
        read += n;
      }
      writeFileSync(out, buf);
    });
  } finally { closeSync(fd); }
  return header;
}

function packAsar(srcDir, outAsarPath, unpackGlob) {
  // 收集文件列表
  const entries = [];
  (function scan(dir, rel) {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(full).isDirectory()) scan(full, r);
      else entries.push({ rel: r, full });
    }
  })(srcDir, "");

  const globRe = new RegExp("^" + unpackGlob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "\0")
    .replace(/\*/g, "[^/]*")
    .replace(/\0/g, ".*") + "$");

  let offset = 0;
  const header = { files: {} };
  const chunks = [];
  for (const { rel, full } of entries) {
    const size = statSync(full).size;
    let node = header.files;
    const parts = rel.split("/");
    for (const part of parts.slice(0, -1)) {
      node = (node[part] ||= { files: {} }).files;
    }
    const fname = parts.at(-1);
    if (globRe.test(rel)) {
      node[fname] = { size, unpacked: true };
    } else {
      node[fname] = { size, offset: String(offset) };
      chunks.push({ start: offset, buf: readFileSync(full) });
      offset += size;
    }
  }

  const jsonBuf = Buffer.from(JSON.stringify(header));
  const payloadLen = 8 + jsonBuf.length;
  const pad = (4 - (payloadLen % 4)) % 4;
  const pickleSize = payloadLen + pad;
  const headerArea = Buffer.alloc(8 + pickleSize);
  headerArea.writeUInt32LE(4, 0);
  headerArea.writeUInt32LE(pickleSize, 4);
  headerArea.writeUInt32LE(pickleSize - 4, 8);
  headerArea.writeUInt32LE(jsonBuf.length, 12);
  jsonBuf.copy(headerArea, 16);
  const baseOffset = 8 + pickleSize;

  const fd = openSync(outAsarPath, "w");
  try {
    writeSync(fd, headerArea);
    let prevEnd = baseOffset;
    for (const { start, buf } of chunks) {
      const expect = baseOffset + start;
      if (expect !== prevEnd) {
        // 理论上按序写入不会出现空洞; 保险处理
        writeSync(fd, Buffer.alloc(expect - prevEnd));
      }
      writeSync(fd, buf);
      prevEnd = expect + buf.length;
    }
  } finally { closeSync(fd); }
  return { fileCount: entries.length, headerSize: baseOffset };
}

// ================= 导出(供校验脚本复用) =================
export { readAsarHeader, walkFiles, extractAsar, packAsar, checkNotRunning };

// 仅直接执行时运行主流程
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
let invoked = "";
try {
  invoked = process.argv[1] ? pathToFileURL(realpathSync(process.argv[1])).href : "";
} catch { /* 无有效直接执行路径时作为模块使用 */ }
if (import.meta.url === invoked) {
  try { main(); }
  catch (err) { die(err && err.stack || String(err)); }
}
function checkNotRunning() {
  // 注意: 不要用 tasklist /FI — Git Bash/MSYS 环境会把 /FI 转义成路径导致检测失效
  const r = spawnSync("powershell", [
    "-NoProfile", "-Command",
    "if (Get-Process -Name inkstone -ErrorAction SilentlyContinue) { 'RUNNING' } else { 'STOPPED' }",
  ], { encoding: "utf8" });
  const out = (r.stdout || "").trim();
  if (out !== "STOPPED") {
    die("端砚正在运行, 请先完全退出端砚(包括托盘图标)后重试。");
  }
  log("端砚未运行 ✓");
}

function main() {
  if (!LOCATED.found) {
    die(`未找到端砚安装目录 (当前判断: ${APP_DIR || "空"})。\n` +
      "请用 --app-dir 指定包含 inkstone.exe 与 resources/app.asar 的目录, 例如:\n" +
      '  node tools\\patch.mjs --app-dir "D:\\软件\\端砚\\inkstone"');
  }
  if (!existsSync(ASAR)) die(`未找到 ${ASAR} (可用 --app-dir 指定安装目录)`);
  if (ACTIVE.layout === "launcher") {
    log(`安装根目录: ${APP_DIR} (启动器布局)`);
    log(`活动版本目录: ${ACTIVE.active}`);
  } else {
    log(`端砚目录: ${APP_DIR}`);
  }
  // 自动探测到的位置记录下来, 后续 unpatch / 重打补丁无需再指定
  if (!LOCATED.source.startsWith("参数") && !LOCATED.source.startsWith("环境变量")) {
    try { saveAppDir(APP_DIR); } catch { /* 只读目录时忽略 */ }
  }

  if (ACTIVE.layout === "launcher") {
    die("检测到端砚 0.3.x 的启动器布局 (活动版本目录: " + ACTIVE.active + ")。\n" +
      "0.3.x 启动器会用受保护哈希校验 .inkstone-files 清单(存于管理员/系统专属目录),\n" +
      "修改 app.asar 或清单都会触发启动器报 INSTALLED_LAUNCH_FAILED, 无法安全注入。\n" +
      "本工具拒绝在此版本打补丁。若曾修改过: 用 app.asar.bak 还原 app.asar, 并把 .inkstone-files\n" +
      "中的 app.asar 条目恢复后按紧凑 JSON(无空格)写回。");
  }
  checkNotRunning();

  // 1. 首次备份(永远不覆盖旧备份)
  if (!existsSync(BAK)) {
    copyFileSync(ASAR, BAK);
    log(`已备份原版 app.asar -> app.asar.bak (${statSync(BAK).size} 字节)`);
  } else {
    log("备份已存在, 保留 app.asar.bak 不变");
  }

  // 2. 解包
  WORK = mkdtempSync(join(TOOL_DIR, ".work-"));
  mkdirSync(join(WORK, "extracted"), { recursive: true });
  extractAsar(ASAR, join(WORK, "extracted"), UNPACKED_DIR);
  log("解包完成");

  // 3. 注入 loader (幂等: 清理全部旧注入内容——外层标记块与旧版分段标记)
  const entryPath = join(WORK, "extracted", "out", "main", "index.js");
  if (!existsSync(entryPath)) die("解包结果中未找到 out/main/index.js, 端砚结构可能已变化");
  let entry = readFileSync(entryPath, "utf8");
  const outerB = entry.indexOf(MARKER_BEGIN);
  const outerE = entry.indexOf(MARKER_END);
  if (outerB >= 0 && outerE > outerB) {
    entry = entry.slice(0, outerB) + entry.slice(outerE + MARKER_END.length);
  }
  entry = entry.replace(LEGACY_MARKER_RE, "");
  // 残留校验: 标记字符串之外, 再查注入代码特有的符号(export 行等可能落在标记之外)
  if (entry.includes("inkstone-skin-manager") || entry.includes("generateInkstoneVars") || entry.includes("_ismApplyAll")) {
    die("入口文件中仍有无法识别的皮肤注入残留, 请用 app.asar.bak 还原后重试");
  }
  const loaderDir = join(PROJECT_DIR, "loader");
  const loaderParts = readdirSync(loaderDir)
    .filter((f) => f.endsWith(".mjs"))
    .sort()
    .map((f) => readFileSync(join(loaderDir, f), "utf8").trim());
  if (!loaderParts.length) die("loader/ 目录下没有 .mjs 文件");
  const loader = MARKER_BEGIN + "\n" + loaderParts.join("\n\n") + "\n" + MARKER_END;
  entry = entry.replace(/\s*$/, "\n") + "\n" + loader;
  writeFileSync(entryPath, entry);
  log(`已注入 skin-loader (${loaderParts.length} 个模块, ${loader.length} 字节) 到 out/main/index.js`);

  // 4. 重打包
  const newAsar = join(WORK, "app.asar.new");
  const packed = packAsar(join(WORK, "extracted"), newAsar, UNPACK_GLOB);
  log(`重打包完成: ${packed.fileCount} 个文件`);

  // 5. 校验: 从新 asar 读回入口文件, 确认注入块存在
  {
    const verifyDir = join(WORK, "verify");
    mkdirSync(verifyDir, { recursive: true });
    extractAsar(newAsar, verifyDir, join(WORK, "nonexist"));
    const patched = readFileSync(join(verifyDir, "out", "main", "index.js"), "utf8");
    if (!patched.includes(MARKER_BEGIN) || !patched.includes(MARKER_END)) die("校验失败: 新 asar 中注入块缺失");
    const origSize = statSync(ASAR).size, newSize = statSync(newAsar).size;
    if (newSize < origSize * 0.5 || newSize > origSize * 2) {
      die(`新 asar 大小异常: 原 ${origSize}, 新 ${newSize}`);
    }
    log(`回读校验通过 ✓ (原 ${origSize} 字节 -> 新 ${newSize} 字节)`);
  }

  // 6. 替换 (unpacked 目录保持原样, 不动)
  unlinkSync(ASAR);
  renameSync(newAsar, ASAR);
  log("已替换 resources/app.asar");

  // 6.5 同步版本文件清单: 0.2.18+ 启动器按 .inkstone-files 里的 sha256 校验文件,
  //     不更新清单的话, 修改过的 asar 会被启动器还原或拒绝。
  if (existsSync(MANIFEST)) {
    try {
      const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
      const rel = "resources/app.asar";
      const entry = (manifest.files || []).find((f) => f.path === rel);
      if (entry) {
        const newSize = statSync(ASAR).size;
        const newSha = createHash("sha256").update(readFileSync(ASAR)).digest("hex");
        entry.size = newSize;
        entry.sha256 = newSha;
        writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + "\n");
        log(`已同步 ${MANIFEST === join(ACTIVE.active, ".inkstone-files") ? "版本清单 .inkstone-files" : MANIFEST} 中的 asar 哈希`);
      } else {
        log("清单中无 app.asar 条目, 跳过清单同步");
      }
    } catch (err) {
      die(`同步 .inkstone-files 清单失败 (${err && err.message})。请手动还原 app.asar.bak 后反馈。`);
    }
  }

  // 7. 部署皮肤
  if (DEPLOY_SKINS) {
    mkdirSync(SKINS_DST, { recursive: true });
    // 递归复制: skins/ 里既有皮肤文件, 也有 backgrounds/ 这样的子目录;
    // 已存在的文件默认不覆盖, 避免冲掉用户改过的皮肤。
    const copyTree = (src, dst, label, isTop) => {
      let n = 0;
      if (statSync(src).isDirectory()) {
        mkdirSync(dst, { recursive: true });
        for (const f of readdirSync(src)) n += copyTree(join(src, f), join(dst, f), `${label}/${f}`, false);
        return n;
      }
      if (existsSync(dst)) {
        if (isTop) log(`已存在, 跳过: ${label}`);
        return 0;
      }
      copyFileSync(src, dst);
      return 1;
    };
    let copied = 0;
    for (const f of readdirSync(SKINS_SRC)) copied += copyTree(join(SKINS_SRC, f), join(SKINS_DST, f), f, true);
    log(`皮肤文件: 新增 ${copied} 个 -> ${SKINS_DST}`);
    if (!existsSync(join(SKINS_DST, "active-skin.json"))) {
      // 首次安装默认启用「宣纸」, 让用户打开端砚就能看到皮肤效果; 没有则保持原版
      const fallback = existsSync(join(SKINS_DST, "宣纸.json")) ? "宣纸" : null;
      writeFileSync(join(SKINS_DST, "active-skin.json"), JSON.stringify({ active: fallback }, null, 2) + "\n");
      log(fallback ? `已创建 active-skin.json (默认启用「${fallback}」)` : "已创建 active-skin.json (当前未启用任何皮肤)");
    }
    // 外观中心面板/悬浮球 HTML: 每次都覆盖为最新版 (工具文件, 非用户数据)
    copyFileSync(join(PROJECT_DIR, "loader", "text-colors.cjs"), join(SKINS_DST, "text-colors.cjs"));
    copyFileSync(join(PROJECT_DIR, "loader", "appearance.html"), join(SKINS_DST, "appearance.html"));
    copyFileSync(join(PROJECT_DIR, "loader", "ball.html"), join(SKINS_DST, "ball.html"));
  }

  log(`打包中间文件保留: ${WORK}`);
  log("全部完成! 启动端砚即可生效。切换皮肤: 编辑 active-skin.json 的 active 字段(填皮肤文件名, 如 \"玄墨\"), 约 2 秒内自动生效。");
}
