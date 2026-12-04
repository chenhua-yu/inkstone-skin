#!/usr/bin/env node
// 端砚皮肤 - 一键修复: 关闭端砚 -> 重新打补丁 -> 自动重启端砚
// 用法: node tools/repair.mjs [--app-dir <路径>] [--keep-running]
//   --keep-running  端砚在运行时不自动关闭, 仅提示并退出 (默认会自动关闭并重启)
import { spawnSync, spawn } from "node:child_process";
import { join } from "node:path";
import { locateAppDir, saveAppDir, TOOL_DIR } from "./app-locator.mjs";

const args = process.argv.slice(2);
const KEEP = args.includes("--keep-running");
const argOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

const log = (m) => console.log(`[repair] ${m}`);
const die = (m) => { console.error(`[repair][失败] ${m}`); process.exit(1); };
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function isRunning() {
  const r = spawnSync("powershell", ["-NoProfile", "-Command",
    "if (Get-Process -Name inkstone -ErrorAction SilentlyContinue) { 'RUNNING' } else { 'STOPPED' }"],
  { encoding: "utf8", timeout: 15000, windowsHide: true });
  return (r.stdout || "").trim() === "RUNNING";
}

function closeApp() {
  // 先礼貌关闭 (等端砚自己保存退出), 不行再强制结束
  spawnSync("powershell", ["-NoProfile", "-Command",
    "Get-Process -Name inkstone -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.CloseMainWindow() | Out-Null }"],
  { encoding: "utf8", timeout: 15000, windowsHide: true });
  for (let i = 0; i < 12; i++) { // 最多等 6 秒
    if (!isRunning()) return true;
    sleepSync(500);
  }
  spawnSync("powershell", ["-NoProfile", "-Command",
    "Get-Process -Name inkstone -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue"],
  { encoding: "utf8", timeout: 15000, windowsHide: true });
  for (let i = 0; i < 10; i++) {
    if (!isRunning()) return true;
    sleepSync(300);
  }
  return false;
}

// ---- 1. 定位端砚 ----
const located = locateAppDir(argOf("--app-dir"));
if (!located.found) die("未找到端砚安装目录, 可用 --app-dir 指定后重试。");
log(`端砚目录: ${located.dir} (来源: ${located.source})`);

// ---- 2. 关闭端砚 ----
if (isRunning()) {
  if (KEEP) die("端砚正在运行 (--keep-running 模式不自动关闭)。请手动退出后重试。");
  log("端砚正在运行, 自动关闭 (对话记录会自动保存)…");
  if (!closeApp()) die("无法关闭端砚, 请手动退出 (含托盘图标) 后重试。");
  log("端砚已关闭");
} else {
  log("端砚未运行");
}

// ---- 3. 关闭 asar 完整性校验 (端砚 0.2.15+ 默认开启, 会拒绝加载修改过的 app.asar) ----
// 端砚自动更新会替换 inkstone.exe 并把熔断丝恢复为开启, 所以每次修复都要重跑这一步。
log("检查 asar 完整性校验熔断丝…");
const fuseCode = await new Promise((res) => {
  const p = spawn(process.execPath, [join(TOOL_DIR, "fuse.mjs"), "--app-dir", located.dir], { stdio: "inherit" });
  p.on("close", res);
});
if (fuseCode !== 0) {
  die("无法处理完整性校验熔断丝 (新版端砚可能改了机制)。已暂停打补丁, 端砚未受影响; 请把本输出发给维护者。");
}

// ---- 4. 重新打补丁 ----
log("开始重新写入皮肤补丁…");
const code = await new Promise((res) => {
  const p = spawn(process.execPath, [join(TOOL_DIR, "patch.mjs"), "--app-dir", located.dir],
    { stdio: "inherit" });
  p.on("close", res);
});
if (code !== 0) die("补丁写入失败, 上面日志有具体原因; 端砚未被动过, 直接重新打开即可。");

saveAppDir(located.dir);

// ---- 5. 重启端砚 ----
// 用 cmd start 分离启动: 避免 node 子进程被终端会话连带结束
log("重新启动端砚…");
spawnSync("cmd", ["/c", "start", "", join(located.dir, "inkstone.exe")], { detached: true, stdio: "ignore" });
sleepSync(2000);
log("完成: 皮肤已重新启用, 端砚已启动。");
