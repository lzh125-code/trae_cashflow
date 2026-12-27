/*
 * scripts/test-core.js — js/core 纯逻辑模块 Node 单元测试（无第三方依赖，无需 jsdom）
 *
 * 覆盖 docs/refactor_plan.md 5.2 Step 3 审查 DoD 的核心引擎确定性要求：
 *  - 13 种职业初始化与收支/Payday 计算
 *  - 股票拆分（2:1 / 1:2）、买卖、分红与定期存单
 *  - 房产/企业现金流、银行借款（10% 月息）、偿还负债、破产清算与浮点精度取整
 *  - 快车道准入、cashFlowDay 与 winPay 结算、经过现金流日格（10/18/30/38）发薪
 *  - AI 纯函数决策在所有卡片分支下均可给出合法 Action
 *  - 存档兼容：migrateSaveState 核心字段保真、继续游戏推进
 *  - 注入确定性 rng（骰子/随机抽卡）
 *
 * 运行：node scripts/test-core.js
 */
'use strict';

var assert = require('assert');
var path = require('path');

var C = require('../js/core/constants');
var F = require('../js/core/finance');
var E = require('../js/core/engine');
var Cards = require('../js/core/cards');
var Storage = require('../js/core/storage');
var AI = require('../js/core/ai');
var I18N = require('../js/core/i18n');

var passed = 0;
var failed = 0;

function test(name, fn) {
    try {
        fn();
        passed++;
        console.log('  ok  ' + name);
    } catch (e) {
        failed++;
        console.error('FAIL  ' + name);
        console.error('      ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n      ') : e));
    }
}

function fixedRng(sequence) {
    var i = 0;
    return function() {
        var value = sequence[i % sequence.length];
        i++;
        return value;
    };
}

console.log('== js/core 单元测试 ==');

// ---------- 1. 职业初始化与收支/Payday ----------
test('13 种职业元组与索引语义完整', function() {
    assert.strictEqual(C.SCENARIO_CHOICES.length, 13);
    C.SCENARIO_CHOICES.forEach(function(t) {
        assert.strictEqual(t.length, 13, '每个职业 13 元组');
        assert.ok(t[0] && typeof t[0] === 'string');
        for (var i = 1; i < t.length; i++) {
            assert.strictEqual(typeof t[i], 'number');
        }
    });
    assert.strictEqual(C.SCENARIO_CHOICES[10][0], 'Teacher (K-12)');
});

test('Doctor 收支与 Payday 计算', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]); // Doctor (MD)
    p.fastTrack = false;
    p.loans = 0;
    F.calcPayday(p);
    assert.strictEqual(p.totalIncome, 13200);
    assert.strictEqual(p.totalExpenses, 8900);
    assert.strictEqual(p.payday, 4300);
    assert.strictEqual(p.passiveIncome, 0);
});

test('Janitor 收支与 Payday 计算', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[4]); // Janitor
    p.fastTrack = false;
    p.loans = 0;
    F.calcPayday(p);
    assert.strictEqual(p.totalIncome, 1600);
    assert.strictEqual(p.totalExpenses, 950);
    assert.strictEqual(p.payday, 650);
});

test('CEO 初始储蓄 60000 且收支正确', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[12]); // CEO
    p.cash = 60000;
    p.fastTrack = false;
    F.calcPayday(p);
    assert.strictEqual(p.cash, 60000);
    assert.strictEqual(p.payday, 24000 - (7200 + 1900 + 800 + 250 + 50 + 4200));
});

// ---------- 2. 股票：买卖 / 拆分 / 分红 / 存单 ----------
test('股票买入卖出', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 5000;
    var deal = { id: 'x1', symbol: 'TEST', price: 40, shares: 0 };
    var r = F.buyStock(p, deal, 10);
    assert.strictEqual(r.ok, true);
    assert.strictEqual(p.cash, 5000 - 400);
    assert.strictEqual(p.stockAssets[0].shares, 10);
    var r2 = F.sellStock(p, deal, 5, 0);
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(p.cash, 4600 + 200);
    assert.strictEqual(p.stockAssets[0].shares, 5);
});

test('股票拆分 2:1 / 反向 1:2（奇数取整）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.stockAssets = [{ id: 'x1', symbol: 'MYT4U', shares: 3 }];
    F.stockSplit(p, 'MYT4U', 'split');
    assert.strictEqual(p.stockAssets[0].shares, 6);
    F.stockSplit(p, 'MYT4U', 'reverse');
    assert.strictEqual(p.stockAssets[0].shares, 3);
    F.stockSplit(p, 'MYT4U', 'reverse');
    assert.strictEqual(p.stockAssets[0].shares, 2); // 3/2 取整
});

test('优先股/存单分红取整（1.5 股 × 33 → 50）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.stockAssets = [{ id: 'pref1', type: 'Preferred Stock', shares: 1.5, dividend: 33, symbol: 'TESTP', price: 100 }];
    p.fastTrack = false;
    F.calcIncome(p);
    assert.strictEqual(p.passiveIncome, 50);
    assert.strictEqual(p.totalIncome, 13200 + 50);
});

test('定期存单分红计入收入', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.stockAssets = [{ id: 'cd1', type: 'Certificate of Deposit', shares: 2, dividend: 150, symbol: 'CD', price: 1000 }];
    p.fastTrack = false;
    F.calcIncome(p);
    assert.strictEqual(p.passiveIncome, 300);
});

// ---------- 3. 房产/企业现金流、借款、还款、破产 ----------
test('房产买入增加被动收入', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 200000;
    var deal = { name: 'House', landType: '3Br/2Ba', downPayment: 2000, mortgage: 33000, cashFlow: 220, type: 'Real Estate' };
    var r = F.buyRealEstate(p, deal, fixedRng([0.5]));
    assert.strictEqual(r.ok, true);
    assert.strictEqual(p.cash, 198000);
    assert.strictEqual(p.realEstateAssets.length, 1);
    F.calcIncome(p);
    assert.strictEqual(p.passiveIncome, 220);
});

test('企业买入与市场风云现金流加成', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 50000;
    var r = F.buyBusiness(p, { name: 'Biz', landType: 'business', downPayment: 5000, cashFlow: 300 }, fixedRng([0.3]));
    assert.strictEqual(r.ok, true);
    F.calcIncome(p);
    assert.strictEqual(p.passiveIncome, 300);
    var events = F.applyMarketOffer(p, { type: 'business', cashFlow: 200 });
    assert.strictEqual(p.businessAssets[0].cashFlow, 500);
    assert.ok(events.length === 1);
});

test('银行借款 10% 月息取整（5033 → 503）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 10000;
    var r = F.takeLoan(p, 5033);
    assert.strictEqual(p.loans, 5033);
    assert.strictEqual(p.cash, 15033);
    assert.strictEqual(r.payment, 503);
    assert.strictEqual(F.calcLoanPayment(p), 503);
    assert.strictEqual(p.loanPayment, 503);
});

test('偿还负债（房贷/信用卡/普通贷款）', function() {
    // 使用元组副本，避免测试内还款改写共享 SCENARIO_CHOICES 数据
    var p = E.createPlayer(C.SCENARIO_CHOICES[2].slice()); // Doctor 房贷 202000 / 信用卡 9000
    p.cash = 300000;
    var r1 = F.payLiability(p, 'liability-mortgage');
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(p.jobTitle[9], 0);
    assert.strictEqual(p.jobTitle[4], 0);
    var r2 = F.payLiability(p, 'liability-credit');
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(p.jobTitle[11], 0);
    F.takeLoan(p, 5000);
    var r3 = F.repayLoan(p, 'liability-loans', 2000);
    assert.strictEqual(p.loans, 3000);
    assert.strictEqual(r3.repaid, 2000);
});

test('慈善捐款 10% 取整（13257 → 1326）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.totalIncome = 13257;
    p.cash = 50000;
    var r = F.donate(p);
    assert.strictEqual(r.donation, 1326);
    assert.strictEqual(p.cash, 50000 - 1326);
    assert.strictEqual(p.charityTurns, 3);
});

