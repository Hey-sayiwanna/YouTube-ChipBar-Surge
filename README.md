# YouTube 首页标签调控 & 默认 New to you（Surge 模块 v1.0.0）

基于对 iOS YouTube 客户端（`youtubei/v1/browse` 二进制 Protobuf）的抓包逆向构建，专用于解决 YouTube 首页信息茧房与顶栏标签乱序问题，并与 [Maasea/sgmodule](https://github.com/Maasea/sgmodule/blob/master/YouTube.Enhance.sgmodule) 的 `Youtube (Music) Enhance` 去广告模块无缝共存。

## 一、两种安装方式

### 方式 A：iPhone / iPad 直接本地导入（无需电脑、免推 GitHub）
1. 解压压缩包，进入 `本地iCloud直装版/` 文件夹。
2. 将里面的 **`YouTube-ChipBar-Local.sgmodule`** 和 **`youtube-chipbar.v1.0.0.js`** 两个文件一起复制到「文件 App → iCloud 云盘 → Surge」根目录。
3. 打开 Surge → **模块** → **安装本地模块** → 选择 `YouTube-ChipBar-Local.sgmodule` 启用。
4. 在「已安装的模块」列表中，长按拖动 **`YouTube 首页标签调控 & 默认 New to you`** 到 **`Youtube (Music) Enhance` 的上方**。

### 方式 B：Mac 双击一键推送到你的 GitHub 生成永久订阅链接
1. 在 Mac 上双击运行 **`一键推送到GitHub生成订阅链接.command`**（若提示权限，在终端执行一次 `chmod +x` 或右键打开）。
2. 脚本会自动在 `Hey-sayiwanna` 账号下创建/更新公开仓库 `YouTube-ChipBar-Surge`，并将生成的 Raw 订阅链接自动复制到剪贴板：
   `https://raw.githubusercontent.com/Hey-sayiwanna/YouTube-ChipBar-Surge/main/YouTube-ChipBar.sgmodule`
3. 在 Surge → **模块** → **安装新模块** 中粘贴该链接，同样将其排在 **`Youtube (Music) Enhance` 上方**即可。

## 二、模块可视化参数说明（Surge 模块内点「配置参数」即可随时改）

| 参数名 | 默认值 | 可选值与作用说明 |
| :--- | :--- | :--- |
| `NewToYou位置` | `first` | `first`：把 `New to you`（中文为 `全新推荐`）放到**第 1 位**并与 `All`（`全部`）互换位置；`second`：`All` 排第 1，`New to you` 紧挨着排第 2；`keep`：不改位置 |
| `默认进入NewToYou` | `true` | `true`：冷启动打开 YouTube 首页时自动拉取并切换为 `New to you` 视频流、高亮选中 `New to you` 胶囊（约增加 0.2s 首屏请求，点击 `All` 可随时切回全量流）；若只想改胶囊顺序不想自动切流，改为 `false` 即可 |
| `仅保留核心标签` | `false` | `true`：彻底隐藏中间随机刷出的算法话题（如 `Mukbang`、`News` 等），顶栏只留 `New to you`、`All` 和你指定的置顶标签 |
| `置顶标签` | `Recently uploaded\|最新上传` | 紧随 `New to you` 与 `All` 之后固定排列的标签关键词，多个词用竖线 `\|` 分隔，填 `off` 关闭 |
| `隐藏标签` | `Watched\|已观看` | 需要屏蔽的标签关键词，多个词用竖线 `\|` 分隔，填 `off` 关闭 |
| `隐藏末尾反馈按钮` | `true` | 隐藏滑到最右侧末尾的 `Send feedback`（发送反馈）按钮 |
| `隐藏左侧探索图标` | `false` | 设为 `true` 可一并隐藏顶栏最左侧的指南针探索按钮与竖线分隔符 |
| `透传Maasea去广告` | `true` | 自动缓存并链式调用 [Maasea youtube.response.js](https://github.com/Maasea/sgmodule/blob/master/YouTube.Enhance.sgmodule) 处理 `browse` 首页去广告，同时内置去广告空壳与重复分割线清理 |

## 三、工作原理与为什么必须排在 Maasea 上方

根据 [Surge 官方 HTTP Response Script 文档](https://manual.nssurge.com/scripting/http-response.html)，同一个 URL 响应最多只会执行配置列表中**第一个匹配到的 `http-response` 脚本**。
- 本模块将正则严格收窄至 `^https://youtubei.googleapis.com/youtubei/v1/browse(\?.*)?$`，因此视频播放页（`player` / `next`）、搜索页（`search`）、Shorts（`reel_watch_sequence`）与底栏精简（`guide`）依然 100% 由 `Youtube (Music) Enhance` 直接处理。
- 在唯一的交集接口 `browse` 上，本模块排在上方接管后，会先自动调用缓存的 Maasea `youtube.response.js` 完成首页信息流去广告，再以零拷贝切片方式修改 `FeedFilterChipBarRenderer`（字段号 `213380311`），完全避开 2.94MB 的 `FrameworkUpdates` 模板区解析，兼顾零漏广告与毫秒级响应。
