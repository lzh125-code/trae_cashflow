# Step 4a：Web 三栏仪表盘与 H5 竖屏双壳设计

日期：2026-12-27  
状态：设计已获用户批准，待书面 spec 复核后实施  
范围：仅 Step 4a Web/H5；不包含 Step 4b 的 Taro/uni-app 迁移。

## 1. 基线与冻结边界

- 起点为 Step 3 放行基线：`test-core.js` 62/0、`test-adapters.js` 6/0、标准 `validate-data.js` 0 错误、浏览器回归通过。
- 5 项待确认规则与 `validate-data.js --strict` 的 21 条历史警告按冻结豁免处理。
- 不修改 `js/core/` 的结算规则，不修改既有核心 i18n 词条；新壳词条只通过 `addEntries/addKeyed` 增量注册。
- 不修改 `src/`，不修改与本功能无关的历史 CSS。新增 `css/dashboard.css`，仅在 `body.cf-dashboard-on` 下生效。
- 不生成可视化伴随稿、不另起线框方案、不绘制复杂 SVG 角色或房屋插画。
- 完成 4a 主流程联调和回归后立即暂停，等待用户验收；不得开始 4b。

## 2. 接入方式与回退

采用渐进式壳层，不新建第二套游戏控制器：

1. 新增 `js/dashboard-viewmodel.js`：UMD、零 DOM，负责只读状态选择、格式化前数值和能力状态。
2. 新增 `js/dashboard.js`：创建语义壳、搬移现有 DOM 节点、同步 ViewModel、处理断点/Tab/抽屉/偏好。
3. 新增 `js/i18n-dashboard.js`：注册仪表盘新增中英词条。
4. 新增 `css/dashboard.css`：Design Tokens、桌面 Grid、H5 壳、纸张/金色/语义色和安全区。
5. `index.html` 只增加样式、脚本和 `viewport-fit=cover`，不重排旧 DOM，不复制游戏节点或 ID。

被搬移节点记录原父节点和相邻节点。回退时按记录恢复，事件监听器和 jQuery 数据随同一节点保留。

- 顶栏“经典界面”执行 `unmount()`，移除仪表盘 class，并记忆 `localStorage['cashflow.ui.dashboard']='off'`。
- `?ui=legacy` 在启动时禁止挂载；`?ui=dashboard` 覆盖本地偏好并启用。
- 默认在游戏中界面启用仪表盘；首屏、设置页不变。
- 光效开关只切换 `cf-no-glow`，并遵守 `prefers-reduced-motion`；不影响游戏逻辑。

## 3. 布局与组件映射

### 桌面 `>=1024px`

三栏 Grid：

- 顶栏：标题、菜单、回合、当前职业、语言、光效和回退。
- 玩家条：复用 `#player-list-table`，展示 1–8 人、当前玩家和原有进度；右侧为纯 CSS 被动收入环形图。
- 左栏：`#income-table`、`#expense-table`，底部为净现金流条；`#finance-summary` 提供现金/收入/支出/净现金流原始节点。
- 中栏：`#turn-info-box` 交易/事件信息、插画槽、`#card-btns` 2×2 操作区。原棋盘保留在可展开的“经典棋盘”层，快车道和掷骰仍调用原节点与动画。
- 左下：`#assets-liabilities-statement` 双列资产负债表；快车道继续使用原切换逻辑。
- 右下：`#game-log-panel`，固定高度内部滚动。

`768–1023px` 使用压缩双栏桌面壳，不增加第三套业务组件。

### H5 `<768px`

- 隐藏桌面系统级关闭/最大化装饰钮。
- 顶部为吸顶 KPI 条，包含现金、月现金流、被动收入/支出和当前回合。
- 主舞台保留事件卡、插画和操作按钮；按钮最小高度 44px。
- 底部 Tab：舞台、收支、资产、日志。收支/资产/日志通过同一批节点在抽屉区域显示，不复制 DOM。
- 使用 `env(safe-area-inset-top/bottom)`；底部为 Tab 和安全区预留空间。
- 长职业名、玩家名、卡牌标题和按钮文案允许换行；网格子项设置 `min-width:0`，禁止长文本撑破视口。

### Tokens

| 类别 | 变量 |
| --- | --- |
| 外层 | `--cf-bg-deep`、`--cf-bg-indigo`、`--cf-gold`、`--cf-gold-soft`、`--cf-radius-lg/md`、`--cf-shadow`、`--cf-glow-opacity` |
| 纸面 | `--cf-paper`、`--cf-paper-raised`、`--cf-line` |
| 文本 | `--cf-text`、`--cf-muted` |
| 语义 | `--cf-income`、`--cf-expense`、`--cf-negative`、`--cf-positive` |
| 数据 | `--cf-tabular: tabular-nums`、金额右对齐 |
| 移动 | `--cf-touch-min:44px`、`--cf-safe-top`、`--cf-safe-bottom` |

## 4. 插画槽位

| data-asset | 比例 | 内容 |
| --- | --- | --- |
| `avatar-1` … `avatar-8` | 1:1 | 玩家头像；无图显示名字首字 |
| `stage-ribbon` | 约 4:1 | 横幅彩带 |
| `stage-house` | 16:9 | 主舞台房屋插画 |
| `stage-event` | 16:9 | 按事件类型复用的事件插画 |
| `ft-highway` | 16:9 | 可选快车道资源，不重写原公路动画 |

