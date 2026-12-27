/* Step 4a 仪表盘 ViewModel 最小回归；运行：node scripts/test-dashboard.js */
'use strict';

const assert = require('assert');
const VM = require('../js/dashboard-viewmodel');

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        passed++;
        console.log('  ok  ' + name);
    } catch (error) {
        failed++;
        console.error('FAIL  ' + name);
        console.error(error && error.stack ? error.stack : error);
    }
}

function player(overrides) {
    return Object.assign({
        name: 'Player 1',
        cash: 1200,
        totalIncome: 5000,
        totalExpenses: 3000,
        payday: 2000,
        passiveIncome: 600,
        finished: false
    }, overrides || {});
}

console.log('== 仪表盘 ViewModel 回归 ==');

test('空 players 与越界 currentPlayer 安全返回', function() {
    [0, 99, undefined, 'bad'].forEach(function(currentPlayer) {
        const state = VM.createViewModel({ players: [], currentPlayer });
        assert.strictEqual(state.player, null);
        assert.strictEqual(state.currentPlayerIndex, -1);
        assert.strictEqual(state.cash, 0);
        assert.strictEqual(state.payday, 0);
        assert.strictEqual(state.passiveRatio, 0);
        assert.strictEqual(state.deal, null);
        assert.strictEqual(state.settlement, null);
        assert.strictEqual(state.finished, false);
        assert.strictEqual(state.capabilities.trade.status, 'hidden');
    });

    const outOfRange = VM.createViewModel({
        players: [player()],
        currentPlayer: 99
    });
    assert.strictEqual(outOfRange.player, null);
    assert.strictEqual(outOfRange.remainingPlayers, 1);
});

test('KPI 与被动收入比率只读选择且不修改玩家', function() {
    const source = player();
    const snapshot = JSON.parse(JSON.stringify(source));
    const deal = { name: 'House', cost: 100 };
    const state = VM.createViewModel({
        players: [source],
        currentPlayer: 1,
        currentDeal: deal
    });

    assert.strictEqual(state.cash, 1200);
    assert.strictEqual(state.totalIncome, 5000);
    assert.strictEqual(state.totalExpenses, 3000);
    assert.strictEqual(state.payday, 2000);
    assert.strictEqual(state.passiveIncome, 600);
    assert.strictEqual(state.passiveRatio, 0.2);
    assert.strictEqual(state.deal, deal);
    assert.deepStrictEqual(source, snapshot);

    const zeroExpenses = VM.createViewModel({
        players: [player({ totalExpenses: 0, passiveIncome: 100 })],
        currentPlayer: 1
    });
    assert.strictEqual(zeroExpenses.passiveRatio, 0);
});

test('currentSettlement 优先，settlementOffer 回退', function() {
    const first = VM.createViewModel({
        players: [player()],
        currentPlayer: 1,
        currentSettlement: 4500,
        settlementOffer: 2000
    });
    assert.strictEqual(first.settlement, 4500);

    const second = VM.createViewModel({
        players: [player()],
        currentPlayer: 1,
        currentSettlement: null,
        settlementOffer: 2000
    });
    assert.strictEqual(second.settlement, 2000);
});

test('remainingPlayers 原值优先，缺失时按 finished 聚合', function() {
    const players = [player(), player({ finished: true }), player()];
    const explicit = VM.createViewModel({
        players,
        currentPlayer: 1,
        remainingPlayers: 0
    });
    assert.strictEqual(explicit.remainingPlayers, 0);
    assert.strictEqual(explicit.remainingPlayersDerived, false);

    const derived = VM.createViewModel({ players, currentPlayer: 1 });
    assert.strictEqual(derived.remainingPlayers, 2);
    assert.strictEqual(derived.remainingPlayersDerived, true);
});

test('待确认动作 disabled/hidden 且带原因', function() {
    const state = VM.createViewModel({ players: [player()], currentPlayer: 1 });
    assert.deepStrictEqual(state.capabilities.sellToPlayer, {
        status: 'disabled', reason: 'enginePending'
    });
    assert.deepStrictEqual(state.capabilities.auction, {
        status: 'disabled', reason: 'enginePending'
    });
    assert.strictEqual(state.capabilities.bankruptcyOtherAssets.status, 'hidden');
    assert.strictEqual(state.capabilities.career.status, 'hidden');
    assert.strictEqual(state.capabilities.family.status, 'hidden');
    assert.strictEqual(state.capabilities.dreamRoll.status, 'hidden');
    assert.strictEqual(state.capabilities.trade.status, 'enabled');
});

test('资源槽位与断点常量完整', function() {
    const names = VM.ASSET_SLOTS.map(function(slot) { return slot.name; });
    for (let i = 1; i <= 8; i++) {
        assert.ok(names.indexOf('avatar-' + i) >= 0);
    }
    ['stage-ribbon', 'stage-house', 'stage-event', 'ft-highway'].forEach(function(name) {
        assert.ok(names.indexOf(name) >= 0);
    });
    assert.strictEqual(VM.BREAKPOINTS.desktop, 1024);
    assert.strictEqual(VM.BREAKPOINTS.mobile, 768);
});

console.log('\n通过：' + passed + ' 项，失败：' + failed + ' 项。');
if (failed > 0) {
    process.exitCode = 1;
}
