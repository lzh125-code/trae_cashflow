# 核心层、适配层接口与存档迁移说明

本文记录当前工作区已经落地的接口契约，供 Step 4 审查与后续接入使用；不表示已经获准进入 Step 4。

## 1. 加载与边界

- 浏览器由 `index.html` 按依赖顺序加载 `js/core/*.js`，挂载到 `window.CASHFLOW_CORE`；Node 下通过 `require('js/core/...')` 使用。
- `constants` 无依赖；`engine`、`storage` 依赖 `constants`；`finance`、`cards`、`ai`、`i18n` 可独立加载。
- 核心层不访问 DOM、jQuery、`localStorage`、`window` 或定时器。随机函数可通过 `rng` 注入。
- `js/index.js`、`js/display.js`、`js/options.js`、`js/fasttrack.js` 继续负责 DOM、动画、弹窗、浏览器存档和旧流程。
- `src/` 与 `css/` 未作为本轮修改对象。

## 2. 核心模块导出

| 模块 | 主要导出 | 约定 |
| --- | --- | --- |
| `constants.js` | `SCENARIO_CHOICES`、`JOB`、棋盘格位、快车道键序/发薪/机会/doodad/起始格、`RATES`、`PLAYER_DEFAULTS`、`PLAYER_ASSET_FIELDS` | 职业表及其每个元组已冻结；不得重排 13 元组索引 |
| `engine.js` | `createPlayer(jobTitle)`、`createGame`、`rollDie`、`moveRatRace`、`birthChild`、`downsize`、`advanceTurn`、`evaluateBankruptcy`、`evaluateFastTrackEntry`、`enterFastTrack`、`moveFastTrack`、`ftOpportunity`、`ftDoodad`、`ftDreamCost`、`ftDreamRoll`、`evaluateFastTrackWin`、`loseLowestAsset` | 原地更新 player/state 并返回结构化结果；回合位置与胜负判定不依赖 DOM |
| `finance.js` | `calcIncome`、`calcExpenses`、`calcPayday`、`calcInsurance`、`calcLoanPayment`、`calcChildExpense`、`takeLoan`、`repayLoan`、`payLiability`、`donate`、`loanAmountNeeded`、`buyStock`、`sellStock`、`stockSplit`、`newId`、`buyRealEstate`、`buyCoin`、`buyBusiness`、`settlementFor`、`sellAsset`、`applyMarketOffer`、`offerMatchesAsset` | 金额最终以 `Math.round` 整数化；非法/负数输入按各函数保护规则处理；还款和卖出不得超过当前债务/持仓 |
| `cards.js` | `createDeck(config, template)` | 按选项过滤牌组；分组和卡牌均深拷贝，运行时改卡不会污染模板 |
| `ai.js` | `decideNextAction(state, view)`、`evaluateTrade` | `state.players` 为空、`currentPlayer` 越界时回退为空玩家和安全 Action；卡牌/报价/破产分支返回统一 Action |
| `storage.js` | `serializeState(state)`、`normalizePlayer(player)`、`deserializeState(rawSaveState, rawPlayerArray)`、`buildSnapshot(state)` | 只处理字符串与数据对象，不直接读写 `localStorage` |
| `i18n.js` | `t(key, params, locale)`、`addEntries(locale, map)`、`event(key, params)`、`getEntries()` | 支持 `{name}` 与 `{1}`；中文缺词条回退英文，再缺返回 key；占位符由数据校验器检查 |

### 职业 13 元组

`jobTitle[0]` 为职业名，其余索引依次为：

1. 月薪；2. 初始储蓄；3. 税；4. 房贷月供；5. 车贷月供；6. 信用卡月供；7. 零售月供；8. 其他支出；9. 房贷本金；10. 车贷本金；11. 信用卡债务；12. 零售债务。

`createPlayer` 会复制传入数组。`APP.scenario(jobTitle)` 使用该核心工厂生成全部玩家字段，再复制到旧构造函数实例；旧的分散参数调用形式仍兼容。

## 3. 状态与适配约定