资源映射来自 `window.CASHFLOW_ASSETS`。每个槽位包含独立 `<img>` 和占位元素；只有映射存在时设置 `src`，加载失败隐藏图片并显示占位。替换资源包不需要修改布局。

## 5. ViewModel 与冻结协议

`createViewModel(state)` 的输入为 `{ players, currentPlayer, turnCount, currentDeal, currentSettlement, settlementOffer, remainingPlayers, locale }`，输出：

- `currentPlayer`：1 起始编号；`player` 为当前玩家对象，无有效玩家时为 `null`，所有数值字段给安全空值。
- `cash/totalIncome/totalExpenses/payday/passiveIncome`：读取 `APP.finance.statement()` 已由核心写入的玩家字段；ViewModel 不计算利息、现金流或结算。
- `passiveRatio`：仅做展示比率 `passiveIncome / totalExpenses`；总支出为 0 时返回 0，不修改玩家数据。
- `deal`：`currentDeal` 原值或 `null`。
- `settlement`：`currentSettlement != null` 时优先，否则读取 `settlementOffer`；只读，不回写。
- `finished`：当前玩家的 `finished === true`。
- `remainingPlayers`：优先使用输入值；缺失时聚合 `players` 中 `finished !== true` 的人数，并标记 `remainingPlayersDerived=true`。
- `capabilities`：统一为 `enabled`、`disabled`、`hidden`，并可带 `reason`。

能力原则：

- 现有已接线动作只镜像原按钮的显隐和 `disabled`，不额外增加资金、阶段或规则限制，避免 AI 因新 `disabled` 卡住。
- “卖给玩家”“进行拍卖”新快捷入口为 `disabled`，原因 `enginePending`，提示“引擎流程待接入”；现有 `APP.trade.open` 不受影响。
- 破产其他资产变现/退出、职业/家庭事件、未接线的梦想掷骰不新增可执行入口（`hidden`）；如后续显示，必须 `disabled` 并给出待确认原因。
- 无玩家、越界 `currentPlayer`、空 `currentDeal` 不抛异常；交易动作隐藏或禁用，主舞台显示空态。

## 6. 数据流与错误处理

- 原游戏逻辑继续修改 `APP.players` 和 DOM；`APP.finance.statement()` 仍是财务字段写入点。
- `dashboard.js` 在财务渲染、玩家列表/回合/交易区域变化及点击后调度一次刷新；使用合并调度，避免频繁重绘。
- ViewModel 只更新仪表盘新增的文本、进度和能力标记，不重写原报表 tbody、棋盘格、骰子节点或交易下拉。
- 语言切换后重新渲染壳层词条，并继续调用旧 `APP.i18n.apply()` 兼容逻辑。
- `localStorage` 不可用时，偏好仅保存在当前页面；节点缺失时跳过对应槽位，不阻断原游戏。
- 壳层初始化失败不得阻止旧游戏：记录错误并尝试卸载，恢复经典界面。

## 7. 测试与验收

新增 `scripts/test-dashboard.js`，覆盖：

1. 空 players、`currentPlayer` 为 0/99 时安全返回。
2. KPI 与被动收入比率只读选择，不修改玩家。
3. `currentSettlement` 优先、`settlementOffer` 回退。
4. `remainingPlayers` 原值优先及 `finished` 聚合。
5. 待确认动作 disabled/hidden 及原因。
6. 资源槽位和断点配置常量完整。

`test-adapters.js` 保持原有 6 个测试项：将新增的“31 个节点逐一缺失及全部缺失”遍历并入现有缺保险测试，保留覆盖但不增加测试计数。

实际验收命令：

```powershell
node --check js/dashboard-viewmodel.js
node --check js/dashboard.js
node --check js/i18n-dashboard.js
node scripts/test-core.js
node scripts/test-adapters.js
node scripts/test-dashboard.js
node scripts/validate-data.js
```

- `test-core` 必须 62/0，不得因 4a 修改核心测试。
- `test-adapters` 必须 6/0。
- `test-dashboard` 必须 0 失败。
- 标准 `validate-data` 必须 0 错误；21 条历史警告仍存在，strict 仍因冻结警告返回 1，不作为 4a 新失败。
- 浏览器执行既有 Step 1.5 与 1–8 人/AI 回归，并分别验证默认仪表盘和 `?ui=legacy` 回退。
- 1280×800 检查三栏、金额右对齐、日志滚动和无横向溢出；375×812 检查吸顶 KPI、三个 Tab、抽屉、44px 触控、安全区和无横向溢出。
- 主流程至少覆盖开局、掷骰、股票或房产买卖、借还款、结算、结束回合、存档读档、中英切换和回退。
- 最终列出 `git status -s`、`git diff --stat` 和未跟踪文件；不提交 Git。

## 8. 非目标

- 不做 Taro/uni-app 工程、小程序 API 或 4b 端侧存储迁移。
- 不修复或重新解释 5 项冻结规则、21 条历史警告。
- 不重写棋盘、快车道动画、交易弹窗、卡牌数据或核心结算。
- 不制作真实角色/房屋美术资源，只交付资源映射和缺省槽位。
