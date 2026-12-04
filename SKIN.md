# 皮肤制作指南

## 文件格式

一个皮肤 = 皮肤目录(默认 `%APPDATA%\inkstone-desktop\skins\`)里的一个 JSON 文件:

```json
{
  "name": "我的皮肤",
  "description": "一句话描述",
  "base": "both",
  "vars": {
    "--background": "#131316",
    "--foreground": "#e6e3ec",
    "--primary": "#8a76b8"
  }
}
```

字段说明:

| 字段 | 必填 | 说明 |
|---|---|---|
| `name` | 建议 | 显示名(实际切换用文件名) |
| `base` | 可选 | `both`(默认) / `light` / `dark`; palette 生效时两种模式变量都会注入 |
| `vars` | 必须* | CSS 变量 → 值; 支持 `vars.dark` / `vars.light` 分模式细化 |
| `palette` | 可选 | 智能配色: `{"seed": "#5eead4", "variant": "natural"}`, 一个种子色生成全部 99 个变量(dark+light); variant: natural/vivid/soft/oled/contrast; vars 在其之上覆盖 |
| `wallpaper` | 可选 | 壁纸: `{"image": "backgrounds/x.jpg", "fit": "cover", "position": "center", "blur": 0, "dim": 0.35, "scale": 1, "saturate": 1, "brightness": 1, "contrast": 1, "grayscale": 0, "overlay": null}` |
| `glass` | 可选 | 分区毛玻璃: `{"opacity": 0.6, "blur": 16, "regions": {"frame": {"opacity": 0.5}, "main": {}, "input": {"opacity": 0.9}}}`; frame=窗口+侧栏(不 blur), main=主区, input=聊天输入框 |

\* `palette` 与 `vars` 至少有一个。

### 层级与顺序

`palette`(底) → `vars`(覆盖 palette) → `glass`(把面板变量转半透明 + backdrop blur) → `wallpaper`(body::before 壁纸层, 玻璃面板后面透出)。
旧字段 `background`/`backgroundDim` 等价于 `wallpaper.image`/`wallpaper.dim`, 仍兼容;
旧 `panelOpacity` 等价于 `glass.opacity`。

### glass 调参

- `opacity` 是总体: 1=不透明(看不到壁纸), 0.6 左右玻璃感明显, 0.3 以下壁纸很抢眼
- `blur` 只作用于主区和输入框(侧栏不 blur, 避免 backdrop 层叠问题, 同 zcode-canvas)
- `regions.frame/main/input.opacity` 可单独覆盖; 卡片/输入框会自动保持比主区更实
  (raised 公式), 保证文字可读
| `background` | 可选 | 背景图片路径: 相对 skins 目录(如 `backgrounds/bg.jpg`)或绝对路径; 支持 png/jpg/jpeg/webp/gif/bmp/svg, 转 data URI 注入(绕过 CSP 的 file:// 限制) |
| `backgroundDim` | 可选 | 背景压暗程度 0~0.9(默认 0.35), 在图上叠一层黑色遮罩保证文字可读 |
| `panelOpacity` | 可选 | 内容面板不透明度 0.05~1(默认 0.88); 越低背景图越明显、文字对比度越低 |

### 背景图调参经验 (loader v2)

三个旋钮: `background`(图) / `backgroundDim`(压暗) / `panelOpacity`(面板透明度)。
改完保存约 2 秒自动生效, 可实时试。

- **图看不见?** 降低 `panelOpacity`(0.3 左右图很明显) 或降低 `backgroundDim`
- **文字看不清?** 升高两者。经验: 亮色图(大片白雾)配 `dim≈0.35 + po≈0.3`;
  整体暗的图配 `dim≈0.1 + po≈0.5`
- 侧栏默认不透底(端砚侧栏色变量不受面板透明化影响), 效果类似微信: 实色侧栏 + 背景图聊天区
- 面板透明化只作用于 vars 里提供了的面板变量(--background/--card/--sidebar 等 9 个)
- 想做毛玻璃/局部透明等高级效果, 在同名 `.css` 里自己写规则

可选同名 `.css` 文件(如 `我的皮肤.css`)会被追加注入, 适合放渐变背景、
圆角微调等规则。图片建议用 data URI(file:// 可能被页面 CSP 拦截)。

## 生效方式

- 编辑 `active-skin.json` 切换皮肤, 约 2 秒自动生效(2 秒轮询检测)
- 编辑皮肤 JSON 同样 2 秒内生效, 无需重启端砚
- `base: "light"` 只在端砚内置浅色模式生效, `dark` 同理, `both` 始终生效

## 核心变量速查

端砚的全部 UI 颜色都来自 CSS 变量(共 166 个)。完整清单(带内置浅色/暗色
的原始值)见 `skins/vars-reference.json`。最常用的:

### 基础面
| 变量 | 作用 |
|---|---|
| `--background` | 主背景 |
| `--window-background` | 窗口底色(标题栏区域) |
| `--card` / `--popover` | 卡片 / 弹出层 |
| `--muted` / `--secondary` / `--accent` | 次级面板、悬停底色 |
| `--sidebar` | 左侧栏 |
| `--overlay` | 遮罩层 |

### 文字与线条
| 变量 | 作用 |
|---|---|
| `--foreground` / `--foreground-hover` | 主文字 / 悬停 |
| `--muted-foreground` / `--disabled-foreground` | 次级 / 禁用文字 |
| `--border` / `--border-strong` / `--separator` | 边框与分隔线 |

### 品牌与交互
| 变量 | 作用 |
|---|---|
| `--primary` / `--primary-foreground` / `--primary-hover` | 主按钮 |
| `--link` / `--link-hover` / `--link-active` | 链接 |
| `--ring` | 聚焦光环 |
| `--brand-mark` | 品牌 Logo 标记 |
| `--selection` / `--selection-foreground` / `--selection-border` / `--text-selection` | 选中态 |
| `--input` | 输入框边框 |

### 状态色
`--error(-active/-surface/-border)`、`--status-warning-*`、
`--status-success-*`、`--status-info-*`、`--status-unread`、
`--toast(-foreground/-error/-warning/-success/-info)`

### 图表与分类
`--chart-1` ~ `--chart-7`、`--category-scp-*`(科研分类)、
`--category-skill-*`(技能分类)、`--gradient-category-scp-avatar`、
`--gradient-paper-dots`

### 侧栏独立主题
`--sidebar-theme-*` 系列(与基础变量成对, 用于侧栏主题预览卡)

### 其他可玩项(非颜色)
`--radius-xs`~`--radius-4xl`(圆角)、`--font-sans/serif/mono`(字体)、
`--font-size-*`(字号)、`--duration-*`(动效时长)、`--shadow-*`(阴影)、
`--control-height-*`(控件高度)

## 快速起步模板

只改 4 个变量就能有明显观感(其余保持内置):

```json
{
  "name": "极简示范",
  "vars": {
    "--background": "#0f0f10",
    "--card": "#17171a",
    "--primary": "#e0b062",
    "--primary-foreground": "#0f0f10"
  }
}
```

## 配色建议

- 深色皮肤务必同时调 `--shadow-color`(改深) 和 `--overlay`(加深透明度)
- `--window-background` 影响标题栏, 与 `--sidebar` 保持同色系更协调
- 图表色 `--chart-*` 建议 7 个都给, 避免默认蓝色突兀
- 参考现成皮肤: `玄墨.json`(暗) / `青瓷.json`(浅) 的完整变量覆盖方式
