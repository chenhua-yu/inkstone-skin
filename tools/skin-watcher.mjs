#!/usr/bin/env node
// 端砚皮肤守望者: 后台低频检查, 端砚自动更新覆盖补丁后自动恢复
// 逻辑:
//   每 60 秒检查一次:
//   - app.asar 含注入标记 且 端砚未运行  -> 无事发生
//   - app.asar 无注入标记 且 端砚未运行  -> 自动打补丁, 并重新启动端砚
//   - app.asar 无注入标记 且 端砚运行中  -> 记下待办, 等端砚退出的下一个周期立即补丁并重启
//   (绝不主动杀端砚; 你关掉端砚的几秒后, 皮肤自动回来)
// 安装为登录自启: 见 install-watcher.cmd; 日志: %APPDATA%\inkstone-desktop\skins\watcher.log
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { locateAppDir } from "./app-locator.mjs";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const _located = locateAppDir(process.argv.includes("--app-dir") ? process.argv[process.argv.indexOf("--app-dir") + 1] : undefined);
const APP_DIR = _located.dir || "";
if (!_located.found) {
  appendLog(`未找到端砚安装目录 (${APP_DIR || "空"}), 守望者退出`);
  process.exit(1);
}
const ASAR = join(APP_DIR, "resources", "app.asar");
const SKINS_DIR = join(process.env.APPDATA || "", "inkstone-desktop", "skins");
const LOCK = join(TOOL_DIR, ".watcher.lock");
const MARK = "inkstone-skin-manager injection BEGIN";
const INTERVAL = 60_000;

function appendLog(msg) {
  try {
    mkdirSync(SKINS_DIR, { recursive: true });
    appendFileSync(join(SKINS_DIR, "watcher.log"), `[${new Date().toISOString()}] ${msg}\n`);
  } catch { /* 忽略 */ }
}

// ---- 单实例锁 ----
try {
  if (existsSync(LOCK)) {
    const oldPid = parseInt(readFileSync(LOCK, "utf8").trim(), 10);
    try { process.kill(oldPid, 0); console.log("watcher already running"); process.exit(0); }
    catch { /* 旧实例已死 */ }
  }
  writeFileSync(LOCK, String(process.pid));
} catch { /* 忽略锁失败 */ }
process.on("exit", () => { try { existsSync(LOCK) && readFileSync(LOCK, "utf8") === String(process.pid) && unlinkSafe(LOCK); } catch {} });
import { unlinkSync } from "node:fs";
function unlinkSafe(p) { try { unlinkSync(p); } catch {} }

// ---- 检查 asar 是否含注入标记 (只读 index.js 那一段, 开销小) ----
function isPatched() {
  try {
    const fd = openSync(ASAR, "r");
    const sizeBuf = Buffer.alloc(8);
    readSync(fd, sizeBuf, 0, 8, 0);
    const pickleSize = sizeBuf.readUInt32LE(4);
    const headerBuf = Buffer.alloc(pickleSize);
    readSync(fd, headerBuf, 0, pickleSize, 8);
    const jsonLen = headerBuf.readUInt32LE(4);
    const header = JSON.parse(headerBuf.toString("utf8", 8, 8 + jsonLen));
    const node = header?.files?.out?.files?.main?.files?.["index.js"];
    if (!node || node.unpacked) { closeSync(fd); return false; }
    const buf = Buffer.alloc(Math.min(node.size, 65536));
    readSync(fd, buf, 0, buf.length, 8 + pickleSize + Number(node.offset));
    closeSync(fd);
    return buf.includes(MARK);
  } catch (err) {
    appendLog(`isPatched error: ${err && err.message}`);
    return true; // 读不了就当已打过, 避免误操作
  }
}
import { openSync, readSync, closeSync } from "node:fs";

function inkstoneRunning() {
  try {
    const r = spawnSync("powershell", ["-NoProfile", "-Command",
      "if (Get-Process -Name inkstone -ErrorAction SilentlyContinue) { 'RUNNING' } else { 'STOPPED' }"],
      { encoding: "utf8" });
    return (r.stdout || "").trim() !== "STOPPED";
  } catch { return true; }
}
import { spawnSync } from "node:child_process";

function runPatch() {
  return new Promise((res) => {
    const p = spawn(process.execPath, [join(TOOL_DIR, "patch.mjs"), "--app-dir", APP_DIR], { windowsHide: true });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { out += d; });
    p.on("close", (code) => res({ code, out }));
  });
}
function launchInkstone() {
  const p = spawn(join(APP_DIR, "inkstone.exe"), [], { detached: true, stdio: "ignore", windowsHide: false });
  p.unref();
}

let pending = false;
async function check() {
  try {
    if (!existsSync(ASAR)) return;
    const patched = isPatched();
    const running = inkstoneRunning();
    if (patched) { pending = false; return; }
    if (running) {
      if (!pending) { pending = true; appendLog("端砚已更新(补丁丢失), 等待端砚退出后自动恢复..."); }
      return;
    }
    // 未注入 + 未运行 -> 补
    appendLog("检测到补丁丢失且端砚未运行, 自动重打补丁...");
    const { code, out } = await runPatch();
    if (code === 0) {
      appendLog("补丁完成, 启动端砚");
      launchInkstone();
      pending = false;
    } else {
      appendLog(`补丁失败(code=${code}): ${out.slice(-300)}`);
    }
  } catch (err) {
    appendLog(`check error: ${err && err.message}`);
  }
}

appendLog("skin watcher started");
check();
setInterval(check, INTERVAL);
