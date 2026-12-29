# Step 3–4a 聊天交接纪要

日期：2026-12-27  
读者：后续开发、测试与验收人员  
范围：CashFlowJs 核心/适配层治理、Step 4a Web/H5 仪表盘；不包含 Step 4b。

> 本文将本轮聊天整理为可公开交接的工程纪要，保留用户要求、关键决策、实施结果和验收证据。它不是系统提示、内部推理或工具原始日志的逐字转储。

## 1. 用户要求与决策时间线

### 阶段一：核心与适配层治理

用户要求分批清理 CashFlowJs 的 P0/P1/P2 项与 Step 4 前置门禁，重点包括：

- `options.js` / `options_2.js` 空节点保护，设置项与模式指示器一致。
- 统一 `APP.scenario` 与 `jobTitle` 契约。
- 修复 `currentDeal` 布尔误判、金币卖出字段、`buyCoin()` 重复持仓判断。
- 为 `nextTurn()` 跳回合增加迭代保护，修正资产行显隐。
- 核对金额取整、AI 决策、存读档、快车道、i18n 与日志。
- 增加核心/适配层回归测试和数据校验。
- 5 项待确认规则与 21 条历史数据警告冻结豁免，不在未确认前改写核心规则。

形成的基线：`test-core` 62 通过/0 失败，`test-adapters` 6 通过/0 失败，标准 `validate-data` 0 错误，浏览器回归通过。

### 阶段二：严格拆分 Step 4a 与 Step 4b

用户明确要求：

> Step 4a 完成主流程联调与回归后立即暂停，提交验收后再进 4b；Step 4b 仅在 4a 协议稳定且验收通过后迁移。

因此本轮只实施 Web/H5，不创建 Taro/uni-app 工程，不做小程序端侧存储迁移。

### 阶段三：Step 4a 视觉、结构与协议锁定

用户锁定的关键要求：

- 桌面 `>=1024px` 使用三栏仪表盘；`768–1023px` 使用压缩双栏。
- H5 `<768px` 使用吸顶 KPI、主舞台和底部 Tab/抽屉，按钮最小触控高度 44px。
- 深紫靛蓝渐变、金色描边、暖米纸卡片；正值绿、支出/负债/负值红。
- 金额和比率使用 `font-variant-numeric: tabular-nums` 并右对齐。
- 头像、彩带、房屋与事件插画使用独立资源槽；缺图回退，不手写复杂 SVG 冒充美术资源。
- UI 只消费核心状态和 i18n，不重算利息、折旧、现金流或结算。
- 未闭环动作显式置灰或隐藏，不伪造交互。
- 保留一键回退；完成后先提供指定视口截图和门禁退出码，再暂停等验收。

## 2. 架构与实现决策

采用“渐进式壳层”，没有建立第二套游戏控制器：

1. 仪表盘挂载时只搬移既有 DOM 节点，保留原事件、jQuery 数据和游戏 ID。
2. 每个被搬移节点记录原位置；卸载时反向恢复。
3. 顶栏“经典界面”一键卸载，页面显示“仪表盘”恢复按钮。
4. `?ui=legacy` 强制经典界面；`?ui=dashboard` 强制仪表盘。
5. 本地偏好键为 `cashflow.ui.dashboard`；光效偏好为 `cashflow.ui.glow`。
6. 首屏和设置页保持原样，进入有效游戏后才挂载仪表盘。
7. 单人局补充 AI 时玩家数组可能短暂为空；壳层只在设置页可见且无玩家时卸载，避免开局竞态。

详细设计见 `docs/superpowers/specs/2026-12-27-step4a-dashboard-design.md`。

## 3. 主要文件

| 文件 | 职责 |
| --- | --- |
| `css/dashboard.css` | Design Tokens、桌面三栏/双栏、H5 吸顶 KPI、Tab/抽屉、安全区和减弱动效 |
| `js/dashboard-viewmodel.js` | UMD、零 DOM、只读 ViewModel；不重算核心财务规则 |
| `js/dashboard.js` | 壳层挂载/卸载、DOM 原位恢复、资源槽、能力状态、Tab 与偏好 |
| `js/i18n-dashboard.js` | 仅增量注册仪表盘中英词条 |
| `scripts/test-dashboard.js` | ViewModel 最小回归 |
| `scripts/test-core.js` | 核心引擎回归 |
| `scripts/test-adapters.js` | 适配层回归 |
| `scripts/validate-data.js` | 牌库、快车道、i18n 与结构校验 |
| `index.html` | 增加 `viewport-fit=cover`、核心/壳层脚本和 dashboard 样式入口 |

