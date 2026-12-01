# YouTube 首页标签调控 v7

## 一、致谢

- 感谢 **Claude**（Anthropic）参与这个模块的分析、编写与逐项核验。
- 感谢 **[Maasea](https://github.com/Maasea/sgmodule)** 的 YouTube.Enhance，本模块的去广告判定规则来自它的开源脚本。

## 二、模块订阅链接

在 Surge →「模块」→「安装新模块」中粘贴：

Youtube (Music) Enhance（Maasea）：

```text
https://raw.githubusercontent.com/Maasea/sgmodule/master/YouTube.Enhance.sgmodule
```

YouTube 自动简中双语字幕：

```text
https://raw.githubusercontent.com/Hey-sayiwanna/YouTube-Bilingual-Subtitles-Surge/main/YouTube.Bilingual.sgmodule
```

YouTube 首页标签调控（本模块）：

```text
https://raw.githubusercontent.com/Hey-sayiwanna/YouTube-ChipBar-Surge/main/YouTube-ChipBar.sgmodule
```

## 三、三个模块怎么配合

**目的：同时做到去广告和双语字幕，并且起播尽量快。**

Surge 对同一个请求只执行一个同类脚本，所以三个模块要分工，靠模块列表里的顺序决定谁接管哪些请求。

> [!TIP]
> Surge 按列表从上到下生效，**越靠下优先级越高**。

三个模块同时使用时，请在 Surge 中保持以下顺序：

```text
Youtube (Music) Enhance（Maasea，最上方）
↓
YouTube 自动简中双语字幕
↓
YouTube 首页标签调控（本模块，最下方）
```

| 模块 | 负责什么 |
| --- | --- |
| Youtube (Music) Enhance | 搜索、Shorts、侧边栏等其它页面的去广告，以及 YouTube Music。 |
| YouTube 自动简中双语字幕 | 字幕翻译（`timedtext`），把原声字幕变成「原文 + 简体中文」双语。 |
| YouTube 首页标签调控 | 接管首页和播放页：<br>· 首页标签重排（New to you 第 2 位，可置顶 / 隐藏标签）<br>· 首页信息流、播放器、相关推荐去广告，开启后台播放与画中画<br>· 默认开启原声字幕（交给双语字幕模块翻译成双语）<br>· 起播加速：起播不经过 Maasea 的中转，精简起播只先要播放信息 |

本模块放最下方，首页和播放页的请求就由它处理；字幕翻译仍由双语字幕模块处理，其它页面仍由 Enhance 处理，三者互不冲突。

## 四、更新日志

### v7 · 2026-12-01

- 起播请求脚本改用 webview 引擎，让精简起播的请求改动真正生效。
- 结论是：Surge 只在 webview 引擎下才接受请求脚本的改动。

### v6 · 2026-12-01

- 调试模式下新增「请求改动是否生效」测试，平时与 v5 相同。

### v5 · 2026-12-01

- 新增调试模式下的精简起播诊断记录（排查用），平时与 v4 相同。

### v4 · 2026-12-01

- 精简起播默认开启；修改请求后同步 Content-Length，提高兼容性。

### v3 · 2026-11-30

- 新增「精简起播」：起播只先要播放信息，推荐列表和评论随后加载。

### v2 · 2026-11-30

- 新增「起播加速」，起播不再经过 Maasea 中转。
- 首页与播放页去广告、后台播放、画中画、默认开启字幕改为本地处理（JSC 引擎）。

### v1.0.2 · 2026-11-30

- 修复标签重排偶发不生效；标签栏定位增加兜底；输出状态日志。

### v1.0.1 · 2026-11-30

- 修复切换回 All 黑屏；New to you 默认排第 2 位。

### v1.0.0 · 2026-11-30

- 首页标签重排、置顶 / 隐藏标签、仅保留核心标签。