test('缺钱借款额按千位向上取整', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 3000;
    assert.strictEqual(F.loanAmountNeeded(p, 4000), 1000);
    assert.strictEqual(F.loanAmountNeeded(p, 20000), 17000);
});

test('破产变卖结算 = 首付一半取整（2001 → 1001）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.realEstateAssets = [{ id: 'odd1', landType: '3Br/2Ba', downPayment: 2001, cashFlow: 100, mortgage: 0 }];
    var s = F.settlementFor(p, 0, null, true);
    assert.strictEqual(s.settlement, 1001);
    assert.strictEqual(s.cashFlow, 100);
});

test('offer 结算公式（units×offerPerUnit-mortgage / offer-mortgage）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.realEstateAssets = [{ id: 'plex1', landType: '4-plex', units: 4, mortgage: 33000, cashFlow: 220 }];
    var s1 = F.settlementFor(p, 0, { type: '4-plex', offerPerUnit: 25000, offerOffered: 0 }, false);
    assert.strictEqual(s1.settlement, 4 * 25000 - 33000);
    var s2 = F.settlementFor(p, 0, { type: 'other', offerOffered: 100000 }, false);
    assert.strictEqual(s2.settlement, 100000 - 33000);
});

// ---------- 4. 掷骰与移动发薪 ----------
test('老鼠赛跑移动取模与工资日发薪', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.payday = 4300;
    p.cash = 400;
    var r = E.moveRatRace(p, 6);
    assert.strictEqual(p.position, 6);
    assert.strictEqual(r.paydaysPassed, 1);
    assert.strictEqual(r.pay, 4300);
    assert.strictEqual(p.cash, 4700);
});

test('老鼠赛跑绕圈经过工资日（22 → 6）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.position = 22;
    p.payday = 1000;
    p.cash = 0;
    var r = E.moveRatRace(p, 8); // 22→6（5 格工资日被绕过）
    assert.strictEqual(p.position, 6);
    assert.strictEqual(r.paydaysPassed, 1);
    assert.strictEqual(p.cash, 1000);
});

test('rng 确定性掷骰', function() {
    var rng = fixedRng([0, 0, 0, 0, 0, 0]); // 每个 random()=0 → 骰面 1
    assert.strictEqual(E.rollDie(2, rng), 2);
    var rng2 = fixedRng([0.9, 0.9, 0.9]); // → 6,6,6
    assert.strictEqual(E.rollDie(3, rng2), 18);
});

test('格类型分类完整', function() {
    assert.strictEqual(E.ratRaceSquareType(0), 'opportunity');
    assert.strictEqual(E.ratRaceSquareType(1), 'doodad');
    assert.strictEqual(E.ratRaceSquareType(3), 'charity');
    assert.strictEqual(E.ratRaceSquareType(5), 'payday');
    assert.strictEqual(E.ratRaceSquareType(7), 'offer');
    assert.strictEqual(E.ratRaceSquareType(11), 'kid');
    assert.strictEqual(E.ratRaceSquareType(19), 'downsize');
    assert.strictEqual(E.ratRaceSquareType(2), 'opportunity');
    assert.strictEqual(E.fastTrackSquareType(10), 'cashFlowDay');
    assert.strictEqual(E.fastTrackSquareType(2), 'charity');
    assert.strictEqual(E.fastTrackSquareType(24), 'dream');
    assert.strictEqual(E.fastTrackSquareType(17), 'opportunity-roll');
    assert.strictEqual(E.fastTrackSquareType(3), 'opportunity');
    assert.strictEqual(E.fastTrackSquareType(34), 'doodad');
});

// ---------- 5. 回合流转与破产 ----------
test('回合推进：currentPlayer 循环、turnCount 递增、charityTurns 递减', function() {
    var state = E.createGame({});
    state.players = [E.createPlayer(C.SCENARIO_CHOICES[2]), E.createPlayer(C.SCENARIO_CHOICES[4])];
    state.players[1].charityTurns = 3; // 下一个玩家（玩家 2）有慈善双骰
    state.pCount = 2;
    state.currentPlayer = 1;
    state.turnCount = 1;
    E.advanceTurn(state);
    assert.strictEqual(state.currentPlayer, 2);
    assert.strictEqual(state.turnCount, 2);
    assert.strictEqual(state.roll2Enabled, true);
    assert.strictEqual(state.players[1].charityTurns, 2);
});

test('回合推进：downsized 玩家被跳过并递归推进', function() {
    var state = E.createGame({});
    state.players = [E.createPlayer(C.SCENARIO_CHOICES[2]), E.createPlayer(C.SCENARIO_CHOICES[4]), E.createPlayer(C.SCENARIO_CHOICES[0])];
    state.players[1].downsizedTurns = 1; // 玩家 2 被裁员
    state.pCount = 3;
    state.currentPlayer = 1;
    state.turnCount = 1;
    E.advanceTurn(state);
    assert.strictEqual(state.currentPlayer, 3);
    assert.strictEqual(state.turnCount, 3);
});

test('破产判定：payday<0 且 cash<0 → debt，有房产可变卖', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.payday = -100;
    p.cash = -50;
    p.realEstateAssets = [{ id: 'a1' }];
    var r = E.evaluateBankruptcy(p);
    assert.strictEqual(r.debt, true);
    assert.strictEqual(r.debtSale, true);
    assert.strictEqual(r.loanApproval, false);
});

// ---------- 6. 快车道 ----------
test('快车道准入：被动收入 >= 总支出', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.totalExpenses = 8900;
    p.passiveIncome = 9000;
    var entered = E.evaluateFastTrackEntry(p);
    assert.strictEqual(entered, true);
    assert.strictEqual(p.fastTrackOption, true);
    p.fastTrackOption = true;
    assert.strictEqual(E.evaluateFastTrackEntry(p), false);
});

test('进入快车道：cashFlowDay/winPay/cash×100/清空资产/起始格', function() {
    var state = E.createGame({});
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.payday = 4300;
    p.cash = 1000;
    p.stockAssets = [{ id: 's1', symbol: 'A', shares: 10 }];
    p.realEstateAssets = [{ id: 'r1' }];
    state.players = [p];
    var r = E.enterFastTrack(state, 0);
    assert.strictEqual(p.fastTrack, true);
    assert.strictEqual(p.fastTrackTurn, 1);
    assert.strictEqual(p.cash, 1000 + 4300 * 100);
    assert.strictEqual(p.cashFlowDay, 4300);
    assert.strictEqual(p.winPay, 4300 + 50000);
    assert.strictEqual(p.stockAssets.length, 0);
    assert.strictEqual(p.realEstateAssets.length, 0);
    assert.strictEqual(p.position, 1);
    assert.strictEqual(r.cashFlowDay, 4300);
});

test('快车道移动与现金流日（10/18/30/38）发薪', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.position = 1;
    p.payday = 50000; // 进入快车道后 payday == cashFlowDay
    p.cash = 100;
    var r = E.moveFastTrack(p, 9); // 1→10
    assert.strictEqual(p.position, 10);
    assert.strictEqual(r.paydaysPassed, 1);
    assert.strictEqual(r.pay, 50000);
    assert.strictEqual(p.cash, 50100);
});

test('快车道机会：17 格掷 6 → cashFlow 75000', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 1000000;
    var square = { key: 'square17', title: 'Foreign Oil Deal', cost: 750000, cashFlow: 0, roi: 0 };
    var rng = fixedRng([5 / 6]); // floor(0.833*6)+1 = 6
    var r = E.ftOpportunity(p, square, rng);
    assert.strictEqual(r.success, true);
    assert.strictEqual(p.cashFlowDay, 75000);
    assert.strictEqual(r.asset.cashFlow, 75000);
    assert.strictEqual(p.fastTrackAssets.length, 1);
});

test('快车道 doodad：半数现金取整（54321 → 27161）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cash = 54321;
    var r = E.ftDoodad(p, 7, fixedRng([0]));
    assert.strictEqual(p.cash, Math.round(54321 * 0.5));
    assert.strictEqual(p.cash, 27161);
    assert.strictEqual(r.halfCash, 27161);
});