核心接口与存档说明见 `docs/core_adapter_interface.md`；历史警告分诊见 `docs/data_warning_tickets.md`。

## 4. 跨层状态与按钮能力

ViewModel 的输入协议：

```text
players, currentPlayer, turnCount, currentDeal,
currentSettlement, settlementOffer, remainingPlayers, locale
```

约定：

- 财务字段读取核心/适配层已经写入的玩家状态。
- `passiveRatio` 仅用于展示 `passiveIncome / totalExpenses`；总支出为 0 时展示 0。
- `currentSettlement != null` 时优先，否则回退 `settlementOffer`。
- `remainingPlayers` 原值优先；缺失时按 `finished !== true` 聚合并标记 `remainingPlayersDerived`。
- 无玩家、越界 `currentPlayer`、空交易均安全返回。

按钮处理：

- 原已接线按钮只镜像原显隐和 `disabled`，不新增资金或阶段限制。
- 新“卖给玩家”“进行拍卖”快捷入口为 `disabled`，原因是 `enginePending`。
- 未接线的破产其他变现、职业/家庭和梦想新入口不伪造为可用功能。
- `APP.trade.open` 继续使用现有交易流程。

## 5. 验收证据

最终门禁结果：

| 命令/检查 | 退出码 | 结果 |
| --- | ---: | --- |
| 新增 JS `node --check` | 0 | 语法通过 |
| `node scripts/test-core.js` | 0 | 62 通过，0 失败 |
| `node scripts/test-adapters.js` | 0 | 6 通过，0 失败 |
| `node scripts/test-dashboard.js` | 0 | 6 通过，0 失败 |
| `node scripts/validate-data.js` | 0 | 0 结构性错误，21 条历史警告保留 |
| Step 1.5 浏览器主流程 | 0 | 开局、掷骰、交易、借还款、结算、存读档等通过 |
| 1–8 人/AI 浏览器回归 | 0 | 通过 |
| 1280×800 / 375×812 UI 回归 | 0 | 通过 |

浏览器回归脚本显式等待 `APP.dashboard.isMounted()`，不是只验证经典回退界面。

### 1280×800 桌面

![桌面仪表盘](../../temp/desktop-1280x800.png)

- 三栏实际宽度约为 `324 / 572 / 305px`。
- 页面横向宽度为 1280，无横向溢出。
- 金额和 KPI 为右对齐、`tabular-nums`。
- 收支、舞台和日志在各自面板内滚动。

### 375×812 H5

![H5 仪表盘](../../temp/h5-375x812.png)

- 页面横向宽度为 375，无横向溢出。
- 收支、资产、日志抽屉内容宽度为 373/373，无内部横向裁切。
- 吸顶 KPI 顶部位置为 0。
- 可见操作按钮最小高度为 44px。
- 已设置 `viewport-fit=cover` 和 `env(safe-area-inset-top/bottom)`；无头浏览器安全区值为 0，不能替代刘海真机验收。

另已验证中英切换、经典界面卸载/恢复和 `?ui=legacy`。

## 6. 冻结项与后续工作

- 5 项待确认规则继续冻结，不由 UI 层自行解释。
- `validate-data --strict` 的 21 条历史警告继续豁免；清理前先按工单确认语义。
- 当前没有以联调缺口为由修改核心结算规则。
- Step 4a 当前处于验收节点；验收前不进入 Step 4b。
- 后续若做 Taro/uni-app，应复用同一份核心引擎与协议，端侧存储和平台适配另立任务。

## 7. 本地复验

在项目根目录执行：

```powershell
node --check js/dashboard-viewmodel.js
node --check js/dashboard.js
node --check js/i18n-dashboard.js
node scripts/test-core.js
node scripts/test-adapters.js
node scripts/test-dashboard.js
node scripts/validate-data.js
```

标准数据校验允许 21 条已冻结历史警告，但必须保持 0 错误。若需严格模式，可使用 `npm run validate:strict`；其因冻结警告返回非零是既有预期，不属于本轮新增失败。
