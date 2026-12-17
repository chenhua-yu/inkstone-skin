// =====[ inkstone-skin-manager standalone inject entry ]=====
// 独立运行时注入入口 (CJS): 由 tools/launch-inject.mjs 经 Electron 调试通道执行。
// 为什么是 CJS: Node inspector 的 Runtime.evaluate 上下文里没有 require/module,
//   且 dynamic import() 在该上下文被拒 (ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING);
//   但 process.getBuiltinModule('module').createRequire(...) 可用 —— 用它 require 本文件,
//   文件内的动态 import() 就拥有正常的模块回调, 可以加载 ESM 皮肤模块。
// 与补丁注入模式的差异 (仅作用域):
//   补丁模式把 appearance.mjs + palette.mjs + skin-loader.mjs 拼成一个文件共享作用域,
//   skin-loader 对 generateInkstoneVars 的无前缀引用因此可用;
//   独立模式各文件是普通 ESM, 这里显式引入 palette 并挂到全局, 作用域等价。
// 不改动被加载的任何模块, 两种模式共用同一份代码。
"use strict";

const path = require("node:path");
const { pathToFileURL } = require("node:url");

const HERE = __dirname;

(async () => {
  try {
    const pal = await import(pathToFileURL(path.join(HERE, "palette.mjs")).href);
    globalThis.generateInkstoneVars = pal.generateInkstoneVars;

    await import(pathToFileURL(path.join(HERE, "appearance.mjs")).href); // 外观中心(面板/IPC/热键/悬浮球窗口)
    await import(pathToFileURL(path.join(HERE, "skin-loader.mjs")).href); // 皮肤加载器(读皮肤 JSON -> 生成 CSS -> 注入各窗口)

    globalThis.__ismInjected = true;
    globalThis.__ismInjectError = null;
  } catch (e) {
    globalThis.__ismInjectError = String((e && e.stack) || e);
  }
})();