test('快车道 doodad 21：失去最低现金流资产', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cashFlowDay = 10000;
    p.fastTrackAssets = [
        { id: 'a1', title: 'Low', cashFlow: 1000 },
        { id: 'a2', title: 'High', cashFlow: 5000 }
    ];
    E.ftDoodad(p, 21, fixedRng([0]));
    assert.strictEqual(p.fastTrackAssets.length, 1);
    assert.strictEqual(p.fastTrackAssets[0].title, 'High');
    assert.strictEqual(p.cashFlowDay, 9000);
});

test('快车道梦想掷骰：偶数成功扣梦想费；奇数触发事件', function() {
    var scenarios = { universal: { event1: { type: 'income', name: 'Win', text: '' } } };
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.dream = 'GIFT OF FAITH';
    p.dreamCost = 50000;
    p.cash = 100000;
    var rngEven = fixedRng([1 / 6]); // 骰面 2 → 成功
    var r1 = E.ftDreamRoll(p, scenarios, rngEven);
    assert.strictEqual(r1.success, true);
    assert.strictEqual(p.cash, 50000);

    var p2 = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p2.dreamCost = 50000;
    p2.cash = 100000;
    var rngOdd = fixedRng([0, 0]); // 骰面 1（奇数）→ 失败；random=0 → income 0
    var r2 = E.ftDreamRoll(p2, scenarios, rngOdd);
    assert.strictEqual(r2.success, false);
    assert.strictEqual(r2.eventKey, 'event1');
    assert.strictEqual(r2.income, 0);
    assert.strictEqual(p2.cash, 50000);
});

test('快车道获胜：cashFlowDay >= winPay → remainingPlayers 减一（防重复）', function() {
    var state = E.createGame({});
    var p = E.createPlayer(C.SCENARIO_CHOICES[2]);
    p.cashFlowDay = 104300;
    p.winPay = 54300;
    state.players = [p];
    state.remainingPlayers = 2;
    var r1 = E.evaluateFastTrackWin(state, p);
    assert.strictEqual(r1.won, true);
    assert.strictEqual(state.remainingPlayers, 1);
    assert.strictEqual(p.finished, true);
    var r2 = E.evaluateFastTrackWin(state, p);
    assert.strictEqual(r2.won, false);
    assert.strictEqual(state.remainingPlayers, 1);
});

// ---------- 7. 牌库 createDeck（非破坏性） ----------
test('createDeck 过滤且不破坏模板', function() {
    var template = {
        smallDeal: { realEstateS1: { type: 'Real Estate' }, realEstateS2: {}, stock001: {}, coin1: {}, mutual01: {}, cd1: {}, preferredStock1: {}, companyS1: {} },
        bigDeal: { realEstateB1: {}, limitedPartnershipB1: {}, automatedBusinessB1: {} },
        offer: { offer35: {}, offer43: {}, offer29: {}, offer32: {}, offer2: {} },
        doodad: { doodad1: {} }
    };
    var config = { smallRE: false, bigRE: false, stocks: true, mutuals: true, preferredStocks: true, cds: true, coins: false, limitedPartnership: false, companies: false };
    var deck = Cards.createDeck(config, template);
    assert.strictEqual(deck.smallDeal.realEstateS1, undefined);
    assert.strictEqual(deck.smallDeal.stock001 !== undefined, true);
    assert.strictEqual(deck.smallDeal.coin1, undefined);
    assert.strictEqual(deck.bigDeal.limitedPartnershipB1, undefined);
    assert.strictEqual(deck.bigDeal.realEstateB1, undefined);
    assert.strictEqual(deck.offer.offer35, undefined);
    assert.strictEqual(deck.offer.offer43, undefined);
    // 模板未被破坏
    assert.ok(template.smallDeal.realEstateS1);
    assert.ok(template.bigDeal.limitedPartnershipB1);
    assert.ok(template.offer.offer35);
});

test('createDeck 幂等与全量恢复', function() {
    var template = {
        smallDeal: { realEstateS1: {}, stock001: {}, coin1: {} },
        bigDeal: { realEstateB1: {}, limitedPartnershipB1: {} },
        offer: { offer35: {}, offer43: {} },
        doodad: { doodad1: {} }
    };
    var allOn = { smallRE: true, bigRE: true, stocks: true, mutuals: true, preferredStocks: true, cds: true, coins: true, limitedPartnership: true, companies: true };
    var d1 = Cards.createDeck(allOn, template);
    var d2 = Cards.createDeck(allOn, template);
    assert.deepStrictEqual(d1, d2);
    assert.ok(d1.smallDeal.realEstateS1 && d1.offer.offer35);
});

// ---------- 8. 存档迁移兼容 ----------
test('deserializeState：saveState 与 player array 兼容', function() {
    var players = [
        { jobTitle: C.SCENARIO_CHOICES[10], name: 'A', cash: 4321, position: 7 },
        { jobTitle: C.SCENARIO_CHOICES[4], name: 'B', cash: 777, position: 3 }
    ];
    var save = JSON.stringify({ players: players, pCount: 2, turnCount: 7, currentPlayer: 1, dreamPhaseOn: false });
    var r = Storage.deserializeState(save, null);
    assert.strictEqual(r.players.length, 2);
    assert.strictEqual(r.pCount, 2);
    assert.strictEqual(r.turnCount, 7);
    assert.strictEqual(r.dreamPhaseOn, false);
    assert.strictEqual(r.remainingPlayers, 2);
    assert.strictEqual(r.players[0].jobTitle[0], 'Teacher (K-12)');
    // 缺字段补默认
    assert.strictEqual(r.players[0].isAI, false);
    assert.deepStrictEqual(r.players[0].fastTrackAssets, []);
    assert.strictEqual(r.players[0].loans, 0);
    assert.strictEqual(r.players[0].loanApproval, true);
    // 13 元组不被破坏
    assert.deepStrictEqual(r.players[1].jobTitle, C.SCENARIO_CHOICES[4]);
});

test('deserializeState：仅 player array 回退', function() {
    var players = [{ jobTitle: C.SCENARIO_CHOICES[0], name: 'X', cash: 1 }];
    var r = Storage.deserializeState(null, JSON.stringify(players));
    assert.strictEqual(r.players.length, 1);
    assert.strictEqual(r.pCount, 1);
    assert.strictEqual(r.currentPlayer, 1);
});

test('serializeState 键与旧 save() 一致', function() {
    var state = E.createGame({});
    state.players = [];
    state.pCount = '2';
    state.turnCount = 3;
    state.currentPlayer = 1;
    state.dreamPhaseOn = false;
    var snap = Storage.buildSnapshot(state);
    var parsed = JSON.parse(snap.saveState);
    assert.deepStrictEqual(Object.keys(parsed).sort(), ['currentPlayer', 'dreamPhaseOn', 'pCount', 'players', 'turnCount']);
    assert.strictEqual(parsed.pCount, '2');
});

// ---------- 9. AI 纯决策 ----------
test('AI 决策：所有卡片分支返回合法 Action', function() {
    var state = E.createGame({});
    state.players = [E.createPlayer(C.SCENARIO_CHOICES[2]), E.createPlayer(C.SCENARIO_CHOICES[4])];
    state.currentPlayer = 1;

    var view1 = { phase: 'ratrace', card: 'roll' };
    assert.strictEqual(AI.decideNextAction(state, view1).type, 'roll');

    var view2 = { phase: 'ratrace', card: 'opportunity', cash: 10000 };
    assert.strictEqual(AI.decideNextAction(state, view2).type, 'chooseSmallDeal');
    var view2b = { phase: 'ratrace', card: 'opportunity', cash: 50000 };
    assert.strictEqual(AI.decideNextAction(state, view2b).type, 'chooseBigDeal');

    var view3 = { phase: 'ratrace', card: 'assetDeal', cash: 10000, deal: { downPayment: 2000, cashFlow: 100, type: 'Real Estate' } };
    assert.strictEqual(AI.decideNextAction(state, view3).type, 'buy');
    var view3b = { phase: 'ratrace', card: 'assetDeal', cash: 1000, deal: { downPayment: 2000, cashFlow: 100 } };
    assert.strictEqual(AI.decideNextAction(state, view3b).type, 'pass');

    var view4 = { phase: 'ratrace', card: 'stockPick', cash: 5000, deal: { price: 10, range: '$10 to $30', type: 'Stock' } };
    assert.strictEqual(AI.decideNextAction(state, view4).type, 'buyStock');
    assert.ok(AI.decideNextAction(state, view4).shares >= 1);

    var view5 = { phase: 'ratrace', card: 'offerLoan', cash: 100, position: 9 };
    assert.strictEqual(AI.decideNextAction(state, view5).type, 'borrowLoan');
    var view5b = { phase: 'ratrace', card: 'offerLoan', cash: 100, position: 3 };
    assert.strictEqual(AI.decideNextAction(state, view5b).type, 'declineLoan');

    var view6 = { phase: 'fasttrack', card: 'fastTrackOpportunity', cash: 1000000, deal: { cost: 120000, cashFlow: 5000 } };
    assert.strictEqual(AI.decideNextAction(state, view6).type, 'buy');
    var view6b = { phase: 'fasttrack', card: 'fastTrackOpportunity', cash: 50000, deal: { cost: 120000, cashFlow: 5000 } };
    assert.strictEqual(AI.decideNextAction(state, view6b).type, 'pass');

    assert.strictEqual(AI.evaluateTrade(5000, 200, 100), true);
    assert.strictEqual(AI.evaluateTrade(100, 200, 100), false);
});

