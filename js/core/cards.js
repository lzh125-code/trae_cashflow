/*
 * js/core/cards.js — 非破坏性建牌（零 DOM / 零 jQuery / 零全局副作用）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.cards，Node 下 module.exports。
 * createDeck(config, template)：基于原始牌库模板生成本局工作副本，绝不修改模板数据
 * （替代旧版 OPTIONS.setup 直接 delete APP.cards 的破坏性做法）。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory();
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.cards = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    function cloneGroup(group) {
        var copy = {};
        if (!group) {
            return copy;
        }
        for (var key in group) {
            if (Object.prototype.hasOwnProperty.call(group, key)) {
                // doodad.cost 等字段会在对局中被改写，每张卡都必须独立克隆。
                copy[key] = JSON.parse(JSON.stringify(group[key]));
            }
        }
        return copy;
    }

    function removeKeys(deckGroup, keys) {
        for (var i = 0; i < keys.length; i++) {
            delete deckGroup[keys[i]];
        }
    }

    /**
     * 生成牌库工作副本。
     * config：{ smallRE, bigRE, stocks, mutuals, preferredStocks, cds, coins, limitedPartnership, companies }
     * template：{ smallDeal, bigDeal, offer, doodad }（原始牌库；仅读取，不修改）
     * 返回全新的 { smallDeal, bigDeal, offer, doodad }（分组与卡牌均为副本，模板不被对局改写）。
     */
    function createDeck(config, template) {
        var cfg = config || {};
        var deck = {
            smallDeal: cloneGroup(template.smallDeal),
            bigDeal: cloneGroup(template.bigDeal),
            offer: cloneGroup(template.offer),
            doodad: cloneGroup(template.doodad)
        };

        if (cfg.smallRE === false) {
            var smallKeys = [];
            for (var i = 1; i <= 13; i++) {
                smallKeys.push("realEstateS" + i);
            }
            smallKeys.push("propertyDamage");
            removeKeys(deck.smallDeal, smallKeys);
            removeKeys(deck.offer, ["offer35"]);
        }

        if (cfg.bigRE === false) {
            var bigKeys = [];
            for (var j = 1; j <= 33; j++) {
                bigKeys.push("realEstateB" + j);
            }
            bigKeys.push("propertyDamage1", "propertyDamage2");
            removeKeys(deck.bigDeal, bigKeys);
            removeKeys(deck.offer, [
                "offer2", "offer3", "offer4", "offer7", "offer9", "offer15", "offer17", "offer18",
                "offer20", "offer21", "offer23", "offer27", "offer34", "offer36", "offer40", "offer41"
            ]);
        }

        if (cfg.stocks === false) {
            var stockKeys = ["stockSplit1", "stockSplit2", "stockSplit3", "stockSplit4"];
            for (var s1 = 1; s1 <= 8; s1++) {
                stockKeys.push("stock00" + s1);
            }
            for (var s2 = 1; s2 <= 8; s2++) {
                stockKeys.push("stock10" + s2);
            }
            for (var s3 = 1; s3 <= 8; s3++) {
                stockKeys.push("stock20" + s3);
            }
            removeKeys(deck.smallDeal, stockKeys);
        }

        if (cfg.mutuals === false) {
            removeKeys(deck.smallDeal, ["mutual01", "mutual02", "mutual03", "mutual04", "mutual05"]);
        }

        if (cfg.preferredStocks === false) {
            removeKeys(deck.smallDeal, ["preferredStock1", "preferredStock2"]);
        }

        if (cfg.cds === false) {
            removeKeys(deck.smallDeal, ["cd1", "cd2"]);
        }

        if (cfg.coins === false) {
            removeKeys(deck.smallDeal, ["coin1", "coin2"]);
            removeKeys(deck.offer, ["offer43", "offer44"]);
        }

        if (cfg.limitedPartnership === false) {
            removeKeys(deck.bigDeal, ["limitedPartnershipB1", "limitedPartnershipB2", "limitedPartnershipB3", "limitedPartnershipB4"]);
            removeKeys(deck.offer, ["offer29", "offer30", "offer31"]);
        }

        if (cfg.companies === false) {
            removeKeys(deck.smallDeal, ["companyS1", "companyS2"]);
            removeKeys(deck.bigDeal, ["automatedBusinessB1", "automatedBusinessB2", "automatedBusinessB3"]);
            removeKeys(deck.offer, ["offer32", "offer33", "offer38", "offer42"]);
        }

        return deck;
    }

    return {
        createDeck: createDeck
    };
});
