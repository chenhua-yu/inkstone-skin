#!/usr/bin/env node
// 把项目 skins/ 同步到运行时皮肤目录(含 backgrounds/)
// 默认不覆盖已存在文件; 加 --force 全部覆盖
import { readdirSync, statSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FORCE = process.argv.includes("--force");
const SRC = join(fileURLToPath(new URL("../skins", import.meta.url)));
const DST = join(process.env.APPDATA, "inkstone-desktop", "skins");

function syncDir(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  let n = 0;
  for (const f of readdirSync(srcDir)) {
    const s = join(srcDir, f);
    const d = join(dstDir, f);
    if (statSync(s).isDirectory()) {
      n += syncDir(s, d);
    } else if (FORCE || !existsSync(d)) {
      copyFileSync(s, d);
      n++;
      console.log(FORCE && existsSync(d) ? "forced :" : "copied:", JSON.stringify(f));
    } else {
      console.log("exists:", JSON.stringify(f));
    }
  }
  return n;
}
const count = syncDir(SRC, DST);
console.log(`done, ${count} copied -> ${DST}`);