// ---------- 10. i18n 纯词条 ----------
test('i18n t()：显式词条表中英插值', function() {
    assert.strictEqual(I18N.t('log.buyStock', { shares: 10, symbol: 'MYT4U', cost: 400 }, 'en'),
        'Bought 10 shares of MYT4U, spent $400');
    assert.strictEqual(I18N.t('log.buyStock', { shares: 10, symbol: 'MYT4U', cost: 400 }, 'zh'),
        '买入 10 股 MYT4U，花费 $400');
    assert.strictEqual(I18N.t('log.roll', { dice: 3 }, 'zh'), '掷出 3 点');
    assert.strictEqual(I18N.t('log.unknownKey', {}, 'zh'), 'log.unknownKey');
    assert.strictEqual(I18N.t('log.ftWin', { name: 'Alice' }, 'en').indexOf('Alice') !== -1, true);
});

// ---------- 11. 回归契约补充：constants / cards / i18n ----------
function makeAiState() {
    var state = E.createGame({});
    state.players = [
        E.createPlayer(C.SCENARIO_CHOICES[2].slice()),
        E.createPlayer(C.SCENARIO_CHOICES[4].slice())
    ];
    state.currentPlayer = 1;
    return state;
}

function deepFreeze(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        Object.keys(obj).forEach(function(k) {
            deepFreeze(obj[k]);
        });
    }
    return obj;
}

function buildDeckTemplate() {
    var t = { smallDeal: {}, bigDeal: {}, offer: {}, doodad: {} };
    var i;
    for (i = 1; i <= 13; i++) {
        t.smallDeal['realEstateS' + i] = { key: 'realEstateS' + i };
    }
    t.smallDeal.propertyDamage = { key: 'propertyDamage' };
    ['stockSplit1', 'stockSplit2', 'stockSplit3', 'stockSplit4'].forEach(function(k) {
        t.smallDeal[k] = { key: k };
    });
    for (i = 1; i <= 8; i++) {
        t.smallDeal['stock00' + i] = { key: 'stock00' + i };
        t.smallDeal['stock10' + i] = { key: 'stock10' + i };
        t.smallDeal['stock20' + i] = { key: 'stock20' + i };
    }
    for (i = 1; i <= 5; i++) {
        t.smallDeal['mutual0' + i] = { key: 'mutual0' + i };
    }
    t.smallDeal.preferredStock1 = { key: 'preferredStock1' };
    t.smallDeal.preferredStock2 = { key: 'preferredStock2' };
    t.smallDeal.cd1 = { key: 'cd1' };
    t.smallDeal.cd2 = { key: 'cd2' };
    t.smallDeal.coin1 = { key: 'coin1' };
    t.smallDeal.coin2 = { key: 'coin2' };
    t.smallDeal.companyS1 = { key: 'companyS1' };
    t.smallDeal.companyS2 = { key: 'companyS2' };
    t.smallDeal.keepSmall = { key: 'keepSmall' };

    for (i = 1; i <= 33; i++) {
        t.bigDeal['realEstateB' + i] = { key: 'realEstateB' + i };
    }
    t.bigDeal.propertyDamage1 = { key: 'propertyDamage1' };
    t.bigDeal.propertyDamage2 = { key: 'propertyDamage2' };
    for (i = 1; i <= 4; i++) {
        t.bigDeal['limitedPartnershipB' + i] = { key: 'limitedPartnershipB' + i };
    }
    for (i = 1; i <= 3; i++) {
        t.bigDeal['automatedBusinessB' + i] = { key: 'automatedBusinessB' + i };
    }
    t.bigDeal.keepBig = { key: 'keepBig' };

    ['offer35', 'offer2', 'offer3', 'offer4', 'offer7', 'offer9', 'offer15', 'offer17', 'offer18',
        'offer20', 'offer21', 'offer23', 'offer27', 'offer34', 'offer36', 'offer40', 'offer41',
        'offer43', 'offer44', 'offer29', 'offer30', 'offer31', 'offer32', 'offer33', 'offer38',
        'offer42'].forEach(function(k) {
        t.offer[k] = { key: k };
    });
    t.offer.offer1 = { key: 'offer1' };
    t.doodad.doodad1 = { key: 'doodad1' };
    t.doodad.doodad2 = { key: 'doodad2' };
    return t;
}

function snapshotTemplate(template) {
    var snap = {};
    Object.keys(template).forEach(function(g) {
        snap[g] = { keys: Object.keys(template[g]).sort(), refs: {} };
        Object.keys(template[g]).forEach(function(k) {
            snap[g].refs[k] = template[g][k];
        });
    });
    return snap;
}

function assertTemplateIntact(template, snap, label) {
    Object.keys(snap).forEach(function(g) {
        assert.deepStrictEqual(Object.keys(template[g]).sort(), snap[g].keys, label + ' ' + g + ' 键集合被篡改');
        snap[g].keys.forEach(function(k) {
            assert.strictEqual(template[g][k], snap[g].refs[k], label + ' ' + g + '.' + k + ' 引用被替换');
        });
    });
}

test('constants：SCENARIO_CHOICES 严格 13×13 契约', function() {
    assert.strictEqual(C.SCENARIO_CHOICES.length, 13);
    C.SCENARIO_CHOICES.forEach(function(t, idx) {
        assert.strictEqual(Array.isArray(t), true, '职业 ' + idx + ' 应为数组');
        assert.strictEqual(t.length, 13, '职业 ' + idx + ' 必须为 13 元组');
        assert.strictEqual(typeof t[0], 'string', '职业 ' + idx + ' 名称应为字符串');
        assert.ok(t[0].trim().length > 0, '职业 ' + idx + ' 名称非空');
        for (var i = 1; i < 13; i++) {
            assert.strictEqual(typeof t[i], 'number', '职业 ' + idx + ' 索引 ' + i + ' 应为数值');
            assert.ok(Number.isFinite(t[i]), '职业 ' + idx + ' 索引 ' + i + ' 应为有限数');
        }
    });
});

