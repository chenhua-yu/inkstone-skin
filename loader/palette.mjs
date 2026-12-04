// =====[ inkstone-skin-manager palette (移植自 zcode-canvas, MIT License) ]=====
// 源: zcode-canvas src/shared/palette.ts (OKLCH 智能配色 + WCAG 对比度保护)
// 在此之上增加 "ZCode token -> 端砚 CSS 变量" 映射层 generateInkstoneVars()。
// 纯函数, 无 node/DOM 依赖, 由 skin-loader 在主进程内调用。

const _pClamp = (value, min, max) => Math.min(max, Math.max(min, value));
const _hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const _rgbToHex = (rgb) => `#${rgb.map((c) => Math.round(_pClamp(c, 0, 1) * 255).toString(16).padStart(2, "0")).join("")}`;
const _toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const _toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function _rgbToLch([r, g, b]) {
  const [lr, lg, lb] = [_toLinear(r), _toLinear(g), _toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

function _oklabToLinear(l, a, b) {
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

function _lchToRgbRaw({ l, c, h }) {
  const angle = (h * Math.PI) / 180;
  return _oklabToLinear(l, c * Math.cos(angle), c * Math.sin(angle)).map((v) => _toGamma(Math.max(0, v)));
}

const _inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** 该明度/色相下, 逐级降彩度直到落进 sRGB 色域的颜色 */
function _tone(l, c, h) {
  const lightness = _pClamp(l, 0, 1);
  let rgb = _lchToRgbRaw({ l: lightness, c, h });
  if (_inGamut(rgb)) return rgb;
  let lo = 0;
  let hi = c;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (_inGamut(_lchToRgbRaw({ l: lightness, c: mid, h }))) lo = mid;
    else hi = mid;
  }
  return _lchToRgbRaw({ l: lightness, c: lo, h }).map((v) => _pClamp(v, 0, 1));
}

const _luminance = (rgb) => 0.2126 * _toLinear(rgb[0]) + 0.7152 * _toLinear(rgb[1]) + 0.0722 * _toLinear(rgb[2]);
const _contrastRatio = (a, b) => {
  const la = _luminance(a), lb = _luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const _over = (top, alpha, bottom) => top.map((c, i) => c * alpha + bottom[i] * (1 - alpha));
const _rgba = (rgb, alpha) =>
  `rgba(${rgb.map((c) => Math.round(_pClamp(c, 0, 1) * 255)).join(", ")}, ${Math.round(alpha * 1000) / 1000})`;

const _PALETTE_VARIANTS = ["natural", "vivid", "soft", "oled", "contrast"];

const _TONES = {
  dark: {
    base: { frame: 0.17, main: 0.2, raised: 0.245, focused: 0.225, high: 0.3, fg: 0.93, subtle: 0.74, subtlest: 0.57, brand: 0.78, accentSurface: 0.32, border: 0.12, borderHover: 0.26 },
    oled: { frame: 0, main: 0, raised: 0.17, focused: 0.12, high: 0.23, fg: 0.93, subtle: 0.74, subtlest: 0.57, brand: 0.78, accentSurface: 0.27, border: 0.16, borderHover: 0.3 },
    contrast: { frame: 0.13, main: 0.15, raised: 0.21, focused: 0.18, high: 0.28, fg: 0.99, subtle: 0.86, subtlest: 0.7, brand: 0.86, accentSurface: 0.3, border: 0.3, borderHover: 0.5 },
  },
  light: {
    base: { frame: 0.94, main: 0.975, raised: 0.995, focused: 1, high: 0.915, fg: 0.25, subtle: 0.46, subtlest: 0.62, brand: 0.52, accentSurface: 0.92, border: 0.12, borderHover: 0.26 },
    oled: { frame: 0.94, main: 0.975, raised: 0.995, focused: 1, high: 0.915, fg: 0.25, subtle: 0.46, subtlest: 0.62, brand: 0.52, accentSurface: 0.92, border: 0.12, borderHover: 0.26 },
    contrast: { frame: 0.95, main: 0.99, raised: 1, focused: 1, high: 0.9, fg: 0.14, subtle: 0.3, subtlest: 0.45, brand: 0.42, accentSurface: 0.9, border: 0.32, borderHover: 0.5 },
  },
};

const _TARGETS = { base: { fg: 7, subtle: 4.5, subtlest: 3, brand: 4.5 }, contrast: { fg: 12, subtle: 7, subtlest: 4.5, brand: 7 } };

function _chromas(variant, seed) {
  const gray = seed < 0.02;
  const pick = (neutral, accent, status) => ({ neutral, accent: gray ? seed : accent, status });
  switch (variant) {
    case "vivid": return pick(Math.min(seed * 0.4, 0.04), _pClamp(seed * 1.3, 0.14, 0.24), 0.18);
    case "soft": return pick(Math.min(seed * 0.15, 0.012), _pClamp(seed * 0.6, 0.05, 0.09), 0.1);
    case "contrast": return pick(Math.min(seed * 0.15, 0.012), _pClamp(seed, 0.08, 0.16), 0.16);
    default: return pick(Math.min(seed * 0.25, 0.02), _pClamp(seed, 0.09, 0.16), 0.15);
  }
}

/** 移动文字色明度直到对每个背景达标, 或到明度边界 */
function _readable(l, c, h, backgrounds, target, mode) {
  const step = mode === "dark" ? 0.01 : -0.01;
  let lightness = l;
  for (;;) {
    const rgb = _tone(lightness, c, h);
    const contrast = Math.min(...backgrounds.map((bg) => _contrastRatio(rgb, bg)));
    const next = lightness + step;
    if (contrast >= target || next > 1 || next < 0) return { rgb, contrast };
    lightness = next;
  }
}

function _onColor(background, dark, light) {
  return _contrastRatio(dark, background) >= _contrastRatio(light, background) ? dark : light;
}

/** 种子色 -> 两种模式的 ZCode token 集 (移植自 zcode-canvas generatePalette) */
function _generateZcodeColors(spec) {
  if (!spec || !/^#[0-9a-f]{6}$/i.test(spec.seed || "")) return null;
  const variant = _PALETTE_VARIANTS.includes(spec.variant) ? spec.variant : "natural";
  const seed = _rgbToLch(_hexToRgb(spec.seed));
  const hue = seed.h;
  const { neutral, accent, status } = _chromas(variant, seed.c);
  const colors = { dark: {}, light: {} };

  for (const mode of ["dark", "light"]) {
    const t = _TONES[mode][variant === "oled" || variant === "contrast" ? variant : "base"];
    const targets = _TARGETS[variant === "contrast" ? "contrast" : "base"];
    const surface = (l) => _tone(l, l <= 0 || l >= 1 ? 0 : neutral, hue);
    const frame = surface(t.frame);
    const main = surface(t.main);
    const raised = surface(t.raised);
    const high = surface(t.high);
    const solid = [main, raised, frame, high];
    const darkInk = surface(_TONES.dark.base.frame);
    const lightInk = surface(0.985);
    const ink = mode === "dark" ? darkInk : lightInk;
    const fg = _readable(t.fg, neutral * 0.5, hue, solid, targets.fg, mode);
    const subtle = _readable(t.subtle, neutral * 0.8, hue, [main, raised], targets.subtle, mode);
    const subtlest = _readable(t.subtlest, neutral, hue, [main], targets.subtlest, mode);
    const brand = _readable(t.brand, accent, hue, [main, raised], targets.brand, mode);
    const primary = _readable(t.brand, accent, hue, [main, raised, ink], Math.max(targets.brand, 4.5), mode);

    const text = fg.rgb;
    const statusTone = (h) => _readable(mode === "dark" ? 0.72 : 0.55, status, h, [ink, main], 4.5, mode).rgb;
    const success = statusTone(150);
    const warning = statusTone(85);
    const destructive = statusTone(27);
    const hex = _rgbToHex;

    colors[mode] = {
      "background-win-alt": hex(frame),
      sidebar: hex(frame),
      background: hex(main),
      panel: hex(main),
      header: hex(main),
      card: hex(raised),
      input: hex(raised),
      popover: hex(raised),
      menu: hex(raised),
      toast: hex(raised),
      secondary: hex(high),
      "card-selected": hex(high),
      tag: hex(high),
      tooltip: hex(high),
      "menu-hover": hex(high),
      tab: hex(frame),
      "tab-active": hex(raised),
      border: _rgba(text, t.border),
      "border-hover": _rgba(text, t.borderHover),
      hover: _rgba(text, 0.06),
      surface: _rgba(text, 0.05),
      "surface-hover": _rgba(text, 0.1),
      selected: _rgba(brand.rgb, 0.16),
      foreground: hex(text),
      "foreground-subtle": hex(subtle.rgb),
      "foreground-subtlest": hex(subtlest.rgb),
      "foreground-inverse": hex(main),
      primary: hex(primary.rgb),
      "primary-foreground": hex(_onColor(primary.rgb, darkInk, lightInk)),
      brand: hex(brand.rgb),
      ring: hex(brand.rgb),
      accent: hex(_tone(t.accentSurface, accent * 0.45, hue)),
      success: hex(success),
      warning: hex(warning),
      destructive: hex(destructive),
    };
  }
  return colors;
}

// ================= ZCode token -> 端砚 CSS 变量 映射 =================

/** 图表色: 从强调色色相出发的 7 个等距色相, 低饱和 */
function _chartColors(accentLch, mode) {
  const out = {};
  const baseL = mode === "dark" ? 0.72 : 0.55;
  const baseC = Math.max(accentLch.c, 0.06);
  for (let i = 0; i < 7; i++) {
    out[`--chart-${i + 1}`] = _rgbToHex(_tone(baseL, baseC * 0.9, (accentLch.h + i * 45) % 360));
  }
  return out;
}

/** 把 generatePalette 的 ZCode token 集转换成端砚全套 CSS 变量 */
function generateInkstoneVars(spec) {
  const colors = _generateZcodeColors(spec);
  if (!colors) return null;
  const out = { dark: {}, light: {} };
  const seedLch = _rgbToLch(_hexToRgb(spec.seed));

  for (const mode of ["dark", "light"]) {
    const z = colors[mode];
    const v = {};
    // 表面
    v["--sidebar"] = z.sidebar;
    v["--window-background"] = z.sidebar;
    v["--background"] = z.background;
    v["--card"] = z.card;
    v["--popover"] = z.popover;
    v["--muted"] = z.surface;
    v["--secondary"] = z.secondary;
    v["--accent"] = z.hover;
    v["--accent-active"] = z["surface-hover"];
    // 文字
    v["--foreground"] = z.foreground;
    v["--foreground-hover"] = z.foreground;
    v["--muted-foreground"] = z["foreground-subtle"];
    v["--disabled-foreground"] = z["foreground-subtlest"];
    // 线与边框
    v["--border"] = z.border;
    v["--border-strong"] = z["border-hover"];
    v["--separator"] = z.border;
    v["--input"] = z.border;
    // 品牌与交互
    v["--primary"] = z.primary;
    v["--primary-foreground"] = z["primary-foreground"];
    v["--primary-hover"] = z.brand;
    v["--link"] = z.brand;
    v["--link-hover"] = z.ring;
    v["--link-active"] = z.primary;
    v["--ring"] = z.ring;
    v["--brand-mark"] = z.brand;
    // 选中态
    v["--selection"] = z.selected;
    v["--selection-foreground"] = z.brand;
    v["--selection-border"] = z.ring;
    v["--text-selection"] = z.selected;
    // 状态
    v["--error"] = z.destructive;
    v["--error-active"] = z.destructive;
    v["--error-surface"] = _rgba(_hexToRgb(z.destructive), 0.12);
    v["--error-border"] = _rgba(_hexToRgb(z.destructive), 0.45);
    v["--status-success-foreground"] = z.success;
    v["--status-success-surface"] = _rgba(_hexToRgb(z.success), 0.12);
    v["--status-success-border"] = _rgba(_hexToRgb(z.success), 0.45);
    v["--status-warning-foreground"] = z.warning;
    v["--status-warning-surface"] = _rgba(_hexToRgb(z.warning), 0.14);
    v["--status-warning-border"] = _rgba(_hexToRgb(z.warning), 0.45);
    v["--status-info-foreground"] = z.ring;
    v["--status-info-surface"] = _rgba(_hexToRgb(z.ring), 0.1);
    v["--status-info-border"] = _rgba(_hexToRgb(z.ring), 0.4);
    v["--status-unread"] = z.brand;
    // toast
    v["--toast"] = z["foreground-inverse"];
    v["--toast-foreground"] = z.foreground;
    v["--toast-error"] = z.destructive;
    v["--toast-warning"] = z.warning;
    v["--toast-success"] = z.success;
    v["--toast-info"] = z.ring;
    // 遮罩/阴影/选字
    v["--overlay"] = mode === "dark" ? "rgba(0, 0, 0, 0.6)" : "rgba(15, 20, 30, 0.35)";
    v["--shadow-color"] = mode === "dark" ? "#000000" : z["background-win-alt"];
    v["--text-selection"] = z.selected;
    // 分类徽章
    const brandRgb = _hexToRgb(z.brand);
    const warnRgb = _hexToRgb(z.warning);
    v["--category-scp-surface"] = _rgba(brandRgb, 0.13);
    v["--category-scp-foreground"] = z.brand;
    v["--category-scp-border"] = _rgba(brandRgb, 0.4);
    v["--category-skill-surface"] = _rgba(warnRgb, 0.13);
    v["--category-skill-foreground"] = z.warning;
    v["--category-skill-border"] = _rgba(warnRgb, 0.4);
    // 渐变
    v["--gradient-category-scp-avatar"] =
      `linear-gradient(135deg, ${z.brand}, color-mix(in srgb, ${z.brand} 50%, #ffffff))`;
    v["--gradient-paper-dots"] =
      `radial-gradient(circle, color-mix(in srgb, ${z.foreground} 5%, transparent) 1px, transparent 1.25px)`;
    // 图表
    Object.assign(v, _chartColors(seedLch, mode));
    // 侧栏主题系列 (跟随主映射, 供 .inkstone-appearance-sidebar 使用)
    v["--sidebar-theme-background"] = z.sidebar;
    v["--sidebar-theme-card"] = z.card;
    v["--sidebar-theme-overlay"] = v["--overlay"];
    v["--sidebar-theme-sidebar"] = z.sidebar;
    v["--sidebar-theme-sidebar-foreground"] = z.foreground;
    v["--sidebar-theme-sidebar-accent"] = z.hover;
    v["--sidebar-theme-sidebar-accent-foreground"] = z.foreground;
    v["--sidebar-theme-foreground"] = z.foreground;
    v["--sidebar-theme-muted-foreground"] = z["foreground-subtle"];
    v["--sidebar-theme-disabled-foreground"] = z["foreground-subtlest"];
    v["--sidebar-theme-popover"] = z.popover;
    v["--sidebar-theme-border"] = z.border;
    v["--sidebar-theme-border-strong"] = z["border-hover"];
    v["--sidebar-theme-separator"] = z.border;
    v["--sidebar-theme-primary"] = z.primary;
    v["--sidebar-theme-primary-foreground"] = z["primary-foreground"];
    v["--sidebar-theme-primary-hover"] = z.brand;
    v["--sidebar-theme-accent"] = z.hover;
    v["--sidebar-theme-accent-active"] = z["surface-hover"];
    v["--sidebar-theme-secondary"] = z.secondary;
    v["--sidebar-theme-muted"] = z.surface;
    v["--sidebar-theme-error"] = z.destructive;
    v["--sidebar-theme-error-active"] = z.destructive;
    v["--sidebar-theme-error-surface"] = v["--error-surface"];
    v["--sidebar-theme-error-border"] = v["--error-border"];
    v["--sidebar-theme-ring"] = z.ring;
    v["--sidebar-theme-brand-mark"] = z.brand;
    v["--sidebar-theme-status-warning-surface"] = v["--status-warning-surface"];
    v["--sidebar-theme-status-warning-foreground"] = z.warning;
    v["--sidebar-theme-status-warning-border"] = v["--status-warning-border"];
    v["--sidebar-theme-status-info-surface"] = v["--status-info-surface"];
    v["--sidebar-theme-status-info-foreground"] = z.ring;
    v["--sidebar-theme-status-info-border"] = v["--status-info-border"];

    out[mode] = v;
  }
  return out;
}
// 导出 (注入拼接场景下为同模块作用域引用; 独立加载时供测试工具使用)
// 注意: 必须位于 END 标记之前, 否则补丁剥离时会残留 export 行导致重复导出
export { generateInkstoneVars, _generateZcodeColors as generateZcodeColors };
// =====[/inkstone-skin-manager palette]=====
