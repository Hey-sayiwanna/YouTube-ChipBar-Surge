# YouTube 首页标签调控（v1.0.2）

### 2026-11-30（v1.0.2 修复记录）
- **修复偶发不生效**：以前 Maasea 去广告那一步只要超时，整条首页响应就原样放行，标签顺序也跟着失效。现在 Maasea 最多等 6 秒，超时就跳过去广告，标签照样重排。
- **标签栏定位增加兜底**：固定路径找不到标签栏时（如 iPad 双列布局或 YouTube 调整外层结构），自动在整份响应里搜索；只认含 `New to you` 的首页标签栏，不会误改频道页等其他标签。
- **状态日志**：每次处理在 Surge 脚本日志输出一行，例如 `[YT-ChipBar v1.0.2] 标签栏=已重排 · Maasea=无改动 · 15ms`，偶发不生效时可直接看是哪一步没成。
- 正常情况下输出与 v1.0.1 逐字节一致；保留 `v1.0.1` 脚本供未更新模块的设备过渡，删除 `v1.0.0`。

### 2026-11-29（v1.0.1 修复记录）
- **彻底修复切换回 `All` 黑屏问题**：移除 `v1.0.0` 中冷启动强行替换首屏流与向 `All` 胶囊注入伪造 `f3` 端点的逻辑（iOS YouTube 客户端依赖冷启动先建立 `All` 未过滤基准数据源，并通过 `All` 无 `f3` 端点识别复位动作）。
- **100% 原字节切片无损重排 + 单脚本轻量化**：所有保留胶囊均原封不动复用原始 Protobuf 二进制字节切片（零内部重编码），移除了 `http-request` 脚本，仅保留单条 `http-response` 脚本，默认将 `New to you`（`全新推荐`）紧挨着固定在 `All` 右侧第 2 位，进出切换完全走 YouTube 原生状态机。

## 参数说明

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `NewToYou位置` | `second` | `second`（推荐）：`All` 排第 1，`New to you` 紧挨着排第 2；`first`：`New to you` 排第 1，`All` 排第 2（均保持 `All` 原生字节不注入伪端点）；`keep`：不改位置 |
| `仅保留核心标签` | `false` | 设为 `true` 时彻底清掉随机算法话题词，顶栏仅留 `All`、`New to you` 与置顶标签 |
| `置顶标签` | `Recently uploaded\|最新上传` | 排在 `All` 与 `New to you` 之后的固定标签关键词，填 `off` 关闭 |
| `隐藏标签` | `Watched\|已观看` | 屏蔽指定标签关键词，填 `off` 关闭 |
| `隐藏末尾反馈按钮` | `true` | 隐藏最右侧末尾的 `Send feedback` 按钮 |
| `隐藏左侧探索图标` | `false` | 设为 `true` 可隐藏顶栏最左侧指南针图标 |
| `透传Maasea去广告` | `true` | 自动缓存并链式调用 [Maasea YouTube.Enhance.sgmodule](https://github.com/Maasea/sgmodule/blob/master/YouTube.Enhance.sgmodule) 处理首页去广告 |