test('constants：棋盘与快车道键位与旧版一致、无空洞', function() {
    assert.deepStrictEqual(C.RAT_RACE_SQUARES, {
        OPPORTUNITY: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22],
        DOODAD: [1, 9, 17],
        OFFER: [7, 15, 23],
        PAYDAY: [5, 13, 21],
        CHARITY: [3],
        KID: [11],
        DOWNSIZE: [19]
    });
    var seen = {};
    Object.keys(C.RAT_RACE_SQUARES).forEach(function(k) {
        var arr = C.RAT_RACE_SQUARES[k];
        for (var i = 0; i < arr.length; i++) {
            assert.ok(i in arr, k + ' 存在空洞');
            assert.ok(Number.isInteger(arr[i]) && Number.isFinite(arr[i]), k + ' 含 NaN 或非整数');
            assert.ok(arr[i] >= 0 && arr[i] <= 23, k + ' 格位越界');
            assert.strictEqual(seen[arr[i]], undefined, k + ' 与其他格位重复');
            seen[arr[i]] = true;
        }
    });
    for (var sq = 0; sq <= 23; sq++) {
        assert.strictEqual(seen[sq], true, '老鼠赛跑缺少格位 ' + sq);
    }

    assert.deepStrictEqual(C.FASTTRACK_SQUARE_ORDER, {
        1: 'doodad1', 2: 'charity', 3: 'square3', 4: 'square4', 5: 'square5', 6: 'square6',
        7: 'doodad2', 8: 'square8', 9: 'square9', 10: 'cashFlowDay1',
        11: 'square11', 12: 'square12', 13: 'square13', 14: 'doodad3',
        15: 'square15', 16: 'square16', 17: 'square17', 18: 'cashFlowDay2',
        19: 'square19', 20: 'square20', 21: 'doodad4', 22: 'square22', 23: 'square23',
        24: 'square24', 25: 'square25', 26: 'square26', 27: 'doodad5',
        28: 'square28', 29: 'square29', 30: 'cashFlowDay3',
        31: 'square31', 32: 'square32', 33: 'square33', 34: 'doodad6',
        35: 'square35', 36: 'square36', 37: 'square37', 38: 'cashFlowDay4',
        39: 'square39', 40: 'square40'
    });
    assert.strictEqual(Object.keys(C.FASTTRACK_SQUARE_ORDER).length, 40);
    for (var pos = 1; pos <= 40; pos++) {
        var value = C.FASTTRACK_SQUARE_ORDER[pos];
        assert.strictEqual(typeof value, 'string', pos + ' 格缺少键值');
        assert.ok(value.trim().length > 0 && value !== 'NaN' && value !== 'undefined', pos + ' 格键值非法');
    }

    function assertDenseIntegers(arr, min, max, label) {
        assert.ok(Array.isArray(arr), label + ' 应为数组');
        for (var i = 0; i < arr.length; i++) {
            assert.ok(i in arr, label + ' 存在空洞');
            assert.ok(Number.isInteger(arr[i]) && Number.isFinite(arr[i]), label + ' 含 NaN 或非整数');
            assert.ok(arr[i] >= min && arr[i] <= max, label + ' 越界');
        }
    }
    assert.deepStrictEqual(C.FASTTRACK_PAYDAY_SQUARES, [10, 18, 30, 38]);
    assertDenseIntegers(C.FASTTRACK_PAYDAY_SQUARES, 1, 40, 'FASTTRACK_PAYDAY_SQUARES');
    assert.deepStrictEqual(C.FASTTRACK_ROLL_OPPORTUNITY_SQUARES, [17, 23, 33]);
    assertDenseIntegers(C.FASTTRACK_ROLL_OPPORTUNITY_SQUARES, 1, 40, 'FASTTRACK_ROLL_OPPORTUNITY_SQUARES');
    assert.deepStrictEqual(C.FASTTRACK_DOODAD_SQUARES, [1, 7, 14, 21, 27, 34]);
    assertDenseIntegers(C.FASTTRACK_DOODAD_SQUARES, 1, 40, 'FASTTRACK_DOODAD_SQUARES');
    assert.deepStrictEqual(C.FASTTRACK_START_POSITIONS, [1, 7, 14, 21, 27, 34, 1, 7]);
    assertDenseIntegers(C.FASTTRACK_START_POSITIONS, 1, 40, 'FASTTRACK_START_POSITIONS');
});

test('createDeck：冻结模板非破坏性（逐项过滤与组合）', function() {
    var template = deepFreeze(buildDeckTemplate());
    var snap = snapshotTemplate(template);

    var smallRe = [];
    for (var i = 1; i <= 13; i++) {
        smallRe.push('realEstateS' + i);
    }
    smallRe.push('propertyDamage');

    var bigRe = [];
    for (var j = 1; j <= 33; j++) {
        bigRe.push('realEstateB' + j);
    }
    bigRe.push('propertyDamage1', 'propertyDamage2');

    var stockKeys = ['stockSplit1', 'stockSplit2', 'stockSplit3', 'stockSplit4'];
    for (var s = 1; s <= 8; s++) {
        stockKeys.push('stock00' + s, 'stock10' + s, 'stock20' + s);
    }

    var cases = [
        { name: 'smallRE:false', cfg: { smallRE: false }, removals: { smallDeal: smallRe, offer: ['offer35'] } },
        { name: 'bigRE:false', cfg: { bigRE: false }, removals: { bigDeal: bigRe, offer: ['offer2', 'offer3', 'offer4', 'offer7', 'offer9', 'offer15', 'offer17', 'offer18', 'offer20', 'offer21', 'offer23', 'offer27', 'offer34', 'offer36', 'offer40', 'offer41'] } },
        { name: 'stocks:false', cfg: { stocks: false }, removals: { smallDeal: stockKeys } },
        { name: 'coins:false', cfg: { coins: false }, removals: { smallDeal: ['coin1', 'coin2'], offer: ['offer43', 'offer44'] } },
        { name: 'companies:false', cfg: { companies: false }, removals: { smallDeal: ['companyS1', 'companyS2'], bigDeal: ['automatedBusinessB1', 'automatedBusinessB2', 'automatedBusinessB3'], offer: ['offer32', 'offer33', 'offer38', 'offer42'] } }
    ];

    cases.forEach(function(c) {
        var deck = Cards.createDeck(c.cfg, template);
        assertTemplateIntact(template, snap, c.name);
        ['smallDeal', 'bigDeal', 'offer', 'doodad'].forEach(function(g) {
            assert.notStrictEqual(deck[g], template[g], c.name + ' ' + g + ' 应为独立副本分组');
            var removed = (c.removals && c.removals[g]) || [];
            var expected = Object.keys(template[g]).filter(function(k) {
                return removed.indexOf(k) === -1;
            });
            assert.deepStrictEqual(Object.keys(deck[g]).sort(), expected.sort(), c.name + ' ' + g + ' 键集合不符');
            expected.forEach(function(k) {
                assert.notStrictEqual(deck[g][k], template[g][k], c.name + ' ' + g + '.' + k + ' 应为独立卡牌副本');
                assert.deepStrictEqual(deck[g][k], template[g][k], c.name + ' ' + g + '.' + k + ' 卡牌内容应一致');
            });
            removed.forEach(function(k) {
                assert.strictEqual(deck[g][k], undefined, c.name + ' ' + g + '.' + k + ' 应被剔除');
            });
        });
    });

    var combined = Cards.createDeck({
        smallRE: false, bigRE: false, stocks: false, coins: false, companies: false,
        mutuals: true, preferredStocks: true, cds: true, limitedPartnership: true
    }, template);
    assertTemplateIntact(template, snap, 'combined');
    assert.deepStrictEqual(Object.keys(combined.smallDeal).sort(), ['cd1', 'cd2', 'keepSmall', 'mutual01', 'mutual02', 'mutual03', 'mutual04', 'mutual05', 'preferredStock1', 'preferredStock2']);
    assert.deepStrictEqual(Object.keys(combined.bigDeal).sort(), ['keepBig', 'limitedPartnershipB1', 'limitedPartnershipB2', 'limitedPartnershipB3', 'limitedPartnershipB4']);
    assert.deepStrictEqual(Object.keys(combined.offer).sort(), ['offer1', 'offer29', 'offer30', 'offer31']);
    assert.deepStrictEqual(Object.keys(combined.doodad).sort(), ['doodad1', 'doodad2']);
});

test('createDeck：空配置返回全量副本且与模板隔离', function() {
    var template = deepFreeze(buildDeckTemplate());
    var snap = snapshotTemplate(template);
    var deck = Cards.createDeck({}, template);
    assertTemplateIntact(template, snap, 'all');
    ['smallDeal', 'bigDeal', 'offer', 'doodad'].forEach(function(g) {
        assert.notStrictEqual(deck[g], template[g], g + ' 分组应复制');
        assert.deepStrictEqual(Object.keys(deck[g]).sort(), snap[g].keys, g + ' 默认不应剔除任何键');
        snap[g].keys.forEach(function(k) {
            assert.notStrictEqual(deck[g][k], snap[g].refs[k], g + '.' + k + ' 应为独立卡牌副本');
            assert.deepStrictEqual(deck[g][k], snap[g].refs[k], g + '.' + k + ' 卡牌内容应一致');
        });
    });
    delete deck.smallDeal.keepSmall;
    assert.ok(template.smallDeal.keepSmall, '删除副本键不应影响模板');
});

