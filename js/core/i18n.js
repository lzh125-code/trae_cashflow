/*
 * js/core/i18n.js — 显式词条表驱动的纯翻译函数（零 DOM / 零 window）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.i18n，Node 下 module.exports。
 * 核心层产出 { key, params } 事件，适配层通过 t(key, params, locale) 渲染展示文本；
 * 不再依赖 DOM 文本节点遍历或正则模式匹配（正则仅作为旧数据兜底，见 js/i18n.js）。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory();
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.i18n = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    var entries = { en: Object.create(null), zh: Object.create(null) };

    /** 注册词条：addEntries(locale, { key: text })。 */
    function addEntries(locale, map) {
        if (!entries[locale]) {
            entries[locale] = Object.create(null);
        }
        for (var key in map) {
            if (Object.prototype.hasOwnProperty.call(map, key)) {
                entries[locale][key] = map[key];
            }
        }
    }

    /** 插值：支持 {name} 命名占位与 {1} 序号占位。 */
    function format(template, vars) {
        var text = String(template == null ? '' : template);
        if (!vars) {
            return text;
        }
        return text.replace(/\{(\w+)\}/g, function(match, key) {
            var value = vars[key];
            if (value === undefined && /^\d+$/.test(key)) {
                value = vars[Number(key)];
            }
            return value === undefined ? match : String(value);
        });
    }

    /** 查找并渲染：t(key, params, locale)；缺词条时回退英文，再缺则返回 key 本身。 */
    function t(key, params, locale) {
        var loc = locale === 'zh' ? 'zh' : 'en';
        var text = entries[loc] && entries[loc][key];
        if (text === undefined && loc === 'zh') {
            text = entries.en && entries.en[key];
        }
        if (text === undefined) {
            return key;
        }
        return format(text, params);
    }

    /** 根据 i18nKey + params 构造 core 事件（供核心模块返回 events 时使用）。 */
    function event(key, params) {
        return { key: key, params: params || {} };
    }

    // ===== 核心语义词条（核心事件消息，中英双向） =====
    addEntries('en', {
        'log.roll': 'Rolled {dice}',
        'log.payday': 'Passed Payday, received ${amount}',
        'log.buyStock': 'Bought {shares} shares of {symbol}, spent ${cost}',
        'log.sellStock': 'Sold {shares} shares, received ${revenue}',
        'log.buyRealEstate': 'Bought {name}, down payment ${downPayment}',
        'log.buyBusiness': 'Bought business {name}, down payment ${downPayment}',
        'log.buyCoin': 'Bought {name}, spent ${cost}',
        'log.takeLoan': 'Borrowed ${loan} from the bank',
        'log.repayLoan': 'Repaid ${amount} of the loan',
        'log.donate': 'Donated ${donation}',
        'log.childBirth': 'New child! Monthly expense +${expense}',
        'log.bankruptcy': 'Sold asset for ${settlement} to cover debt',
        'log.ftEnter': 'Entered the Fast Track',
        'log.ftCashFlowDay': 'Cash Flow Day +${amount}',
        'log.ftOpportunity': 'Bought {title}, monthly cash flow +${cashFlow}',
        'log.ftDoodad': 'Fast Track event ({position}) settled',
        'log.ftWin': '{name} wins the game by adding over $50,000 to their Cash Flow Day!',
        'offer.settlement': 'Your Settlement: ${amount} per partnership',
        'offer.foreclosure': 'All 3Br/2Ba properties foreclosed by the bank',
        'offer.businessBoost': 'Business cash flow +${cashFlow}',
        'toast.payday': '{name} received salary +${amount}',
        'toast.aiAdded': 'An AI opponent has been added automatically',
        'log.doodadPayment': 'Paid {name} ${cost}',
        'log.downsize': 'Downsized: paid ${amount}, skipped 3 turns',
        'toast.donate': 'Donated ${donation}; roll 2 dice for the next 3 turns',
        'toast.takeLoan': 'Borrowed ${loan} from the bank (monthly payment ${payment})',
        'toast.buyRealEstate': 'Bought property: {name}, monthly cash flow +${cashFlow}',
        'toast.buyCoin': 'Bought coins: {name}',
        'toast.buyBusiness': 'Bought business: {name}',
        'toast.sellAsset': 'Sold asset for ${settlement}',
        'log.sellCoin': 'Sold coins for ${amount}',
        'log.sellRealEstate': 'Sold property for ${amount}',
        'toast.tradeFastTrackDisabled': 'Player trades are not available on the Fast Track',
        'toast.tradeNoPlayers': 'No other players are available for trading',
        'toast.tradeNoAssets': 'You have no real estate or businesses to trade',
        'toast.tradeInsufficientCash': '{name} does not have enough cash; trade cancelled',
        'toast.tradeCompleted': 'Trade completed: {from} sold {label} to {to} for ${price}',
        'log.tradeCompleted': 'Traded {label} with {to} for ${price}',
        'toast.tradeRejected': '{name} rejected the trade',
        'log.tradeRejected': 'Trade rejected by {name}'
    });

    addEntries('zh', {
        'log.roll': '掷出 {dice} 点',
        'log.payday': '经过工资日，领取 ${amount}',
        'log.buyStock': '买入 {shares} 股 {symbol}，花费 ${cost}',
        'log.sellStock': '卖出 {shares} 股，入账 ${revenue}',
        'log.buyRealEstate': '买入 {name}，首付 ${downPayment}',
        'log.buyBusiness': '买入企业 {name}，首付 ${downPayment}',
        'log.buyCoin': '买入 {name}，花费 ${cost}',
        'log.takeLoan': '向银行借款 ${loan}',
        'log.repayLoan': '偿还贷款 ${amount}',
        'log.donate': '慈善捐款 ${donation}',
        'log.childBirth': '家庭添丁！新增月支出 +${expense}',
        'log.bankruptcy': '变卖资产抵债，入账 ${settlement}',
        'log.ftEnter': '进入快车道',
        'log.ftCashFlowDay': '现金流日 +${amount}',
        'log.ftOpportunity': '买入 {title}，月现金流 +${cashFlow}',
        'log.ftDoodad': '快车道事件（{position} 格）结算完成',
        'log.ftWin': '{name} 通过让自己的现金流日收入增加超过 $50,000 赢得了游戏！',
        'offer.settlement': '你的结算：每项合伙资产 ${amount}',
        'offer.foreclosure': '所有 3Br/2Ba 房产被银行法拍',
        'offer.businessBoost': '企业现金流 +${cashFlow}',
        'toast.payday': '{name} 领取工资 +${amount}',
        'toast.aiAdded': '已自动加入一名 AI 对手陪你玩',
        'log.doodadPayment': '支出 {name} ${cost}',
        'log.downsize': '失业，支付 ${amount}，停 3 回合',
        'toast.donate': '慈善捐款 ${donation}，接下来 3 回合可掷 2 颗骰子',
        'toast.takeLoan': '向银行借款 ${loan}（月供 ${payment}）',
        'toast.buyRealEstate': '买入房产：{name}，月现金流 +${cashFlow}',
        'toast.buyCoin': '买入金币：{name}',
        'toast.buyBusiness': '买入企业：{name}',
        'toast.sellAsset': '变卖资产，入账 ${settlement}',
        'log.sellCoin': '卖出金币，入账 ${amount}',
        'log.sellRealEstate': '卖出房产，入账 ${amount}',
        'toast.tradeFastTrackDisabled': '快车道不支持玩家间交易',
        'toast.tradeNoPlayers': '没有其他玩家可以交易',
        'toast.tradeNoAssets': '你没有可交易的房产或企业',
        'toast.tradeInsufficientCash': '{name} 现金不足，交易取消',
        'toast.tradeCompleted': '交易成交：{from} 以 ${price} 把 {label} 卖给 {to}',
        'log.tradeCompleted': '与 {to} 交易：{label} 成交价 ${price}',
        'toast.tradeRejected': '{name} 拒绝了交易',
        'log.tradeRejected': '交易被 {name} 拒绝'
    });

    return {
        t: t,
        addEntries: addEntries,
        event: event,
        getEntries: function() {
            return entries;
        }
    };
});
