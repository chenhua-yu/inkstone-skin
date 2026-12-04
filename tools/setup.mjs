#!/usr/bin/env node
// 端砚皮肤管理器 - 安装向导
// 用法:
//   node tools/setup.mjs                 交互式安装
//   node tools/setup.mjs --app-dir <路径> 指定端砚目录
//   node tools/setup.mjs --yes           不询问, 自动关闭端砚并安装
//   node tools/setup.mjs --dry-run       只检查环境, 不改动任何文件
import { spawnSync, spawn } from "node:child_process";
import { existsSync, readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { locateAppDir, isValidAppDir, saveAppDir, PROJECT_DIR, TOOL_DIR } from "./app-locator.mjs";

const args = process.argv.slice(2);
const argOf = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const AUTO_YES = args.includes("--yes") || args.includes("-y");
const DRY = args.includes("--dry-run");

const ok = (m) => console.log(`  [通过] ${m}`);
const warn = (m) => console.log(`  [注意] ${m}`);
const bad = (m) => console.log(`  [失败] ${m}`);
const step = (m) => console.log(`\n${m}`);

function fail(m) {
  console.error(`\n安装中止: ${m}`);
  process.exit(1);
}

function cleanPath(p) {
  return (p || "").trim().replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "");
}

function isAppRunning() {
  const r = spawnSync("powershell", ["-NoProfile", "-Command",
    "if (Get-Process -Name inkstone -ErrorAction SilentlyContinue) { 'RUNNING' } else { 'STOPPED' }"],
  { encoding: "utf8", timeout: 15000, windowsHide: true });
  return (r.stdout || "").trim() === "RUNNING";
}

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function killApp() {
  spawnSync("powershell", ["-NoProfile", "-Command",
    "Get-Process -Name inkstone -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue"],
  { encoding: "utf8", timeout: 20000, windowsHide: true });
  for (let i = 0; i < 10; i++) {
    if (!isAppRunning()) return true;
    sleepSync(400);
  }
  return !isAppRunning();
}

function checkNode() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 18) fail(`需要 Node.js 18 或更新版本, 当前为 ${process.versions.node}。请从 https://nodejs.org 安装 LTS 版本。`);
  ok(`Node.js ${process.versions.node}`);
}

function checkFiles() {
  const need = [
    "loader/skin-loader.mjs", "loader/palette.mjs", "loader/appearance.mjs",
    "loader/appearance.html", "loader/ball.html", "loader/text-colors.cjs",
    "tools/patch.mjs", "skins",
  ];
  const missing = need.filter((f) => !existsSync(join(PROJECT_DIR, f)));
  if (missing.length) fail(`安装包不完整, 缺少: ${missing.join(", ")}。请重新解压完整的压缩包。`);
  const skinCount = readdirSync(join(PROJECT_DIR, "skins")).filter((f) => f.endsWith(".json") && f !== "vars-reference.json").length;
  ok(`安装包完整 (${skinCount} 套皮肤)`);
}

async function askPath(rl, reason) {
  console.log(`\n${reason}`);
  console.log("  请把端砚的安装文件夹拖到这个窗口后回车, 或直接输入路径。");
  console.log("  该文件夹里应能看到 inkstone.exe 和 resources 文件夹。");
  for (let i = 0; i < 5; i++) {
    const answer = cleanPath(await rl.question("  路径> "));
    if (!answer) continue;
    if (isValidAppDir(answer)) return answer;
    if (existsSync(join(answer, "inkstone.exe"))) {
      warn("这个目录里有 inkstone.exe, 但没有 resources/app.asar, 可能不是端砚主程序目录。");
    } else {
      warn(`该路径下找不到 inkstone.exe: ${answer}`);
    }
  }
  fail("多次输入都无效, 请确认端砚已正确安装后重试。");
}

async function main() {
  console.log("=".repeat(58));
  console.log("  端砚皮肤管理器 - 安装向导");
  console.log("  给「书生·端砚」换肤: 皮肤 / 壁纸 / 透明玻璃 / 文字配色");
  console.log("=".repeat(58));

  step("1/4 检查运行环境");
  checkNode();
  if (process.platform !== "win32") fail("本工具只支持 Windows。");
  ok("Windows");
  checkFiles();

  step("2/4 定位端砚");
  let located = locateAppDir(argOf("--app-dir"));
  const rl = createInterface({ input, output });

  if (located.found) {
    ok(`端砚目录: ${located.dir}  (来源: ${located.source})`);
  } else {
    warn("没有自动找到端砚, 需要你指定一次路径。");
    const picked = await askPath(rl, "未能自动定位端砚安装目录。");
    located = { dir: picked, found: true, source: "手动指定" };
    ok(`端砚目录: ${located.dir}`);
  }

  const asar = join(located.dir, "resources", "app.asar");
  const asarSize = statSync(asar).size;
  ok(`应用包: app.asar (${(asarSize / 1024 / 1024).toFixed(1)} MB)`);

  step("3/4 检查端砚运行状态");
  const running = isAppRunning();
  if (running) warn("端砚正在运行 (安装时会需要关闭它)");
  else ok("端砚未运行");

  if (DRY) {
    rl.close();
    console.log("\n[检查模式] 环境正常, 未做任何改动。去掉 --dry-run 即可正式安装。");
    return;
  }

  step("4/4 写入皮肤 (备份并修改 app.asar)");
  if (running) {
    let doClose = AUTO_YES;
    if (!AUTO_YES) {
      const a = (await rl.question("  现在关闭端砚并继续安装? [Y/n] ")).trim().toLowerCase();
      doClose = a === "" || a === "y" || a === "yes";
    }
    if (!doClose) { rl.close(); fail("已取消。请手动完全退出端砚 (含托盘图标) 后重新运行安装。"); }
    if (!killApp()) { rl.close(); fail("无法关闭端砚, 请手动退出后重试。"); }
    ok("端砚已关闭");
  }

  console.log("  首次安装会把原版 app.asar 备份为 app.asar.bak, 之后不覆盖。");
  console.log("  端砚升级后皮肤会失效, 重跑「更新后修复.cmd」即可恢复。");

  const code = await new Promise((res) => {
    const p = spawn(process.execPath, [join(TOOL_DIR, "patch.mjs"), "--app-dir", located.dir],
      { stdio: "inherit", windowsHide: false });
    p.on("close", res);
  });

  if (code !== 0) {
    rl.close();
    fail("补丁写入失败, 上面的日志里有具体原因。可用「还原原版.cmd」恢复。");
  }

  saveAppDir(located.dir);
  rl.close();

  console.log("\n" + "=".repeat(58));
  console.log("  安装完成");
  console.log("=".repeat(58));
  console.log("  1. 打开端砚");
  console.log("  2. 按 Ctrl+Alt+U (或点右上角悬浮球) 打开外观中心");
  console.log("  3. 在里面选皮肤、换壁纸、调透明度与文字颜色, 约 2 秒生效");
  console.log("");
  console.log("  端砚升级后皮肤会消失: 退出端砚, 运行「更新后修复.cmd」");
  console.log("  想彻底还原: 运行「还原原版.cmd」");
  console.log("");
  console.log("  本工具不会注册任何开机自启项。");
}

main().catch((e) => fail(e && e.stack || String(e)));