test('i18n：en/zh 词条键与占位符一一对应且无悬空', function() {
    var entries = I18N.getEntries();
    function coreKeys(map) {
        return Object.keys(map).filter(function(k) {
            return k.indexOf('test.') !== 0;
        }).sort();
    }
    var enKeys = coreKeys(entries.en);
    var zhKeys = coreKeys(entries.zh);
    assert.ok(enKeys.length >= 20, '核心词条数应不少于 20');
    assert.deepStrictEqual(zhKeys, enKeys, '中英词条键集合应一致');

    function placeholders(text) {
        var set = {};
        var re = /\{(\w+)\}/g;
        var m;
        while ((m = re.exec(text))) {
            set[m[1]] = true;
        }
        return Object.keys(set).sort();
    }
    enKeys.forEach(function(key) {
        var pe = placeholders(entries.en[key]);
        var pz = placeholders(entries.zh[key]);
        assert.deepStrictEqual(pz, pe, key + ' 中英占位符不一致');
        var vars = {};
        pe.forEach(function(p) {
            vars[p] = 'V_' + p;
        });
        var outEn = I18N.t(key, vars, 'en');
        var outZh = I18N.t(key, vars, 'zh');
        assert.strictEqual(/\{\w+\}/.test(outEn), false, key + ' en 渲染后存在悬空占位符: ' + outEn);
        assert.strictEqual(/\{\w+\}/.test(outZh), false, key + ' zh 渲染后存在悬空占位符: ' + outZh);
    });
});

test('i18n：缺失 zh 回退 en、缺失词条回退 key、{name}/{1} 插值', function() {
    I18N.addEntries('en', {
        'test.enOnly': 'Only English {name}',
        'test.ordinal': 'Player {1} got {0} coins'
    });
    assert.strictEqual(I18N.t('test.enOnly', { name: 'Alice' }, 'zh'), 'Only English Alice');
    assert.strictEqual(I18N.t('test.enOnly', { name: 'Bob' }, 'en'), 'Only English Bob');
    assert.strictEqual(I18N.t('test.missingKey', { name: 'Alice' }, 'zh'), 'test.missingKey');
    assert.strictEqual(I18N.t('test.missingKey', {}, 'en'), 'test.missingKey');
    assert.strictEqual(I18N.t('test.ordinal', { 0: '10', 1: 'Bob' }, 'en'), 'Player Bob got 10 coins');
    assert.strictEqual(I18N.t('test.ordinal', [10, 'Bob'], 'en'), 'Player Bob got 10 coins');
    assert.strictEqual(I18N.t('test.enOnly', {}, 'en'), 'Only English {name}');
});

// ---------- 12. 回归契约补充：AI 决策与边界 ----------
test('AI：offerLoan 强制格位与非强制格位', function() {
    var state = makeAiState();
    [1, 9, 17, 19].forEach(function(pos) {
        var r = AI.decideNextAction(state, { phase: 'ratrace', card: 'offerLoan', cash: 0, position: pos });
        assert.strictEqual(r.type, 'borrowLoan', '强制格位 ' + pos + ' 应借款');
    });
    [0, 2, 3, 5, 7, 11, 13, 15, 21, 23].forEach(function(pos) {
        var r = AI.decideNextAction(state, { phase: 'ratrace', card: 'offerLoan', cash: 0, position: pos });
        assert.strictEqual(r.type, 'declineLoan', '非强制格位 ' + pos + ' 应拒绝');
    });
    state.players[0].position = 17;
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'offerLoan', cash: 0 }).type, 'borrowLoan');
    state.players[0].position = 3;
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'offerLoan', cash: 0 }).type, 'declineLoan');
});

test('AI：stockForm 表单分支（wantShares>0 / 0）', function() {
    var state = makeAiState();
    assert.deepStrictEqual(
        AI.decideNextAction(state, { phase: 'ratrace', card: 'stockForm', sharesInputVisible: true, pendingShares: 12 }),
        { type: 'buyStock', shares: 12 }
    );
    assert.deepStrictEqual(
        AI.decideNextAction(state, { phase: 'ratrace', card: 'stockForm', sharesInputVisible: true, pendingShares: 0 }),
        { type: 'done' }
    );
    assert.deepStrictEqual(
        AI.decideNextAction(state, { phase: 'ratrace', card: 'stockForm', sharesInputVisible: true }),
        { type: 'done' }
    );
    assert.strictEqual(
        AI.decideNextAction(state, { phase: 'ratrace', card: 'stockForm', sharesInputVisible: false, pendingShares: 5 }).type,
        'noop'
    );
});

test('AI：opportunity 现金阈值与 assetDeal 回报率', function() {
    var state = makeAiState();
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'opportunity', cash: 20000 }).type, 'chooseBigDeal');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'opportunity', cash: 19999 }).type, 'chooseSmallDeal');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'opportunity', cash: 0 }).type, 'chooseSmallDeal');

    var boundaryBuy = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'assetDeal', cash: 1300,
        deal: { type: 'Real Estate', downPayment: 1000, cashFlow: 10 }
    });
    assert.strictEqual(boundaryBuy.type, 'buy', 'cf*12/down = 0.12 边界应买入');
    var lowRatio = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'assetDeal', cash: 1300,
        deal: { type: 'Real Estate', downPayment: 1000, cashFlow: 9 }
    });
    assert.strictEqual(lowRatio.type, 'pass', 'cf*12/down = 0.108 应放弃');
    var marginFail = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'assetDeal', cash: 1299,
        deal: { type: 'Real Estate', downPayment: 1000, cashFlow: 10 }
    });
    assert.strictEqual(marginFail.type, 'pass', '现金余量不足 300 应放弃');
    var noCashFlow = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'assetDeal', cash: 10000,
        deal: { type: 'Real Estate', downPayment: 1000, cashFlow: 0 }
    });
    assert.strictEqual(noCashFlow.type, 'pass');
    var zeroDown = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'assetDeal', cash: 10000,
        deal: { type: 'Real Estate', downPayment: 0, cashFlow: 100 }
    });
    assert.strictEqual(zeroDown.type, 'pass');
});

test('AI：assetDeal coin 半现金规则', function() {
    var state = makeAiState();
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'assetDeal', cash: 1000, deal: { type: 'coin', cost: 500 } }).type, 'buy');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'assetDeal', cash: 1000, deal: { type: 'coin', cost: 501 } }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'assetDeal', cash: 1000, deal: { type: 'coin', cost: 500.5 } }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'assetDeal', cash: 0, deal: { type: 'coin', cost: 10 } }).type, 'pass');
});

test('AI：stockPick 存单、个股仓位与低价阈值', function() {
    var state = makeAiState();
    var cdBuy = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 1000,
        deal: { type: 'Certificate of Deposit', price: 600, range: '$500 to $1000' }
    });
    assert.deepStrictEqual(cdBuy, { type: 'buyStock', shares: 1 });
    var cdPass = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 1000,
        deal: { type: 'Certificate of Deposit', price: 601, range: '$500 to $1000' }
    });
    assert.strictEqual(cdPass.type, 'pass');

    var stockBuy = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 5000,
        deal: { type: 'Stock', price: 10, range: '5-30' }
    });
    assert.deepStrictEqual(stockBuy, { type: 'buyStock', shares: 175 });
    var stockPass = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 5000,
        deal: { type: 'Stock', price: 20, range: '5-30' }
    });
    assert.strictEqual(stockPass.type, 'pass');
    var noRange = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 5000,
        deal: { type: 'Stock', price: 50 }
    });
    assert.deepStrictEqual(noRange, { type: 'buyStock', shares: 35 });
    var noShares = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 10,
        deal: { type: 'Stock', price: 10, range: '5-30' }
    });
    assert.strictEqual(noShares.type, 'pass');
});

