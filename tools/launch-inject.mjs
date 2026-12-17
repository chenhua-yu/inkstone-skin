#!/usr/bin/env node
// 端砚皮肤 - 独立启动器 (适配 0.3.x 启动器校验, 不改任何安装文件)
// 原理:
//   1. 用官方根启动器加 --inspect-brk=127.0.0.1:<随机端口> 启动端砚(实测启动器会把参数传给真实程序),
//      主进程在执行业务代码前暂停, 等我们连接;
//   2. 连上本机调试 WebSocket (Node 22+ 内置), 在暂停态用 createRequire 预加载皮肤入口;
//   3. 放行主进程; 皮肤加载器随即生效(含外观中心与悬浮球);
//   4. 关闭调试口(端口只存在启动那 1-2 秒), 退出启动器。
// 不修改 app.asar / inkstone.exe / .inkstone-files, 不会触发启动器的完整性校验。
// 用法: node tools/launch-inject.mjs [--app-dir <端砚安装目录>]
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdirSync, appendFileSync, openSync, closeSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { locateAppDir, activeAppDir } from "./app-locator.mjs";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = resolve(TOOL_DIR, "..");
const ENTRY = join(PROJECT_DIR, "loader", "inject-entry.cjs");
const SKIN_DIR = join(process.env.APPDATA || join(process.env.USERPROFILE || "", "AppData", "Roaming"), "inkstone-desktop", "skins");
const LOG_FILE = join(SKIN_DIR, "launcher.log");
const ERR_FILE = join(SKIN_DIR, "launcher-stderr.log");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const argOf = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(`[launcher] ${msg}`);
  try { mkdirSync(SKIN_DIR, { recursive: true }); appendFileSync(LOG_FILE, line + "\n"); } catch { /* 日志失败不影响启动 */ }
}
function die(msg, code = 1) { console.error(`[launcher][失败] ${msg}`); try { mkdirSync(SKIN_DIR, { recursive: true }); appendFileSync(LOG_FILE, `[${new Date().toISOString()}] [失败] ${msg}\n`); } catch {} process.exit(code); }

// ---- 运行环境检查 ----
if (typeof WebSocket !== "function" || typeof fetch !== "function" || !process.getBuiltinModule) {
  die(`需要 Node.js 22 或更新版本 (当前 ${process.version})。请从 https://nodejs.org 安装 LTS 版后重试。`, 5);
}
if (!existsSync(ENTRY)) die(`缺少入口文件: ${ENTRY}`);

// ---- 1. 定位端砚 ----
const located = locateAppDir(argOf("--app-dir"));
if (!located.found) die("未找到端砚安装目录。可用 --app-dir 指定，例如: node tools\\launch-inject.mjs --app-dir \"D:\\软件\\端砚\\inkstone\"", 2);
const ROOT = located.dir;
const rootExe = join(ROOT, "inkstone.exe");
if (!existsSync(rootExe)) die(`未找到 ${rootExe}`, 2);
const active = activeAppDir(ROOT);
log(`端砚目录: ${ROOT}${active.layout === "launcher" ? ` (启动器布局, 活动版本 ${active.active})` : ""}`);

// ---- 2. 已在运行? 提示先关闭 (不自动关闭) ----
function isInkstoneRunning() {
  const r = spawnSync("tasklist", ["/FI", "IMAGENAME eq inkstone.exe", "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
  if (r.status !== 0 || !r.stdout) return null;
  return /inkstone\.exe/i.test(r.stdout);
}
if (isInkstoneRunning() === true) {
  die("端砚正在运行。请先完全退出端砚（关闭主窗口后右键托盘图标 → 退出），再双击 带皮肤启动.cmd。", 3);
}

// ---- 3. 选端口, 用官方根启动器暂停启动 ----
function pickPort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once("error", rej);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); });
  });
}

const port = await pickPort();
const inspectArg = `--inspect-brk=127.0.0.1:${port}`;
let errFd = null;
try { mkdirSync(SKIN_DIR, { recursive: true }); errFd = openSync(ERR_FILE, "a"); } catch { /* 无 stderr 文件也能跑 */ }
const child = spawn(rootExe, [inspectArg], {
  detached: true,
  stdio: ["ignore", "ignore", errFd === null ? "ignore" : errFd],
  windowsHide: false,
});
child.unref();
if (errFd !== null) { try { closeSync(errFd); } catch { /* 子进程已继承句柄 */ } }
log(`已启动端砚(调试参数 ${inspectArg}), 等待调试口…`);

// ---- 4. 等调试口就绪 ----
async function getWsUrl(deadline) {
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j) && j.length && j[0].webSocketDebuggerUrl) return j[0].webSocketDebuggerUrl;
      }
    } catch { /* 还没起好 */ }
    await sleep(100);
  }
  return null;
}