- `currentPlayer`、存档中的玩家编号为 **1 起始**；`players` 数组及 `currentPlayerArrPos()` 为 **0 起始**。
- `pCount` 保留旧存档中的原始值/类型，不在迁移时强制转数字。
- `turnCount` 沿用旧字段；`dreamPhaseOn` 反序列化为布尔值。
- `finished === true` 的玩家在回合推进时跳过；适配层 `nextTurn` 的失业跳回合与完成玩家跳过均有 100 次迭代上限。
- 金币持仓使用 `index !== -1` 判断；同名金币叠加，不重复 push。
- 结算金额的当前真源为 `APP.currentSettlement`；`APP.settlementOffer` 仅保留旧流程兼容，清理金额时一并删除。
- `OPTIONS` 对缺失的 `po-insurance-p1..p8` 和其他控件使用安全读取/写入。卡牌开关缺失时默认保留卡牌，其他布尔选项默认关闭。
- 快车道：`((position + dice - 1) % 40) + 1`；发薪格为 10/18/30/38，机会掷骰格为 17/23/33，doodad 格为 1/7/14/21/27/34。进入快车道时 `cashFlowDay=payday`、`winPay=cashFlowDay+50000`，经过发薪格增加 `payday*100`。

## 4. 存档兼容与迁移

### 存储键

- `saveState`：`{ players, pCount, turnCount, currentPlayer, dreamPhaseOn }`。
- `player array`：旧版玩家数组冗余键；读取时仅在 `saveState.players` 不是数组时回退使用。
- 适配层仍负责浏览器读写；`buildSnapshot` 可同时生成上述两个键的 JSON 字符串。

### 读取顺序与回退

1. `rawSaveState` 为空、空串、损坏 JSON、`null` 或非对象时，按空状态继续，不抛出解析异常。
2. `saveState.players` 不是数组时，尝试解析 `player array`；后者损坏则使用 `[]`。
3. 对每个玩家原地补 `PLAYER_DEFAULTS` 中缺失的字段；六类资产字段不是数组时补 `[]`。已有未知字段不删除。
4. `currentPlayer` 必须是有限数字且位于 `1..players.length`，否则回退为 `1`；空玩家列表同样回退为 `1`。
5. `pCount`、`turnCount` 存在时原样保留，缺失分别回退为 `players.length`、`1`。
6. `remainingPlayers` 由未 `finished` 的玩家数计算后放入返回值；它不是 `saveState` 的新持久化字段。

### 不做的迁移

- 不重命名、重排或压缩 `jobTitle` 13 元组。
- 不改变既有资产字段、债务字段和存档键。
- 不为缺失的 `jobTitle` 猜测职业，也不重写历史金额。
- 不引入存档版本号或破坏性结构升级。读取旧档前仍建议保留原始 `saveState` 与 `player array` 备份。

## 5. 回归命令

```powershell
node scripts/test-core.js
node scripts/test-adapters.js
node scripts/validate-data.js
node scripts/validate-data.js --strict
```

`--strict` 当前仍会因 `docs/data_warning_tickets.md` 所列 21 条历史警告返回 1；这是预期的治理门禁，不是 JSON 解析或脚本异常。

## 6. 尚需规则确认，不应误报为已闭环

以下项目没有在本轮擅自改变规则：

1. 破产时股票、金币、企业是否及按何种顺序变现，以及无房产玩家的终局和 `finished/remainingPlayers` 处理。
2. `occupationEvent()`、`familyEvent()` 的实际事件内容，以及 `playerStatus.family` 与 `children/assets` 字段的统一。
3. 17/23/33 格 `#ft-opp-roll` 旧引用与实际 `#ft-opp-roll-btn` 的差异、`FASTTRACK.roll()` 空壳；需确定“先 Buy 后 Roll”的完整交互。
4. `ftDreamRoll()` 尚未接入运行时；梦想费用目前使用 `player.dreamCost`，不是 `square24.cost`。
5. 第 7/8 人起始位置与第 1/2 人重叠是否为原始规则设计。

这些事项需要产品/原卡规则结论后另开工单，不能作为“所有 P0/P1/P2 已清零”的依据。
