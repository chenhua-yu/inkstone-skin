#!/usr/bin/env node
// 读取 asar header，列出 unpacked 文件清单（诊断用）
import { openSync, readSync, closeSync } from "node:fs";

const asarPath = process.argv[2];
const fd = openSync(asarPath, "r");

const sizeBuf = Buffer.alloc(8);
readSync(fd, sizeBuf, 0, 8, 0);
const pickleSize = sizeBuf.readUInt32LE(4);
console.error(`pickle payload size: ${pickleSize}`);

const headerBuf = Buffer.alloc(pickleSize);
readSync(fd, headerBuf, 0, pickleSize, 8);
closeSync(fd);

// header pickle: [外层长度 4B][内层 pickle 长度 4B][JSON 文本][填充]
const jsonLen = headerBuf.readUInt32LE(4);
console.error(`json string length: ${jsonLen}`);
const json = headerBuf.toString("utf8", 8, 8 + jsonLen);
console.error(`json first 50 chars: ${JSON.stringify(json.slice(0, 50))}`);
console.error(`json last 50 chars: ${JSON.stringify(json.slice(-50))}`);

const header = JSON.parse(json);
const unpacked = [];
let total = 0;
function walk(node, prefix) {
  if (node.files) {
    for (const [name, child] of Object.entries(node.files)) walk(child, `${prefix}/${name}`);
  } else {
    total++;
    if (node.unpacked) unpacked.push(prefix);
  }
}
walk(header, "");
console.log(`asar total files: ${total} | unpacked files: ${unpacked.length}`);
if (unpacked.length) console.log(unpacked.join("\n"));