test('AI：fasttrack / roll / noop 分支', function() {
    var state = makeAiState();
    assert.strictEqual(AI.decideNextAction(state, {
        phase: 'fasttrack', card: 'fastTrackOpportunity', cash: 121000,
        deal: { cost: 120000, cashFlow: 5000 }
    }).type, 'buy');
    assert.strictEqual(AI.decideNextAction(state, {
        phase: 'fasttrack', card: 'fastTrackOpportunity', cash: 120999,
        deal: { cost: 120000, cashFlow: 5000 }
    }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, {
        phase: 'fasttrack', card: 'fastTrackOpportunity', cash: 200000,
        deal: { cost: 120000, cashFlow: 0 }
    }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, { inFastTrack: true, card: 'enterFastTrack' }).type, 'enterFastTrack');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'fasttrack', card: 'enterFastTrack' }).type, 'enterFastTrack');
    ['fastTrackDoodad', 'fastTrackDream', 'fastTrackRoll', 'winContinue'].forEach(function(card) {
        assert.strictEqual(AI.decideNextAction(state, { phase: 'fasttrack', card: card }).type, 'roll');
    });
    assert.strictEqual(AI.decideNextAction(state, { phase: 'fasttrack', card: 'endTurn' }).type, 'endTurn');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'roll' }).type, 'roll');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'done' }).type, 'done');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'doodad' }).type, 'pay');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'charity' }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, {}).type, 'noop');
    assert.strictEqual(AI.decideNextAction(state, { phase: 'ratrace', card: 'unknownCard' }).type, 'noop');
});

test('AI：边界态（players 空、currentPlayer 越界、cash=0）不抛异常', function() {
    var emptyState = { players: [], currentPlayer: 1 };
    assert.strictEqual(AI.decideNextAction(emptyState, { card: 'roll' }).type, 'roll');
    assert.strictEqual(AI.decideNextAction(emptyState, { card: 'opportunity', cash: 0 }).type, 'chooseSmallDeal');
    assert.strictEqual(AI.decideNextAction(emptyState, { card: 'offerLoan', cash: 0, position: 1 }).type, 'borrowLoan');
    assert.strictEqual(AI.decideNextAction(emptyState, {}).type, 'noop');

    var state = makeAiState();
    state.currentPlayer = 99;
    assert.strictEqual(AI.decideNextAction(state, { card: 'roll' }).type, 'roll');
    assert.strictEqual(AI.decideNextAction(state, { card: 'assetDeal', cash: 0, deal: { type: 'coin', cost: 10 } }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, { card: 'stockPick', cash: 0, deal: { type: 'Stock', price: 10, range: '5-30' } }).type, 'pass');
    assert.strictEqual(AI.decideNextAction(state, { card: 'assetDeal', cash: 0, deal: { type: 'Real Estate', downPayment: 1000, cashFlow: 100 } }).type, 'pass');
    state.currentPlayer = 0;
    assert.strictEqual(AI.decideNextAction(state, { card: 'roll' }).type, 'roll');
});

test('AI：真实牌面范围 "$10 to $30" 上界解析（疑似缺陷复现）', function() {
    var state = makeAiState();
    var r = AI.decideNextAction(state, {
        phase: 'ratrace', card: 'stockPick', cash: 5000,
        deal: { type: 'Stock', price: 20, range: '$10 to $30' }
    });
    assert.strictEqual(r.type, 'pass', 'price 20 超过 $30 上界的 55%，应 pass；实际 ' + JSON.stringify(r));
});

// ---------- 13. 回归契约补充：finance / storage / jobTitle ----------
test('finance：liability-retail 校验与扣款语义（旧版固定扣 1000）', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2].slice()); // Doctor: retailDebt 1000 / retailPayment 50
    p.cash = 999;
    var fail = F.payLiability(p, 'liability-retail');
    assert.deepStrictEqual(fail, { ok: false, reason: 'not enough funds' });
    assert.strictEqual(p.cash, 999);
    assert.strictEqual(p.jobTitle[7], 50);
    assert.strictEqual(p.jobTitle[12], 1000);

    p.jobTitle[7] = 200;
    p.jobTitle[12] = 2500;
    p.cash = 3000;
    var ok = F.payLiability(p, 'liability-retail');
    assert.deepStrictEqual(ok, { ok: true });
    assert.strictEqual(p.cash, 2000, '校验按 retailDebt，扣款沿用旧版固定 1000');
    assert.strictEqual(p.jobTitle[7], 0);
    assert.strictEqual(p.jobTitle[12], 0);
    assert.strictEqual(p.jobTitle.length, 13);

    var p2 = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    p2.cash = 1000;
    assert.strictEqual(F.payLiability(p2, 'liability-retail').ok, true);
    assert.strictEqual(p2.cash, 0);
});

test('finance：buyStock 同 id 合并与余额不足不扣款', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    p.cash = 1000;
    var deal = { id: 's1', symbol: 'AAA', price: 40 };
    var r1 = F.buyStock(p, deal, 10);
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.cost, 400);
    assert.strictEqual(p.cash, 600);
    var r2 = F.buyStock(p, deal, 5);
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(p.cash, 400);
    assert.strictEqual(p.stockAssets.length, 1);
    assert.strictEqual(p.stockAssets[0].shares, 15);
    var r3 = F.buyStock(p, deal, 11);
    assert.strictEqual(r3.ok, false);
    assert.strictEqual(r3.reason, 'not enough funds');
    assert.strictEqual(p.cash, 400);
    assert.strictEqual(p.stockAssets[0].shares, 15);
});

test('finance：sellStock 上限裁剪、清仓移除与选中标记清理', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    p.stockAssets = [
        { id: 'a', symbol: 'AAA', shares: 3, selected: true, highlight: 'on' },
        { id: 'b', symbol: 'BBB', shares: 2, selected: false, highlight: 'on' }
    ];
    var r1 = F.sellStock(p, { price: 10 }, 99, 0);
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.shares, 3);
    assert.strictEqual(r1.revenue, 30);
    assert.strictEqual(p.cash, 30);
    assert.strictEqual(p.stockAssets.length, 1);
    assert.strictEqual(p.stockAssets[0].id, 'b');
    assert.strictEqual(p.stockAssets[0].shares, 2);
    assert.strictEqual(p.stockAssets[0].selected, false);
    assert.strictEqual(p.stockAssets[0].highlight, 'off');

    var r2 = F.sellStock(p, { price: 10 }, 0, 0);
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.shares, 1);
    assert.strictEqual(p.stockAssets[0].shares, 1);
    assert.strictEqual(p.stockAssets[0].selected, false);
    assert.strictEqual(p.stockAssets[0].highlight, 'off');

    p.stockAssets[0].selected = false;
    var r3 = F.sellStock(p, { price: 10 }, 1);
    assert.strictEqual(r3.ok, false);
    assert.strictEqual(r3.reason, 'no selection');
    p.stockAssets[0].selected = true;
    var r4 = F.sellStock(p, { price: 10 }, 1);
    assert.strictEqual(r4.ok, true);
    assert.strictEqual(r4.shares, 1);
    assert.strictEqual(p.stockAssets.length, 0);
});

test('finance：stockSplit 取整与仅影响匹配 symbol', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    p.stockAssets = [
        { symbol: 'AAA', shares: 3, selected: true, highlight: 'on' },
        { symbol: 'AAA', shares: 5, selected: false, highlight: 'off' },
        { symbol: 'BBB', shares: 3, selected: false, highlight: 'on' }
    ];
    F.stockSplit(p, 'AAA', 'split');
    assert.strictEqual(p.stockAssets[0].shares, 6);
    assert.strictEqual(p.stockAssets[1].shares, 10);
    assert.strictEqual(p.stockAssets[2].shares, 3);
    F.stockSplit(p, 'AAA', 'reverse');
    assert.strictEqual(p.stockAssets[0].shares, 3);
    assert.strictEqual(p.stockAssets[1].shares, 5);
    p.stockAssets[0].shares = 3;
    p.stockAssets[1].shares = 1;
    F.stockSplit(p, 'AAA', 'reverse');
    assert.strictEqual(p.stockAssets[0].shares, 2, '3/2 取整为 2');
    assert.strictEqual(p.stockAssets[1].shares, 1, '1/2 取整为 1');
    F.stockSplit(p, 'AAA', 'unknown');
    assert.strictEqual(p.stockAssets[0].shares, 2);
    assert.strictEqual(p.stockAssets[1].shares, 1);
    assert.strictEqual(p.stockAssets[2].shares, 3);
});