const t0 = Date.now();
const wsUrl = await getWsUrl(Date.now() + 15000);
if (!wsUrl) {
  const running = isInkstoneRunning();
  die(running
    ? "端砚已启动，但没有开放调试口（该版本可能禁用了调试开关）：正在以无皮肤方式运行。"
    : "端砚没有启动成功（进程已退出）。请检查是否有 INSTALLED_LAUNCH_FAILED 弹窗或安全软件拦截。", 4);
}

// ---- 5. 连调试口 ----
const ws = new WebSocket(wsUrl);
try {
  await Promise.race([
    new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws error")); }),
    sleep(5000).then(() => { throw new Error("ws connect timeout"); }),
  ]);
} catch (e) {
  die(`无法连接调试口: ${e.message}`, 5);
}
let seq = 0; const pend = new Map();
ws.onmessage = (ev) => {
  try {
    const m = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString());
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  } catch { /* 忽略非 JSON */ }
};
function send(method, params = {}, timeoutMs = 6000) {
  return new Promise((res) => {
    const id = ++seq;
    const timer = setTimeout(() => { pend.delete(id); res({ timeout: true }); }, timeoutMs);
    pend.set(id, (m) => { clearTimeout(timer); res(m); });
    try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { clearTimeout(timer); pend.delete(id); res({ error: { message: String(e) } }); }
  });
}
async function ev(expression, timeoutMs = 6000) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true }, timeoutMs);
  if (r.timeout) return { timeout: true };
  if (r.error) return { error: JSON.stringify(r.error).slice(0, 300) };
  const ex = r.result && r.result.exceptionDetails;
  if (ex) return { error: JSON.stringify((ex.exception && ex.exception.description) || ex.text || "").slice(0, 400) };
  return { value: r.result && r.result.result ? r.result.result.value : undefined };
}

// ---- 6. 暂停态预加载入口 -> 放行 -> 确认已注入 ----
const kickExpr = `(function(){ try { const req = process.getBuiltinModule("module").createRequire(${JSON.stringify(ENTRY)}); req(${JSON.stringify(ENTRY)}); return "OK"; } catch (e) { return "ERR: " + ((e && e.stack) || e); } })()`;
const k1 = await ev(kickExpr, 4000);
const kickedBeforeResume = k1.value === "OK";
const _k1msg = String(k1.timeout ? "超时" : k1.error || k1.value || "").split("\n")[0].slice(0, 110);
log(`暂停态预加载: ${kickedBeforeResume ? "OK" : "不可用(自动改走放行后注入): " + _k1msg}`);

const resumeR = await send("Runtime.runIfWaitingForDebugger", {}, 4000);
log(`放行主进程: ${resumeR.timeout ? "超时(忽略)" : resumeR.error ? JSON.stringify(resumeR.error).slice(0, 120) : "OK"}`);

let ok = false, injectErr = null;
if (!kickedBeforeResume) {
  await sleep(150);
  const k2 = await ev(kickExpr, 5000);
  if (k2.value !== "OK") injectErr = `kick 失败: ${k2.timeout ? "超时" : k2.error || k2.value}`;
}
for (let i = 0; i < 60 && !ok; i++) { // 最多约 9 秒
  await sleep(150);
  const st = await ev("(function(){ try { return JSON.stringify({ i: !!globalThis.__ismInjected, e: globalThis.__ismInjectError || null }); } catch (e) { return '{\"i\":false,\"e\":\"probe: ' + e.message + '\"}'; } })()", 3000);
  if (st.timeout || st.error) continue;
  try {
    const o = JSON.parse(st.value);
    if (o.i) { ok = true; break; }
    if (o.e) { injectErr = o.e; break; }
  } catch { /* 继续等 */ }
}

// ---- 7. 关闭调试口(端口只应在启动瞬间存在), 退出 ----
try {
  const closeR = await ev('setTimeout(function(){ try { process.getBuiltinModule("node:inspector").close(); } catch (e) {} }, 80); "scheduled"', 3000);
  if (closeR.timeout || closeR.error) log("关闭调试口请求未确认, 将随进程退出");
} catch { /* 忽略 */ }
await sleep(180);
try { ws.close(); } catch { /* 忽略 */ }

if (ok) {
  log(`完成: 皮肤已注入(耗时 ${Date.now() - t0}ms), 调试口已关闭。`);
  process.exit(0);
} else {
  log(`失败: ${injectErr || "等待注入超时"}。端砚仍可正常使用(原版外观)。详情见 ${LOG_FILE}`);
  process.exit(6);
}
