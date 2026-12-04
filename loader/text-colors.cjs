// Shared by the appearance panel and local verification. Only managed CSS is replaced.
const fs = require("node:fs");
const path = require("node:path");
const BEGIN = "/* ism-text-colors BEGIN */";
const END = "/* ism-text-colors END */";
function normalizeColor(value) {
  if (typeof value !== "string") return null;
  const hex = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) return hex.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(hex)) return "#" + [...hex.slice(1)].map(c => c + c).join("").toLowerCase();
  return null;
}
function isLight(hex) {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179;
}
function buildTextColorCss(settings = {}) {
  const sidebar = normalizeColor(settings.sidebar);
  const conversation = normalizeColor(settings.conversation);
  const rules = [];
  if (sidebar) {
    const scope = '[data-theme] [class*="workspace-layout-view-module__sidebar___"]';
    const hover = isLight(sidebar) ? "#20352c" : "#edf3ef";
    const shadow = isLight(sidebar)
      ? "0 1px 2px rgba(0,0,0,.95), 0 0 5px rgba(0,0,0,.75)"
      : "0 1px 2px rgba(255,255,255,.9), 0 0 4px rgba(255,255,255,.65)";
    const vars = ["foreground", "foreground-hover", "sidebar-foreground", "muted-foreground", "disabled-foreground", "brand-mark",
      "sidebar-accent-foreground", "sidebar-theme-foreground", "sidebar-theme-sidebar-foreground", "sidebar-theme-muted-foreground",
      "sidebar-theme-disabled-foreground", "sidebar-theme-brand-mark", "sidebar-theme-sidebar-accent-foreground"];
    rules.push(`${scope} {\n${vars.map(v => `  --${v}: ${sidebar} !important;`).join("\n")}\n` +
      `  --sidebar-accent: ${hover} !important;\n  --sidebar-theme-sidebar-accent: ${hover} !important;\n` +
      `  color: ${sidebar} !important;\n  text-shadow: ${shadow};\n}`);
    const selected = [
      '[class*="sidebar-module__menuButton___"]:is(:hover, :focus-visible, [data-active])',
      '[class*="sidebar-module__menuItem___"]:is(:hover, :focus-within):has(> [class*="sidebar-module__menuAction___"]) > [class*="sidebar-module__menuButton___"]',
      '[class*="workspace-layout-view-module__navItem___"]:is(:hover, :focus-visible)',
      '[class*="workspace-layout-view-module__navItem___"]:has([class*="workspace-layout-view-module__navExternalIconOpen___"])',
      '[class*="conversation-list-view-module__select___"]:is(:hover, :focus-visible, [aria-current="page"])'
    ];
    rules.push(selected.map(s => `${scope} ${s}`).join(",\n") +
      ` { color: ${sidebar} !important; background: ${hover} !important; text-shadow: none !important; }`);
    rules.push(`${scope} [data-app-title-bar="true"],\n${scope} [role="menu"],\n${scope} [role="dialog"] {\n` +
      `  --foreground: #1f3a30 !important; --muted-foreground: #647d71 !important;\n` +
      `  color: #1f3a30 !important; text-shadow: none !important;\n}`);
  }
  if (conversation) {
    // Scope to message bodies. Do not recolor composer controls, links, or syntax-token spans.
    const scope = '[data-theme] [class*="workspace-layout-view-module__main___"]';
    rules.push([
      '[class*="chat-message-module__root___"]',
      '[class*="user-message-bubble-module__copy___"]',
      '[data-chat-markdown]'
    ].map(s => `${scope} ${s}`).join(",\n") +
      ` { --foreground: ${conversation} !important; color: ${conversation} !important; }`);
  }
  return rules.length ? `${BEGIN}\n${rules.join("\n\n")}\n${END}\n` : "";
}
function syncTextColorCss(dir, active, settings) {
  if (!active || path.basename(active) !== active || /[\\/]/.test(active)) throw new Error("无效皮肤名称");
  const file = path.join(dir, `${active}.css`);
  const previous = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const begin = previous.indexOf(BEGIN);
  const end = previous.indexOf(END);
  if ((begin < 0) !== (end < 0) || (begin >= 0 && end < begin)) throw new Error("文字颜色样式标记不完整");
  const preserved = begin < 0 ? previous : previous.slice(0, begin) + previous.slice(end + END.length).replace(/^\r?\n/, "");
  const block = buildTextColorCss(settings);
  const next = preserved.replace(/\s*$/, "") + (preserved.trim() && block ? "\n\n" : "") + block;
  if (next !== previous) fs.writeFileSync(file, next, "utf8");
  return file;
}
module.exports = { normalizeColor, buildTextColorCss, syncTextColorCss };