test('storage：空档、空字符串与损坏 JSON 回退默认值', function() {
    var inputs = [
        { save: null, arr: null },
        { save: '', arr: '' },
        { save: '{bad', arr: 'not-json' },
        { save: 'null', arr: 'null' }
    ];
    inputs.forEach(function(input, idx) {
        var r = Storage.deserializeState(input.save, input.arr);
        assert.deepStrictEqual(r.players, [], 'case ' + idx + ' players');
        assert.strictEqual(r.pCount, 0, 'case ' + idx + ' pCount');
        assert.strictEqual(r.turnCount, 1, 'case ' + idx + ' turnCount');
        assert.strictEqual(r.currentPlayer, 1, 'case ' + idx + ' currentPlayer');
        assert.strictEqual(r.dreamPhaseOn, false, 'case ' + idx + ' dreamPhaseOn');
        assert.strictEqual(r.remainingPlayers, 0, 'case ' + idx + ' remainingPlayers');
    });
});

test('storage：越界 currentPlayer 应回退到有效范围（疑似缺陷复现）', function() {
    var players = [
        { jobTitle: C.SCENARIO_CHOICES[10].slice(), name: 'A', cash: 1 },
        { jobTitle: C.SCENARIO_CHOICES[4].slice(), name: 'B', cash: 2 }
    ];
    function loadWith(current) {
        var save = JSON.stringify({ players: players, pCount: 2, turnCount: 3, currentPlayer: current, dreamPhaseOn: false });
        return Storage.deserializeState(save, null);
    }
    assert.strictEqual(loadWith(2).currentPlayer, 2, '合法 currentPlayer 应保留');
    var actual = [loadWith(99).currentPlayer, loadWith(0).currentPlayer, loadWith(-2).currentPlayer];
    assert.deepStrictEqual(actual, [1, 1, 1], 'currentPlayer 越界(99/0/-2)未回退，实际为 ' + JSON.stringify(actual));
});

test('jobTitle：结算与读档后保持 13 元组且数值列仍为有限数', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[10].slice()); // Teacher (K-12)
    p.cash = 100000;
    p.fastTrack = false;
    var original = p.jobTitle.slice();
    F.takeLoan(p, 1234);
    F.calcLoanPayment(p);
    F.calcPayday(p);
    assert.deepStrictEqual(p.jobTitle, original, '收支/借款计算不应改写 jobTitle');
    F.repayLoan(p, 'liability-mortgage', 100);
    assert.strictEqual(p.jobTitle.length, 13);
    assert.strictEqual(p.jobTitle[0], 'Teacher (K-12)');
    assert.strictEqual(p.jobTitle[9], original[9] - 100);
    for (var i = 1; i < 13; i++) {
        assert.strictEqual(typeof p.jobTitle[i], 'number');
        assert.ok(Number.isFinite(p.jobTitle[i]));
    }

    var p2 = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    p2.cash = 300000;
    F.payLiability(p2, 'liability-mortgage');
    assert.strictEqual(p2.jobTitle.length, 13, '还款后元组不应被截断');
    assert.strictEqual(p2.jobTitle[0], 'Doctor (MD)');
    for (var j = 1; j < 13; j++) {
        assert.strictEqual(typeof p2.jobTitle[j], 'number');
        assert.ok(Number.isFinite(p2.jobTitle[j]));
    }

    var snap = Storage.buildSnapshot({ players: [p], pCount: '1', turnCount: 2, currentPlayer: 1, dreamPhaseOn: false });
    var loaded = Storage.deserializeState(snap.saveState, snap.playerArray);
    var q = loaded.players[0];
    assert.strictEqual(q.jobTitle.length, 13);
    assert.deepStrictEqual(q.jobTitle, p.jobTitle);
    F.calcPayday(q);
    assert.strictEqual(q.jobTitle.length, 13);
    assert.ok(Number.isFinite(q.payday));
});

test('createPlayer：jobTitle 与 SCENARIO_CHOICES 引用隔离且职业表冻结', function() {
    var tuple = C.SCENARIO_CHOICES[0];
    var originalMortgage = tuple[9];
    var p = E.createPlayer(tuple);
    assert.strictEqual(p.jobTitle === tuple, false);
    assert.strictEqual(Object.isFrozen(tuple), true);
    assert.strictEqual(Object.isFrozen(C.SCENARIO_CHOICES), true);
    p.jobTitle[9] = 1;
    assert.strictEqual(tuple[9], originalMortgage);
});

test('AI：offer 结算确认与破产变卖资产选择', function() {
    var state = makeAiState();
    state.players[0].realEstateAssets = [{ id: 'r1' }, { id: 'r2' }];
    assert.deepStrictEqual(AI.decideNextAction(state, { card: 'offer' }), { type: 'sellAsset', index: 0 });
    assert.deepStrictEqual(AI.decideNextAction(state, { card: 'offer', assetIndex: 1 }), { type: 'sellAsset', index: 1 });
    assert.deepStrictEqual(AI.decideNextAction(state, { card: 'bankruptcySale', eligibleIndexes: [1] }), { type: 'sellAsset', index: 1 });
    assert.deepStrictEqual(AI.decideNextAction(state, { card: 'offerSettlement' }), { type: 'confirmSettlement' });
    assert.deepStrictEqual(AI.decideNextAction(state, { card: 'bankruptcySettlement' }), { type: 'confirmSettlement' });
    state.players[0].realEstateAssets = [];
    assert.strictEqual(AI.decideNextAction(state, { card: 'bankruptcy' }).type, 'noop');
    assert.strictEqual(AI.decideNextAction(null, { card: 'offer' }).type, 'noop');
});

test('finance：非法金额、超额还款与旧 offer 字段保护', function() {
    var p = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    p.cash = 1000;
    assert.deepStrictEqual(F.takeLoan(p, -100), { loan: 0, payment: 0 });
    assert.deepStrictEqual(F.takeLoan(p, 'abc'), { loan: 0, payment: 0 });
    assert.strictEqual(p.cash, 1000);
    assert.strictEqual(p.loans, 0);

    var buy = F.buyStock(p, { id: 'x', price: 10 }, -2);
    assert.strictEqual(buy.ok, false);
    assert.strictEqual(p.cash, 1000);
    buy = F.buyStock(p, { id: 'x', price: 10 }, NaN);
    assert.strictEqual(buy.ok, false);
    assert.strictEqual(p.stockAssets.length, 0);

    p.loans = 100;
    p.cash = 1000;
    var repaid = F.repayLoan(p, 'liability-loans', 150);
    assert.strictEqual(repaid.repaid, 100);
    assert.strictEqual(p.loans, 0);
    assert.strictEqual(p.cash, 900);
    var negative = F.repayLoan(p, 'liability-loans', -50);
    assert.strictEqual(negative.repaid, 0);
    assert.strictEqual(p.cash, 900);

    var asset = { downPayment: 2001, mortgage: 1000, cashFlow: 100, id: 'r' };
    p.realEstateAssets = [asset];
    var settlement = F.settlementFor(p, 0, { type: '3Br/2Ba', offer: 5000.4 }, false);
    assert.strictEqual(settlement.settlement, 4000, '旧牌面 offer 字段应回退并取整');
    var invalid = F.settlementFor(p, 0, {}, true);
    assert.strictEqual(invalid.settlement, 1001);
});

// ---------- 汇总 ----------
console.log('');
if (failed > 0) {
    console.error('失败：' + failed + ' 项，通过：' + passed + ' 项');
    process.exit(1);
} else {
    console.log('通过：' + passed + ' 项，失败：0 项。CORE 单元测试全部通过。');
}
