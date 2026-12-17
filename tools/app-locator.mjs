// 端砚安装目录定位 (patch / unpatch / watcher 共用)
// 顺序: 显式参数 > 环境变量 INKSTONE_APP_DIR > tools/app-dir.txt > 注册表 DisplayIcon > 常见路径探测
// 有效性判定: 目录下同时存在 inkstone.exe 与 resources/app.asar
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
export const PROJECT_DIR = resolve(TOOL_DIR, "..");
export const CONF_PATH = join(TOOL_DIR, "app-dir.txt");

// 目录是否是可打补丁的端砚安装目录
export function isValidAppDir(dir) {
  if (!dir) return false;
  try {
    return existsSync(join(dir, "inkstone.exe")) && existsSync(join(dir, "resources", "app.asar"));
  } catch {
    return false;
  }
}

export function readSavedAppDir() {
  try {
    const s = readFileSync(CONF_PATH, "utf8").trim().replace(/^"|"$/g, "");
    return s || "";
  } catch {
    return "";
  }
}

export function saveAppDir(dir) {
  writeFileSync(CONF_PATH, `${dir}\n`, "utf8");
}

// 从注册表卸载信息里读 DisplayIcon (安装器写入的可执行文件路径)
// 注意: 命令行里只用 ASCII ('inkstone'), 避免中文在 Windows PowerShell 下编码不一致
function fromRegistry() {
  const ps = [
    // PowerShell 5.1 默认按控制台代码页输出, 中文路径会乱码; 先强制 UTF-8
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;",
    "$p=@('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
    "'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
    "'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*');",
    "Get-ItemProperty $p -ErrorAction SilentlyContinue |",
    "Where-Object { $_.DisplayIcon -match 'inkstone' } |",
    "Select-Object -First 1 -ExpandProperty DisplayIcon",
  ].join(" ");
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    encoding: "utf8",
    timeout: 8000,
    windowsHide: true,
  });
  const raw = (r.stdout || "").trim().replace(/^"|"$/g, "").split(",")[0];
  if (!raw || !raw.toLowerCase().endsWith(".exe")) return "";
  return dirname(raw);
}

// 常见安装位置 (不含本机个人路径, 仅通用惯例)
export function candidateDirs() {
  const env = process.env;
  const out = [];
  const bases = [
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs"),
    env.LOCALAPPDATA,
    env.APPDATA,
    env.ProgramFiles,
    env["ProgramFiles(x86)"],
  ].filter(Boolean);
  const names = ["inkstone", "inkstone-desktop", "端砚", "书生端砚", "书生·端砚"];
  for (const b of bases) for (const n of names) out.push(join(b, n));
  // 其它磁盘的常见放置习惯
  for (const L of ["C", "D", "E", "F", "G", "H"]) {
    const root = `${L}:${sep}`;
    if (!existsSync(root)) continue;
    for (const n of names) out.push(join(root, n));
    out.push(join(root, "软件", "端砚", "inkstone"));
    out.push(join(root, "软件", "inkstone"));
    out.push(join(root, "Program Files", "inkstone"));
    out.push(join(root, "APP", "inkstone"));
    out.push(join(root, "Apps", "inkstone"));
  }
  return out;
}

// 返回 { dir, found, source }
export function locateAppDir(explicit) {
  const ordered = [];
  if (explicit) ordered.push({ dir: resolve(explicit), source: "参数" });
  if (process.env.INKSTONE_APP_DIR) ordered.push({ dir: resolve(process.env.INKSTONE_APP_DIR), source: "环境变量" });
  const saved = readSavedAppDir();
  if (saved) ordered.push({ dir: resolve(saved), source: "已保存配置" });
  for (const item of ordered) {
    if (isValidAppDir(item.dir)) return { ...item, found: true };
  }
  const reg = fromRegistry();
  if (reg && isValidAppDir(reg)) return { dir: resolve(reg), source: "注册表", found: true };
  for (const d of candidateDirs()) {
    if (isValidAppDir(d)) return { dir: resolve(d), source: "自动探测", found: true };
  }
  return { dir: ordered[0]?.dir || "", source: "未找到", found: false };
}

// 0.2.18+ 采用"启动器 + 版本目录"布局:
//   根目录 inkstone.exe 只有几百 KB (启动器), 真正的完整 Electron 与 resources/app.asar
//   在根目录下的版本子目录(哈希名, 如 cd2aed7)内。旧版(<=0.2.17)则是根目录直接放完整 exe。
// 返回 { root, active, layout }: active 是实际承载 exe 与 app.asar 的目录。
export function activeAppDir(installRoot) {
  const rootExe = join(installRoot, "inkstone.exe");
  let rootExeSize = 0;
  try { rootExeSize = statSync(rootExe).size; } catch {
    return { root: installRoot, active: installRoot, layout: "classic" };
  }
  // 完整 Electron exe 约 200MB; 启动器只有约 1MB
  if (rootExeSize > 50 * 1024 * 1024) {
    return { root: installRoot, active: installRoot, layout: "classic" };
  }
  let best = null;
  try {
    for (const name of readdirSync(installRoot)) {
      const dir = join(installRoot, name);
      try {
        if (!statSync(dir).isDirectory()) continue;
        if (statSync(join(dir, "inkstone.exe")).size < 50 * 1024 * 1024) continue;
        const asarStat = statSync(join(dir, "resources", "app.asar"));
        if (!best || asarStat.mtimeMs > best.mtimeMs) best = { dir, mtimeMs: asarStat.mtimeMs };
      } catch { /* 该子目录不是完整版本目录, 跳过 */ }
    }
  } catch { /* 根目录不可读 */ }
  if (best) return { root: installRoot, active: best.dir, layout: "launcher" };
  return { root: installRoot, active: installRoot, layout: "classic" };
}
