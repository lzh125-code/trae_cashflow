/*
 * Step 4a 仪表盘只读 ViewModel。
 * UMD：浏览器挂载 CASHFLOW_DASHBOARD.viewModel，Node 下 require。
 * 不重算利息、折旧、现金流或结算，不回写 APP / player。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory();
    } else {
        root.CASHFLOW_DASHBOARD = root.CASHFLOW_DASHBOARD || {};
        root.CASHFLOW_DASHBOARD.viewModel = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    var BREAKPOINTS = Object.freeze({
        desktop: 1024,
        mobile: 768,
        compactMin: 768,
        compactMax: 1023
    });

    var ASSET_SLOTS = Object.freeze([
        Object.freeze({ name: 'avatar-1', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-2', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-3', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-4', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-5', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-6', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-7', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'avatar-8', ratio: '1:1', kind: 'avatar' }),
        Object.freeze({ name: 'stage-ribbon', ratio: '4:1', kind: 'stage' }),
        Object.freeze({ name: 'stage-house', ratio: '16:9', kind: 'stage' }),
        Object.freeze({ name: 'stage-event', ratio: '16:9', kind: 'stage' }),
        Object.freeze({ name: 'ft-highway', ratio: '16:9', kind: 'fasttrack' })
    ]);

    function finiteNumber(value) {
        var number = Number(value);
        return Number.isFinite(number) ? number : 0;
    }

    function displayRatio(passiveIncome, totalExpenses) {
        return totalExpenses === 0 ? 0 : passiveIncome / totalExpenses;
    }

    function pendingAction() {
        return { status: 'disabled', reason: 'enginePending' };
    }

    function hiddenAction(reason) {
        return { status: 'hidden', reason: reason || 'notWired' };
    }

    function createViewModel(state) {
        state = state || {};
        var players = Array.isArray(state.players) ? state.players : [];
        var currentPlayer = Number(state.currentPlayer);
        if (!Number.isFinite(currentPlayer)) {
            currentPlayer = 0;
        } else {
            currentPlayer = Math.trunc(currentPlayer);
        }

        var currentIndex = currentPlayer - 1;
        var valid = currentIndex >= 0 && currentIndex < players.length;
        var player = valid && players[currentIndex] ? players[currentIndex] : null;
        var data = player || {};

        var passiveIncome = finiteNumber(data.passiveIncome);
        var totalExpenses = finiteNumber(data.totalExpenses);
        var remainingDerived = state.remainingPlayers == null;
        var remainingPlayers;

        if (remainingDerived) {
            remainingPlayers = players.filter(function(item) {
                return item && item.finished !== true;
            }).length;
        } else {
            remainingPlayers = state.remainingPlayers;
        }

        var deal = state.currentDeal == null ? null : state.currentDeal;
        var settlement = state.currentSettlement != null
            ? state.currentSettlement
            : (state.settlementOffer == null ? null : state.settlementOffer);

        var playerStrip = players.map(function(item, index) {
            var itemData = item || {};
            var itemExpenses = finiteNumber(itemData.totalExpenses);
            var itemPassive = finiteNumber(itemData.passiveIncome);
            return {
                number: index + 1,
                name: itemData.name || ('P' + (index + 1)),
                isAI: itemData.isAI === true,
                finished: itemData.finished === true,
                fastTrack: itemData.fastTrack === true,
                passiveRatio: displayRatio(itemPassive, itemExpenses)
            };
        });

        return {
            locale: state.locale === 'zh' ? 'zh' : 'en',
            currentPlayer: currentPlayer,
            currentPlayerIndex: valid ? currentIndex : -1,
            player: player,
            playerStrip: playerStrip,
            cash: finiteNumber(data.cash),
            totalIncome: finiteNumber(data.totalIncome),
            totalExpenses: totalExpenses,
            payday: finiteNumber(data.payday),
            passiveIncome: passiveIncome,
            passiveRatio: displayRatio(passiveIncome, totalExpenses),
            deal: deal,
            settlement: settlement,
            finished: player ? player.finished === true : false,
            remainingPlayers: remainingPlayers,
            remainingPlayersDerived: remainingDerived,
            capabilities: {
                trade: player
                    ? { status: 'enabled' }
                    : hiddenAction('noPlayer'),
                sellToPlayer: pendingAction(),
                auction: pendingAction(),
                bankruptcyOtherAssets: hiddenAction('bankruptcyFlowPending'),
                career: hiddenAction('notWired'),
                family: hiddenAction('notWired'),
                dreamRoll: hiddenAction('notWired')
            }
        };
    }

    return {
        createViewModel: createViewModel,
        BREAKPOINTS: BREAKPOINTS,
        ASSET_SLOTS: ASSET_SLOTS
    };
});
