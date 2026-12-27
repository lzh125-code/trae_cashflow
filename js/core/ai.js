/*
 * js/core/ai.js — 纯函数 AI 决策（零 DOM / 零 jQuery / 零 setInterval）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.ai，Node 下 module.exports。
 * 输入 state + 当前卡片/UI 上下文（view），输出合法 Action 对象；不再轮询 DOM 可见性。
 * 决策规则与旧 APP.ai（js/index.js tick 分支）保持一致，供单元测试与跨端复用。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory();
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.ai = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    /**
     * view 结构（由适配层从可见卡片/表单映射而来）：
     * {
     *   phase: 'ratrace' | 'fasttrack',
     *   card: 'opportunity' | 'doodad' | 'downsize' | 'propertyDamage' | 'charity' |
     *         'stockForm' | 'offerLoan' | 'fastTrackOpportunity' | 'fastTrackDoodad' |
     *         'fastTrackDream' | 'winContinue' | 'none',
     *   deal: 当前卡牌数据（price/downPayment/cashFlow/cost/type/range 等）,
     *   offer: 当前 offer 卡数据,
     *   position: 玩家格位,
     *   cash: 当前玩家现金,
     *   loans: 当前玩家普通贷款额,
     *   sharesInputVisible: 股票买入表单是否已打开,
     *   forcedLoan: 当前格是否强制借款（doodad/失业/支出）
     * }
     */
    function decideNextAction(state, view) {
        var players = state && Array.isArray(state.players) ? state.players : [];
        var currentPlayer = Number(state && state.currentPlayer);
        var player = players[currentPlayer - 1] || {};
        var v = view || {};
        var card = v.card;
        var cash = Number(v.cash != null ? v.cash : player.cash) || 0;
        var deal = v.deal || {};
        var position = Number(v.position != null ? v.position : player.position) || 0;

        // 1. 缺钱被要求借款
        if (card === 'offerLoan') {
            var force = [1, 9, 17, 19].indexOf(position) > -1;
            if (force) {
                return { type: 'borrowLoan' };
            }
            return { type: 'declineLoan' };
        }
        if (card === 'doodad' && cash < Number(deal.cost) && deal.required) {
            return { type: 'borrowLoan' };
        }

        // 2. 股票买入表单已打开
        if (card === 'stockForm' && v.sharesInputVisible) {
            var wantShares = v.pendingShares || 0;
            if (wantShares > 0) {
                return { type: 'buyStock', shares: wantShares };
            }
            return { type: 'done' };
        }

        // 3. 市场 offer / 破产变卖：先选择一处房产，再确认结算。
        if (card === 'offer' || card === 'offerAssets' || card === 'bankruptcy' || card === 'bankruptcySale') {
            var assets = Array.isArray(player.realEstateAssets) ? player.realEstateAssets : [];
            var candidates = Array.isArray(v.eligibleIndexes) ? v.eligibleIndexes : null;
            var assetIndex = -1;
            if (v.assetIndex != null && assets[Number(v.assetIndex)]) {
                assetIndex = Number(v.assetIndex);
            } else if (candidates && candidates.length && assets[Number(candidates[0])]) {
                assetIndex = Number(candidates[0]);
            } else if (!candidates && assets.length > 0) {
                assetIndex = 0;
            }
            if (assetIndex >= 0) {
                return { type: 'sellAsset', index: assetIndex };
            }
            return { type: 'noop' };
        }
        if (card === 'offerSettlement' || card === 'bankruptcySettlement' || card === 'settlement') {
            return { type: 'confirmSettlement' };
        }

        // 4. 机会卡选择
        if (card === 'opportunity') {
            if (cash >= 20000) {
                return { type: 'chooseBigDeal' };
            }
            return { type: 'chooseSmallDeal' };
        }

        // 4. 资产买入（房产/企业/金币）
        if (card === 'assetDeal') {
            var down = Number(deal.downPayment) || 0;
            var cf = Number(deal.cashFlow) || 0;
            var cost = Number(deal.cost) || 0;
            if (deal.type === 'coin') {
                if (cost <= cash * 0.5) {
                    return { type: 'buy' };
                }
                return { type: 'pass' };
            }
            if (down > 0 && down <= cash - 300 && cf > 0 && (cf * 12 / down) >= 0.12) {
                return { type: 'buy' };
            }
            return { type: 'pass' };
        }

        // 5. 股票/基金/存单买入决策
        if (card === 'stockPick') {
            var price = Number(deal.price) || 0;
            var maxPrice = 0;
            if (deal.range) {
                // 提取区间内的完整数值（含千分位/小数），取最后一个作为上界；
                // 不能先删除非数字字符，否则 "$10 to $30" 会被拼成 1030。
                var rangeRe = /\$?([\d,]+(?:\.\d+)?)/g;
                var rangeMatch;
                while ((rangeMatch = rangeRe.exec(String(deal.range)))) {
                    var parsedPrice = Number(rangeMatch[1].replace(/,/g, ''));
                    if (isFinite(parsedPrice) && parsedPrice > 0) {
                        maxPrice = parsedPrice;
                    }
                }
            }
            if (price > 0) {
                if (deal.type === "Certificate of Deposit") {
                    if (price <= cash * 0.6) {
                        return { type: 'buyStock', shares: 1 };
                    }
                } else if (maxPrice === 0 || price <= maxPrice * 0.55) {
                    var shares = Math.floor((cash * 0.35) / price);
                    if (shares > 0) {
                        return { type: 'buyStock', shares: shares };
                    }
                }
            }
            return { type: 'pass' };
        }

        // 6. 支出/裁员/财产损失：支付
        if (card === 'doodad' || card === 'downsize' || card === 'propertyDamage') {
            return { type: 'pay' };
        }

        // 7. 慈善：不捐
        if (card === 'charity') {
            return { type: 'pass' };
        }

        // 8. 快车道
        if (v.phase === 'fasttrack' || v.inFastTrack) {
            if (card === 'fastTrackOpportunity') {
                var sqCost = Number(deal.cost) || 0;
                var sqCf = Number(deal.cashFlow) || 0;
                if (sqCost > 0 && sqCf > 0 && sqCost <= cash - 1000) {
                    return { type: 'buy' };
                }
                return { type: 'pass' };
            }
            if (card === 'enterFastTrack') {
                return { type: 'enterFastTrack' };
            }
            if (card === 'fastTrackDoodad' || card === 'fastTrackDream' || card === 'fastTrackRoll' || card === 'winContinue') {
                return { type: 'roll' };
            }
            if (card === 'endTurn') {
                return { type: 'endTurn' };
            }
        }

        // 9. 通用结束/完成
        if (card === 'done') {
            return { type: 'done' };
        }

        // 10. 回合开始：掷骰
        if (card === 'roll') {
            return { type: 'roll' };
        }

        return { type: 'noop' };
    }

    /** 交易估价（旧 evaluateTrade）：现金需有 200 余量，且价格 <= 现金流×12×8。 */
    function evaluateTrade(targetCash, assetCashFlow, price) {
        if (price > targetCash - 200) {
            return false;
        }
        var cf = Number(assetCashFlow) || 0;
        if (cf <= 0) {
            return false;
        }
        return price <= cf * 12 * 8;
    }

    return {
        decideNextAction: decideNextAction,
        evaluateTrade: evaluateTrade
    };
});
