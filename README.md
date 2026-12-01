# YouTube 首页标签调控 v7

## 1. 致谢
感谢 **Claude**（Anthropic）参与这个模块的分析、编写与逐项核验；感谢 **[Maasea](https://github.com/Maasea/sgmodule)** 的 YouTube.Enhance，本模块的去广告判定规则来自它的开源脚本。

## 2. 模块订阅链接
在 Surge →「模块」→「安装新模块」中粘贴：

| 模块 | 订阅链接 |
| :--- | :--- |
| Youtube (Music) Enhance（Maasea） | `https://raw.githubusercontent.com/Maasea/sgmodule/master/YouTube.Enhance.sgmodule` |
| YouTube 自动简中双语字幕 | `https://raw.githubusercontent.com/Hey-sayiwanna/YouTube-Bilingual-Subtitles-Surge/main/YouTube.Bilingual.sgmodule` |
| YouTube 首页标签调控（本模块） | `https://raw.githubusercontent.com/Hey-sayiwanna/YouTube-ChipBar-Surge/main/YouTube-ChipBar.sgmodule` |

## 3. 三个模块怎么配合
**目的：同时做到去广告和双语字幕，并且起播尽量快。**

Surge 对同一个请求只执行一个同类脚本，所以三个模块要分工，靠模块列表里的顺序决定谁接管哪些请求。Surge 按列表从上到下生效，**越靠下优先级越高**。

推荐顺序（从上到下）：

1. **Youtube (Music) Enhance**：负责搜索、Shorts、侧边栏等其它页面的去广告，以及 YouTube Music。
2. **YouTube 自动简中双语字幕**：负责字幕翻译（`timedtext`），把原声字幕变成「原文 + 简体中文」双语。
3. **YouTube 首页标签调控（本模块，放最底部）**：接管首页和播放页：
   - 首页标签重排（New to you 第 2 位，可置顶 / 隐藏标签）；
   - 首页信息流、播放器、相关推荐去广告，开启后台播放与画中画；
   - 默认开启原声字幕（交给双语字幕模块翻译成双语）；
   - 起播加速：起播不经过 Maasea 的中转，精简起播只先要播放信息。

本模块放最底部，首页和播放页的请求就由它处理；字幕翻译仍由双语字幕模块处理，其它页面仍由 Enhance 处理，三者互不冲突。

## 4. 更新日志
- **v7**：起播请求脚本改用 webview 引擎，让精简起播的请求改动真正生效。
- **v6**：调试模式下新增「请求改动是否生效」测试，平时与 v5 相同。
- **v5**：新增调试模式下的精简起播诊断记录（排查用），平时与 v4 相同。
- **v4**：精简起播默认开启；修改请求后同步 Content-Length，提高兼容性。
- **v3**：新增「精简起播」：起播只先要播放信息，推荐列表和评论随后加载。
- **v2**：新增「起播加速」，起播不再经过 Maasea 中转；首页与播放页去广告、后台播放、画中画、默认开启字幕改为本地处理（JSC 引擎）。
- **v1.0.2**：修复标签重排偶发不生效；标签栏定位增加兜底；输出状态日志。
- **v1.0.1**：修复切换回 All 黑屏；New to you 默认排第 2 位。
- **v1.0.0**：首页标签重排、置顶 / 隐藏标签、仅保留核心标签。
