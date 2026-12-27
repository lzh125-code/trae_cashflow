# Cashflow 跨端改版与核心抽离方案

> 本文档为只读分析与架构规划产物，旨在指导 CashFlowJs 从紧耦合 Web DOM/jQuery 的单体结构平滑演进为「零 DOM/jQuery 纯逻辑核心引擎 + 多端适配层（Web / 移动端 / 小程序等）」，并确立双工具（Trae + DeepSeek 与 Antigravity）并行开发的文件所有权、存档/精度兼容红线与阶段验收标准。
>
> **模块格式与无打包器构建边界（前置约定）**：项目当前为 `<script>` 直出、无打包器（Webpack/Vite）环境，而 `js/core/**` 需同时支持**浏览器 `<script>` 直接加载**与**纯 Node.js 环境加载测试**。因此 `js/core/**` 统一采用 **UMD（兼容 CommonJS `module.exports` 与浏览器全局命名空间如 `root.CASHFLOW_CORE`）**；若后续引入原生 ESM（`<script type="module">`），需同步在 `package.json` 或 `.mjs` 边界明确声明，严禁出现“浏览器缺 `require`/`module` 或 Node 缺 `window`”的不可运行代码。

---

## 1. 现有架构与全局状态依赖

### 1.1 脚本加载与全局命名空间
[index.html](file:///d:/trae_cashflow/index.html) 通过传统 `<script>` 标签按顺序挂载全局对象，无模块打包器（ESM/CommonJS）：
1. `src/jquery-3.4.1.js`（全局 `$` / `jQuery`）
2. `js/index.js` → 定义全局 `APP`、`save()`、`load()`、`deleteSave()`
3. `js/fasttrack.js` → 定义全局 `FASTTRACK`
4. `js/cards.js` → 挂载 `APP.cards`（`smallDeal`、`bigDeal`、`offer`、`doodad`）
5. `js/options.js` → 定义全局 `OPTIONS`
6. `js/display.js` → 挂载 `APP.display`
7. `js/board.js` → 挂载 `APP.board`
8. `js/i18n.js` → 挂载 `APP.i18n`（IIFE）
9. `js/i18n-fasttrack.js`、`js/i18n-cards.js`、`js/i18n-game.js` → 调用 `APP.i18n.add(...)` 注册词条

### 1.2 核心全局状态与耦合点清单

#### (1) `APP`（[js/index.js](file:///d:/trae_cashflow/js/index.js)）
- **状态字段**：
  - `APP.players`（玩家对象数组，由 `new APP.scenario(APP.scenarioChoices[idx])` 构造）
  - `APP.pCount`、`APP.remainingPlayers`、`APP.turnCount`、`APP.currentPlayer`（1-indexed）
  - `APP.saveKey`、`APP.currentDeal`、`APP.currentDoodad`、`APP.currentOffer`（在回合抽卡时动态挂载）
  - `APP.dreamPhase`（`dreamPhaseOn`、`dreamArrPos`、`dreams`、`dreamCosts`、`dreamDescriptions`）
  - `APP.trade`（`pending` 交易状态）、`APP.ai`（`pendingShares`、`lastAction`、`tickTimer`）
- **DOM / jQuery 耦合点**：
  - `APP.name()`、`APP.initGame()`、`APP.setup()` 直接读写表单元素（`#player-number`、`#player{i}name`、`#job-input-player{i}`、`#color-input-player{i}`、`#ai-player{i}`）并向 `#player-list-table` 插入 HTML。
  - `APP.movePlayer()`、`APP.animateDice()`、`APP.nextTurn()`、`APP.finishTurn()`、`APP.checkBankruptcy()`、`APP.loadCard()` 混合了状态流转与大量 `$("#...").show()/hide()`、`document.getElementById(...).innerHTML`、定时器动画。
  - `APP.finance`（[js/index.js#L1120](file:///d:/trae_cashflow/js/index.js#L1120)）：`statement()` 同时承担「财务数据重算」与「全量报表 DOM 渲染 + 触发快车道/破产卡片切换」；`buyStock()`、`repayLoan()`、`pay()`、`takeOutLoan()` 等直接从 DOM `<input>` 取值并写回 UI。
  - `APP.ai`（[js/index.js#L3070-L3291](file:///d:/trae_cashflow/js/index.js#L3070-L3291)）：每 500ms 轮询 `$("#...").is(":visible")` 并模拟 `.click()`，完全依赖 DOM 可见性驱动决策。
  - `APP.toast()`、`APP.showTurnBanner()`、`APP.log()`、`APP.applyResponsiveLayout()`、`APP.tutorial`、`APP.trade` 直接操作特定 DOM 容器。
  - 新开局依赖 `window.location.reload(false)` 重置内存状态。

#### (2) `FASTTRACK`（[js/fasttrack.js](file:///d:/trae_cashflow/js/fasttrack.js)）
- **状态依赖**：直接读写 `APP.players[APP.currentPlayerArrPos()]`、`APP.currentPlayer`、`APP.loadCard(currentPosition)`，内部维护快车道 40 格棋盘数据 `FASTTRACK.square`（`square1` ~ `square40`）与 `FASTTRACK.dreamScenarios`。
- **DOM / jQuery 耦合点**：
  - `FASTTRACK.init()`、`movePlayer()`、`finishMove()`、`printSquares()`、`opportunity()`、`doodad()`、`dream()`、`finishTurn()`、`winGame()` 直接操作 `#tokenSection2-*`、`#player{i}-piece`、`$("#...").show()/hide()`、`document.getElementById(...)` 以及 `window.location.reload(false)`。
  - 快车道结算（`cashFlowDay`、`winPay`、`payday` 经过 `10 / 18 / 30 / 38` 格）与动画/DOM 更新交织在同一函数中。

#### (3) `OPTIONS`（[js/options.js](file:///d:/trae_cashflow/js/options.js)）
- **严重耦合**：对象初始化时即执行 `document.getElementById(...)` 和 `document.querySelectorAll("input[type=checkbox]")` 缓存 DOM 节点引用。
- **破坏性状态变更**：`OPTIONS.setup()` 根据复选框状态直接对 `APP.cards.smallDeal`、`APP.cards.bigDeal`、`APP.cards.offer` 执行 `delete` 操作；在无页面刷新（如跨端 SPA / 小程序重开一局）时会导致牌库永久残缺。
- **DOM 依赖**：`checkState()`、`defaultOptions()`、`selectGameMode()` 直接读写 checkbox 的 `.checked`、slider 的 `.value` 以及 `#custom-game-indicator` 的 `innerText` / `dataset.mode`。

#### (4) `APP.display`、`APP.board` 与 `APP.i18n`
- `APP.display`（[js/display.js](file:///d:/trae_cashflow/js/display.js)）与 `APP.board`（[js/board.js](file:///d:/trae_cashflow/js/board.js)）：纯 Web 视图层（棋子 SVG/CSS、资产负债表 HTML 拼装、加减股数表单、数字千分位格式化 `numWithCommas`）。注意 `APP.finance` 与 `FASTTRACK` 反向调用了 `APP.display.numWithCommas`、`APP.display.clearCards()`、`APP.display.clearBtns()` 等方法。
- `APP.i18n`（[js/i18n.js](file:///d:/trae_cashflow/js/i18n.js)）：基于 `document.createTreeWalker` 扫描文本节点、拦截属性与 `window.alert/confirm/prompt` 的运行时 DOM 翻译器；同时 `index.js` / `fasttrack.js` / `index.html` 中新增的中文提示（Toast、Log、TurnBanner、Trade、Tutorial、AI 对手）尚未纳入 `APP.i18n` 词典。

---

## 2. 文件所有权与并行防冲突规则

为避免 Trae（+ DeepSeek）与 Antigravity 并行修改同一文件产生合并冲突或状态撕裂，严格按阶段与目录执行以下所有权划分：

| 角色 | 负责范围（可创建 / 修改） | 严禁修改（Read-Only） |
| :--- | :--- | :--- |
| **Trae + DeepSeek（Step 1.5 止血 / Step 2 核心抽离与适配）** | Step 1.5：对 `js/index.js`、`js/fasttrack.js`、`js/options.js` 做最小止血补丁<br>Step 2：编写 `js/core/**`（如 `js/core/constants.js`、`js/core/finance.js` 等）及薄适配层（`js/adapters/**`、`js/display.js`、`js/board.js`、`index.html`、`css/**`） | 严禁跳过接口契约直接改动 `docs/refactor_plan.md` 规定的红线字段；Step 2 期间只改 `js/core/**` 与薄适配层，避免无边界扩散 |
| **Antigravity（架构规划 / 只读审查与测试验证）** | `docs/**` 架构规划、接口契约审定；Step 1.5 与 Step 3 期间执行只读代码审查、合规校验与纯 Node.js 单元测试验证 | Step 2 期间对业务源码与 `js/core/**` 保持**只读审查**，不与 Trae 同时写入同一批核心源码文件；严禁修改 `css/**`、`src/**`、`index.html`、`js/display.js`、`js/board.js` |
| **共享协调区（串行/契约先行）** | `js/index.js`、`js/fasttrack.js`、`js/options.js`、`js/cards.js`、`js/i18n*.js` | Step 1.5 仅做最小止血补丁；Step 2 抽离时先冻结 `js/core` 的 UMD 导出接口与 `GameState`/`Action` 契约，再切换薄适配层调用 |

**并行防冲突铁律**：
1. **契约先行**：所有跨层数据结构（`GameState`、`PlayerState`、`GameConfig`、`Action`、`Event`）必须在 `js/core` 中以 JSDoc / Schema 冻结，UI 层只读 State 快照、只派发 Action，禁止直接篡改 `player.cash`、`player.jobTitle` 等核心数值。
2. **禁止在 `js/core/` 引入任何宿主 API**：严禁出现 `window`、`document`、`$`、`jQuery`、`localStorage`、`setTimeout`（动画用）等。
3. **存储与语言键只读复用**：持久化适配器统一通过抽象 `StorageAdapter` 读写，不得私自更改既有 `localStorage` 键名。

---

## 3. 存档结构与字段兼容红线

### 3.1 现有存档键与数据结构（必须 100% 向下兼容）
当前 [js/index.js#L2792-L2838](file:///d:/trae_cashflow/js/index.js#L2792-L2838) 使用以下 `localStorage` 键：
1. `saveState`：
   ```json
   {
     "players": [ ... ],
     "pCount": 2,
     "turnCount": 1,
     "currentPlayer": 1,
     "dreamPhaseOn": true
   }
   ```
2. `player array`：`JSON.stringify(APP.players)`（历史遗留冗余键，保存时需继续同步写入，读取时优先读 `saveState.players`，缺失时回退读 `'player array'`）。
3. 辅助状态键：`cashflowjs-language`（`'zh' | 'en'`）、`cf_tutorial_seen`（`'1'`）。

### 3.2 `Player` 核心字段兼容红线
根据 [js/index.js#L2591-L2656](file:///d:/trae_cashflow/js/index.js#L2591-L2656) 与运行期挂载字段，旧存档中每个玩家对象包含以下关键字段，**严禁重命名、删除或改变其语义与数组索引约定**：

- **职业与固定收支数组 `jobTitle`**（13 元组，索引不可变）：
  - `[0]` 职业名称、`[1]` 工资 `startingSalary`、`[2]` 初始储蓄 `startingSavings`
  - `[3]` 税费 `taxes`、`[4]` 房贷月供、`[5]` 车贷月供、`[6]` 信用卡月供、`[7]` 零售债务月供、`[8]` 其他支出
  - `[9]` 房贷本金、`[10]` 车贷本金、`[11]` 信用卡本金、`[12]` 零售债务本金
- **核心资金与结算字段**：
  - `cash`、`totalIncome`、`totalExpenses`、`payday`、`passiveIncome`、`assetIncome`
  - `loans`、`loanPayment`、`loanApproval`、`boatLoan`、`boatPayment`
  - `children`、`childExpense`、`kidLimit`
  - `insurance`、`hasInsurance`、`mortgagePrepay`
- **棋盘与回合状态**：
  - `name`、`color`、`isAI`、`position`、`charityTurns`、`downsizedTurns`
  - `dream`（梦想名称）
  - `debt`、`debtSale`、`loanId`
- **资产列表**：
  - `stockAssets[]`、`realEstateAssets[]`、`businessAssets[]`、`coinAssets[]`、`personalAssets[]`
- **快车道字段**：
  - `fastTrack`、`fastTrackOption`、`fastTrackTurn`、`cashFlowDay`、`winPay`、`fastTrackIncome`、`fastTrackAssets[]`

### 3.3 迁移与防破坏规则
1. **读档迁移器（`migrateSaveState(raw)`）**：加载旧存档时，若缺少 `schemaVersion` 字段，自动补全默认值（如 `isAI: false`、`fastTrackAssets: []`、`charityTurns: 0` 等），不得因缺省字段导致 `NaN` 或崩溃。
2. **禁止覆盖旧键格式**：新引擎若需扩展元数据（如 `schemaVersion`、`configSnapshot`），应作为 `saveState` 的顶层可选附加字段保存，且 `saveState.players` 内部结构保持与旧版完全一致。
3. **无 DOM 依赖的反序列化**：`load()` 不得依赖 DOM 控件状态（如 `#player-number`）来恢复游戏。

### 3.4 金额与浮点精度红线
1. **统一整数化/舍入策略**：所有涉及百分比或小数的计算——包括**保险费**（`0.08 + 0.01 * children`）、**慈善捐款**（`totalIncome * 0.1`）、**银行借款月息**（`loans * 0.1`）、**破产折价清算**（`0.5`）及**股票拆股/分红**——必须在计算写入状态时使用统一的整数化或舍入规则（延续既有 `Math.round` / 整数美分基准，严禁直接把未经舍入的 IEEE 754 浮点长尾小数写入 `cash` 或 `totalExpenses`）。
2. **判定一致性**：`passiveIncome >= totalExpenses`（进入快车道）、`cashFlowDay >= winPay`（快车道获胜）、`payday < 0 && cash < 0`（破产判定）等核心阈值比较不得受浮点精度漂移影响。

---

## 4. 零 DOM/jQuery 核心引擎的拆分边界与 i18n 词条化建议

### 4.1 核心引擎（`js/core/`）拆分边界

| 模块建议 | 职责边界（零 DOM / 零 jQuery / 零全局副作用） | 迁出目标（保留在 UI 适配层） |
| :--- | :--- | :--- |
| `core/constants.js` | 职业表 `SCENARIO_CHOICES`、棋盘格子定义 `RAT_RACE_BOARD`（24 格）、`FASTTRACK_SQUARES`（40 格）、`DREAMS`、常量枚举 | 颜色 CSS 渐变字符串 `playerColors`、DOM ID 映射 |
| `core/cards.js` | 只读原始牌库模板 + 基于 `GameConfig` 过滤生成的纯函数 `createDeck(config)`（**禁止 `delete APP.cards...` 破坏原数据**） | 卡片 HTML 模板、显示/隐藏控制 |
| `core/finance.js` | 纯计算函数：`calcIncome(player)`、`calcExpenses(player)`、`calcPayday(player)`、`calcInsurance(player)`、`calcLoanPayment(player)`、买/卖/借/还/破产清算纯状态更新 | `#finance-box` 表格渲染、进度条宽度设置、千分位格式化显示 |
| `core/engine.js` | 状态机：`createGame(config)`、`selectDream(state, dreamIdx)`、`rollDice(state, rng)`、`moveRatRace(state, dice)`、`moveFastTrack(state, dice)`、`applyAction(state, action)`、`nextTurn(state)`、`evaluateBankruptcy(state)`；每次操作返回 `{ state, events[] }` | 骰子动画 `animateDice`、棋子跳格 `setTimeout`、Toast/Banner/Log 展示 |
| `core/ai.js` | 纯决策函数 `decideNextAction(state)`：基于 `state.phase`、`currentPlayer`、`currentCard` 直接返回 `Action` 对象（不再轮询 DOM 可见性） | `setInterval` 调度器与按钮模拟点击 |
| `core/storage.js` | `serializeState(state)`、`deserializeState(raw)`、`migrateSaveState(raw)` | `localStorage` 读写调用与 `"Game Saved!"` 提示 |

### 4.2 i18n 词条化建议
当前 `APP.i18n`（[js/i18n.js](file:///d:/trae_cashflow/js/i18n.js)）依赖 `document.createTreeWalker` 扫描 DOM 文本节点，在小程序/React Native/Canvas 等非 DOM 端无法复用，且存在以下问题：
- `index.js`、`fasttrack.js`、`index.html` 中大量后加功能（Toast、Game Log、Turn Banner、Trade Modal、Tutorial Modal、AI 对手名）硬编码了中文，无法切换回英文。
- `APP.i18n.t(key, vars)` 已具备纯 JS 模板插值能力（`translateSource`），但未被业务层直接调用。

**演进建议**：
1. **核心事件 Key 化**：`js/core` 产出的 `events[]` 与日志消息一律使用语义化 `i18nKey` + `params`（例如 `{ key: 'log.buyStock', params: { shares, symbol, cost } }`），不在核心层拼接中文或英文展示句。
2. **补齐硬编码词条**：将 `index.js` / `fasttrack.js` / `index.html` 中的硬编码中文统一抽取到 `i18n-game.js` 与 `i18n-fasttrack.js` 词典中，实现真正的中英双向切换。
3. **跨端共享字典**：将 `i18n-*.js` 改为纯数据字典导出（`{ en, zh }` 或键值映射），Web 端继续保留 `APP.i18n.apply()` 作为兼容兜底，非 Web 端直接调用纯函数 `t(key, params, locale)`。

---

## 5. Step 1.5 止血与 Step 3 审查的验收标准（DoD）

### 5.1 Step 1.5 止血阶段 DoD（不改大架构，消除高危缺陷）
1. **配置与牌库非破坏性**：`OPTIONS.setup()` 不再直接 `delete APP.cards` 原对象，改用基于副本或过滤列表的方式，确保同一会话内重开游戏不丢牌。
2. **核心计算不依赖 DOM**：进入快车道判定、破产判定、贷款/还款/买卖金额校验不再从 DOM 节点文本读取数值，均以 `APP.players` 数据为准。
3. **存档读写稳定性**：旧存档（含仅 `saveState` 或含 `player array`）可正常继续游戏，且继续游戏后 `APP.finance.statement()` 与回合流转无报错。
4. **金额精度校验**：保险费、慈善捐款、借款利息等小数结算结果均已做统一舍入/整数化处理，无浮点长尾误差导致的金额或阈值判定异常。
5. **回归基线通过**：老鼠赛跑 1~8 人开局、AI 自动回合、买入/卖出股票与房产、借款/还款、进入快车道、快车道现金流日与获胜条件均可在浏览器中完整跑通，控制台无未捕获异常。

### 5.2 Step 3 审查阶段 DoD（核心抽离与跨端就绪）
1. **零宿主依赖与双端加载验证**：`js/core/**` 目录下所有文件采用约定的 UMD 格式，既可在浏览器 `<script>` 无打包器环境下直接运行，也可在纯 Node.js（无 `jsdom`、无 `window`/`document`/`$`）环境中独立加载并运行全部核心单元测试。
2. **确定性与纯函数覆盖**：核心引擎支持注入确定性 `rng`（骰子/随机抽卡），单元测试覆盖：
   - 13 种职业初始化与收支/Payday 计算
   - 股票拆分（2:1 / 1:2）、买卖、分红与定期存单
   - 房产/企业现金流、银行借款（10% 月息）、偿还负债、破产清算与**浮点精度红线校验**
   - 快车道准入（`passiveIncome >= totalExpenses`）、`cashFlowDay` 与 `winPay` 结算、经过现金流日格（10/18/30/38）发薪
   - AI 纯函数决策在所有卡片分支下均可给出合法 `Action`（无死锁）
3. **存档兼容测试通过**：使用历史真实 `localStorage` 存档样本执行 `deserializeState(migrateSaveState(sample))`，核心字段 100% 保真，继续游戏可正常推进回合。
4. **i18n 与适配层干净分离**：核心层零硬编码自然语言展示文本，Web 适配层通过订阅状态与事件完成 DOM 更新与中英切换。

---

## 6. Web 表现层体验优化：3D 掷骰动画与 UI 重塑指引（供 Trae + DeepSeek 实现）

> **完整 UI 视觉重塑与多端布局方案**已独立拆分为专项文档 [ui_redesign_plan.md](./ui_redesign_plan.md)，配套设计参考图保存在 `docs/design/`（含老鼠赛跑环形棋盘、事件卡与手机端 4-Tab、快车道透视公路）。为避免与 `js/core/` 核心抽离产生文件冲突，**全量 UI 改版建议在核心契约冻结后按 `ui_redesign_plan.md` 第 7 节节奏推进**；若需先独立优化掷骰动画，可按本节规范先行改造。

### 6.1 现状与问题定位
当前掷骰动画位于 [js/index.js#L310-L370](file:///d:/trae_cashflow/js/index.js#L310-L370)（`APP.animateDice`）与 [css/style.css#L1963-L2020](file:///d:/trae_cashflow/css/style.css#L1963-L2020)（`#dice-overlay`、`#dice-box`、`.die`）：
- **骰面简陋**：使用 Unicode 字符 `["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"]` 渲染，不同系统字体下大小、边距与基线不一致，缺乏立体质感。
- **动画生硬**：通过 `setInterval(..., 75)` 硬切字符并配合 `dice-shake` 2D 线性左右晃动，没有“抛掷滚动 → 减速翻滚 → 落地定格出点数”的物理节奏感。
- **缺乏环境层次**：无背景压暗遮罩与桌面投影，骰子悬浮感强。

### 6.2 目标效果与实现规范（纯 CSS 3D，零外部依赖）
为保持项目轻量化与无打包器约束，**不引入 Three.js / Cannon 等重型 3D 物理库**，采用**纯 CSS 3D 立方体 + JS 缓动控制**实现：

1. **真实 3D 立方体结构（`transform-style: preserve-3d`）**：
   - 每颗骰子由外层包裹（负责抛物线位移/缩放与落地投影）和内层 3D 立方体（含 `front` / `back` / `right` / `left` / `top` / `bottom` 6 个面，对应点数 `1~6`）组成。
   - 骰面点数使用 CSS Grid / 绝对定位圆点（Pips）绘制，配合圆角象牙白底色、深棕/红点（如 1 点与 4 点可用经典红色）及微弱内阴影，贴合项目桌游复古色调（`#4E342E` / `#FDD835`）。
2. **“抛掷滚动 → 减速定格 → 回弹结果”三段式动画**：
   - **抛掷滚动阶段（约 0.7s~0.9s）**：骰子从侧上方或斜向抛入中央区域，沿轨迹位移的同时进行多圈 `rotateX / rotateY / rotateZ` 翻滚；多颗骰子（2~3 颗）需错开初始角度、旋转轴与微秒级延迟，避免同步机械感。
   - **减速定格阶段**：使用类似 `cubic-bezier(0.18, 0.89, 0.32, 1.15)` 的缓动曲线由快至慢过渡，最终精确停在目标点数 `values[m]` 对应的 3D 欧拉角朝向。
   - **落地与结果展示**：停稳瞬间触发轻微缩放回弹与底部投影收实，显示 `#dice-total`（`= total`），停留约 `500~650ms` 后收起遮罩并执行 `callback()`。
3. **接口与兼容约束**：
   - 保持 `APP.animateDice(total, count, callback)` 函数签名与 `callback` 时序不变，确保老鼠赛跑、慈善多骰、快车道双骰及 AI 回合无缝兼容。
   - 保留 `#dice-overlay` 的 `pointer-events: none`（或仅在动画期间防误触）及移动端小屏（`css/mobile-portrait.css`、`css/mobile-landscape.css`）下的居中与尺寸自适应。
