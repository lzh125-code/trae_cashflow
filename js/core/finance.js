/*
 * js/core/finance.js — 纯财务计算与交易结算（零 DOM / 零 jQuery / 零全局副作用）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.finance，Node 下 module.exports。
 * 所有金额写入均以 Math.round 整数化（延续旧版"整数美分"基准），禁止浮点长尾入库。
 * 函数原地更新传入的 player 对象（与旧 js/index.js 行为一致），并返回结构化结果/事件。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory();
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.finance = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    var JOB = { TITLE: 0, SALARY: 1, SAVINGS: 2, TAXES: 3, MORTGAGE_PAYMENT: 4, CAR_PAYMENT: 5, CREDIT_PAYMENT: 6, RETAIL_PAYMENT: 7, OTHER_EXPENSES: 8, MORTGAGE: 9, CAR_LOAN: 10, CREDIT_DEBT: 11, RETAIL_DEBT: 12 };

    function money(value) {
        return Math.round(value);
    }

    /**
     * 保险 = 收入 × (8% + 1%×孩子数)，取整。
     * 旧版仅在 hasInsurance 且调用 getExpenses 时才会重算保险；此处同样由 calcExpenses 触发。
     */
    function calcInsurance(player) {
        var income = calcIncome(player);
        var rate = 0.08 + 0.01 * (player.children || 0);
        player.insurance = money(income * rate);
        return player.insurance;
    }

    /**
     * 总收入 = 月薪 + 资产现金流 + 股息（股息取整）；快车道时总收入 = cashFlowDay。
     * 写 totalIncome / passiveIncome / fastTrackIncome，返回 totalIncome。
     */
    function calcIncome(player) {
        var salary = player.jobTitle[JOB.SALARY];
        var dividends = 0;
        var assetIncome = 0;
        var fastTrackIncome = 0;

        var stockArr = player.stockAssets || [];
        var realEstateArr = player.realEstateAssets || [];
        var businessArr = player.businessAssets || [];
        var ftArr = player.fastTrackAssets || [];

        for (var i = 0; i < stockArr.length; i++) {
            if (stockArr[i].type === "Preferred Stock" || stockArr[i].type === "Certificate of Deposit") {
                dividends += money(stockArr[i].shares * stockArr[i].dividend);
            }
        }
        for (var j = 0; j < realEstateArr.length; j++) {
            if (realEstateArr[j].cashFlow) {
                assetIncome += realEstateArr[j].cashFlow;
            }
        }
        for (var k = 0; k < businessArr.length; k++) {
            if (businessArr[k].cashFlow) {
                assetIncome += businessArr[k].cashFlow;
            }
        }
        for (var m = 0; m < ftArr.length; m++) {
            if (ftArr[m].cashFlow) {
                fastTrackIncome += ftArr[m].cashFlow;
            }
        }

        if (player.fastTrack === false) {
            player.totalIncome = salary + assetIncome + dividends;
            player.passiveIncome = assetIncome + dividends;
        } else {
            player.totalIncome = player.cashFlowDay;
            player.fastTrackIncome = player.cashFlowDay;
        }
        player.assetIncome = assetIncome;
        return player.totalIncome;
    }

    /**
     * 总支出 = 税 + 房贷 + 车贷 + 信用卡 + 零售 + 其他 + 孩子 + 贷款月供 + 船贷 + 保险；
     * 快车道时总支出 = 0。有保险时先重算保险。
     */
    function calcExpenses(player) {
        if (player.hasInsurance === true) {
            calcInsurance(player);
        }

        if (player.fastTrack === true) {
            player.totalExpenses = 0;
            return 0;
        }

        var expenses =
            player.jobTitle[JOB.TAXES] +
            player.jobTitle[JOB.MORTGAGE_PAYMENT] +
            player.jobTitle[JOB.CAR_PAYMENT] +
            player.jobTitle[JOB.CREDIT_PAYMENT] +
            player.jobTitle[JOB.RETAIL_PAYMENT] +
            player.jobTitle[JOB.OTHER_EXPENSES] +
            (player.childExpense || 0) +
            (player.loanPayment || 0) +
            (player.boatPayment || 0) +
            (player.insurance || 0);

        player.totalExpenses = expenses;
        return expenses;
    }

    /** 月现金流 = 总收入 - 总支出；快车道时 = cashFlowDay。写 payday。 */
    function calcPayday(player) {
        if (player.fastTrack === true) {
            player.payday = player.cashFlowDay;
            return player.payday;
        }
        var income = calcIncome(player);
        var expenses = calcExpenses(player);
        player.payday = income - expenses;
        return player.payday;
    }

    /** 贷款月供 = 贷款额 × 10%，取整。写 loanPayment。 */
    function calcLoanPayment(player) {
        player.loanPayment = money(player.loans * 0.1);
        return player.loanPayment;
    }

    /** 新增孩子月支出 = 月收入 × 5.6%，取整（只计算，不写入）。 */
    function calcChildExpense(player) {
        return money(player.totalIncome * 0.056);
    }

    /** 银行借款：贷款入账，现金入账。 */
    function takeLoan(player, amount) {
        var loan = Number(amount);
        if (!isFinite(loan) || loan < 0) {
            loan = 0;
        }
        loan = money(loan);
        player.loans += loan;
        player.cash += loan;
        return { loan: loan, payment: money(loan * 0.1) };
    }

    /** 还款（房贷/船贷/普通贷款）：按 loanId 分支。amount 为本次还款额。 */
    function repayLoan(player, loanId, amount) {
        var loan = Number(amount);
        if (!isFinite(loan) || loan < 0) {
            loan = 0;
        }
        loan = money(loan);
        var outstanding;

        if (loanId === "liability-mortgage") {
            outstanding = Math.max(0, Number(player.jobTitle[JOB.MORTGAGE]) || 0);
            loan = Math.min(loan, outstanding);
            player.cash -= loan;
            player.jobTitle[JOB.MORTGAGE] = outstanding - loan;
            if (player.jobTitle[JOB.MORTGAGE] <= 0) {
                player.jobTitle[JOB.MORTGAGE_PAYMENT] = 0;
                player.jobTitle[JOB.MORTGAGE] = 0;
            }
        } else if (loanId === "liability-boat") {
            outstanding = Math.max(0, Number(player.boatLoan) || 0);
            loan = Math.min(loan, outstanding);
            player.cash -= loan;
            player.boatLoan = outstanding - loan;
            if (player.boatLoan <= 0) {
                player.boatLoan = 0;
                player.boatPayment = 0;
            }
        } else {
            outstanding = Math.max(0, Number(player.loans) || 0);
            loan = Math.min(loan, outstanding);
            player.loans = outstanding - loan;
            player.cash -= loan;
        }
        return { repaid: loan };
    }

    /**
     * 全额偿还负债（pay 按钮逻辑）：
     * 房贷/车贷/信用卡/零售/普通贷款/船贷。返回 { ok, reason }，ok=false 表示资金不足。
     * 普通贷款走 repayLoan(贷款额来自适配层传入 amount)。
     */
    function payLiability(player, loanId, amount) {
        switch (loanId) {
            case "liability-mortgage":
                if (player.cash < player.jobTitle[JOB.MORTGAGE]) {
                    return { ok: false, reason: "not enough funds" };
                }
                player.cash -= player.jobTitle[JOB.MORTGAGE];
                player.jobTitle[JOB.MORTGAGE_PAYMENT] = 0;
                player.jobTitle[JOB.MORTGAGE] = 0;
                return { ok: true };
            case "liability-car":
                if (player.cash < player.jobTitle[JOB.CAR_LOAN]) {
                    return { ok: false, reason: "not enough funds" };
                }
                player.cash -= player.jobTitle[JOB.CAR_LOAN];
                player.jobTitle[JOB.CAR_PAYMENT] = 0;
                player.jobTitle[JOB.CAR_LOAN] = 0;
                return { ok: true };
            case "liability-credit":
                if (player.cash < player.jobTitle[JOB.CREDIT_DEBT]) {
                    return { ok: false, reason: "not enough funds" };
                }
                player.cash -= player.jobTitle[JOB.CREDIT_DEBT];
                player.jobTitle[JOB.CREDIT_PAYMENT] = 0;
                player.jobTitle[JOB.CREDIT_DEBT] = 0;
                return { ok: true };
            case "liability-retail":
                if (player.cash < player.jobTitle[JOB.RETAIL_DEBT]) {
                    return { ok: false, reason: "not enough funds" };
                }
                player.cash -= 1000;
                player.jobTitle[JOB.RETAIL_PAYMENT] = 0;
                player.jobTitle[JOB.RETAIL_DEBT] = 0;
                return { ok: true };
            case "liability-loans":
                if (player.cash < amount) {
                    return { ok: false, reason: "not enough funds" };
                }
                if (amount === 0) {
                    return { ok: true, nothing: true };
                }
                repayLoan(player, "liability-loans", amount);
                return { ok: true };
            case "liability-boat":
                return { ok: true, handledByRepay: true };
            default:
                return { ok: true };
        }
    }

    /** 慈善捐款 = 月收入 × 10%，取整；现金够则扣款并 charityTurns += 3。 */
    function donate(player) {
        var donation = money(player.totalIncome * 0.1);
        if (player.cash >= donation) {
            player.cash -= donation;
            player.charityTurns += 3;
            return { donation: donation, canAfford: true };
        }
        return { donation: donation, canAfford: false };
    }

    /** 缺钱时的借款额：cost - cash 不足 1000 则 1000，否则按千位向上取整。 */
    function loanAmountNeeded(player, cost) {
        var val = cost - player.cash;
        if (val < 1000) {
            return 1000;
        }
        return Math.ceil(val / 1000) * 1000;
    }

    /** 买入股票：现金够则入账（同 symbol 合并股数），返回 { ok, cost }。 */
    function buyStock(player, deal, shares) {
        var amount = Math.floor(Number(shares));
        var price = Number(deal.price);
        if (!isFinite(amount) || amount < 1 || !isFinite(price) || price < 0) {
            return { ok: false, cost: 0, reason: "invalid amount" };
        }
        var cost = money(price * amount);
        if (cost > player.cash) {
            return { ok: false, cost: cost, reason: "not enough funds" };
        }
        player.cash -= cost;
        var arr = player.stockAssets;
        var index = arr.findIndex(function(x) { return x.id === deal.id; });
        var bought = JSON.parse(JSON.stringify(deal));
        bought.shares = amount;
        if (index === -1) {
            arr.push(bought);
        } else {
            arr[index].shares = (Number(arr[index].shares) || 0) + amount;
        }
        return { ok: true, cost: cost, asset: bought };
    }

    /** 卖出股票：按 selected 标记定位持仓，限仓，入账。返回 { ok, revenue, shares }。 */
    function sellStock(player, deal, shares, selectedIndex) {
        var arr = player.stockAssets;
        var index = selectedIndex;
        if (index === undefined) {
            for (var i = 0; i < arr.length; i++) {
                if (arr[i].selected === true) {
                    index = i;
                }
            }
        }
        if (index === undefined || !arr[index]) {
            return { ok: false, reason: "no selection" };
        }
        var amount = !isFinite(Number(shares)) || shares < 1 ? 1 : Math.floor(Number(shares));
        var held = Math.max(0, Number(arr[index].shares) || 0);
        if (amount > held) {
            amount = held;
        }
        if (amount < 1) {
            return { ok: false, reason: "no shares" };
        }
        var price = Number(deal.price);
        if (!isFinite(price) || price < 0) {
            return { ok: false, reason: "invalid price" };
        }
        var revenue = money(price * amount);
        player.cash += revenue;
        arr[index].shares = held - amount;
        if (arr[index].shares === 0) {
            arr.splice(index, 1);
        }
        for (var j = 0; j < arr.length; j++) {
            arr[j].highlight = "off";
            arr[j].selected = false;
        }
        return { ok: true, revenue: revenue, shares: amount };
    }

    /** 股票拆分/反向拆分（按 symbol），股数 Math.round 取整。 */
    function stockSplit(player, symbol, type) {
        var arr = player.stockAssets;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].symbol === symbol) {
                var held = Number(arr[i].shares);
                if (!isFinite(held) || held < 0) {
                    held = 0;
                }
                if (type === "split") {
                    arr[i].shares = money(held * 2);
                } else if (type === "reverse") {
                    arr[i].shares = money(held / 2);
                }
            }
        }
    }

    /** 生成资产唯一 id（沿用旧版 1000000-9999999 随机区间；可注入 rng 保证确定性）。 */
    function newId(rng) {
        var random = rng || Math.random;
        return money(random() * (9999999 - 1000000) + 1000000);
    }

    /** 买入房产：扣首付、深拷贝入资产（含新 id）。返回 { ok, reason }。 */
    function buyRealEstate(player, deal, rng) {
        var downPayment = Number(deal.downPayment);
        if (downPayment > player.cash) {
            return { ok: false, reason: "not enough funds", downPayment: downPayment };
        }
        player.cash -= downPayment;
        var asset = JSON.parse(JSON.stringify(deal));
        asset.id = newId(rng);
        player.realEstateAssets.push(asset);
        return { ok: true, downPayment: downPayment, asset: asset };
    }

    /** 买入金币：同 name 合并数量（500→1 枚，3000→10 枚）。返回 { ok, reason }。 */
    function buyCoin(player, deal) {
        var cost = Number(deal.cost);
        if (cost > player.cash) {
            return { ok: false, reason: "not enough funds", cost: cost };
        }
        player.cash -= cost;
        var arr = player.coinAssets;
        var index = arr.findIndex(function(x) { return x.name === deal.name; });
        if (index !== -1) {
            if (cost === 500) {
                arr[index].amount += 1;
            } else if (cost === 3000) {
                arr[index].amount += 10;
            }
        } else {
            arr.push(JSON.parse(JSON.stringify(deal)));
        }
        return { ok: true, cost: cost };
    }

    /** 买入企业：扣首付、深拷贝入资产（landType 前缀 + 随机 id）。返回 { ok, reason }。 */
    function buyBusiness(player, deal, rng) {
        var downPayment = Number(deal.downPayment);
        if (downPayment > player.cash) {
            return { ok: false, reason: "not enough funds", downPayment: downPayment };
        }
        player.cash -= downPayment;
        var asset = JSON.parse(JSON.stringify(deal));
        var tag = deal.landType;
        asset.id = tag + newId(rng);
        player.businessAssets.push(asset);
        return { ok: true, downPayment: downPayment, asset: asset };
    }

    /**
     * 结算价计算（getSettlement）：
     * 破产变卖 = Math.round(首付/2)；
     * 市场 offer：plex/apartment → units×offerPerUnit - mortgage；
     *               3Br/2Ba+ → cost + valueIncrease - mortgage；
     *               默认 → offerOffered - mortgage。
     */
    function settlementFor(player, assetIndex, offer, isDebt) {
        var asset = player.realEstateAssets[assetIndex];
        if (!asset) {
            return { settlement: 0, cashFlow: 0, id: null };
        }
        offer = offer || {};
        var units = Number(asset.units) || 0;
        var mortgage = Number(asset.mortgage) || 0;
        var settlement;
        if (isDebt === true) {
            settlement = money((Number(asset.downPayment) || 0) / 2);
        } else if (offer.type === "4-plex" || offer.type === "8-plex" || offer.type === "duplex" || offer.type === "plex" || offer.type === "apartment") {
            settlement = money(units * (Number(offer.offerPerUnit) || 0) - mortgage);
        } else if (offer.type === "3Br/2Ba+") {
            settlement = money((Number(asset.cost) || 0) + (Number(offer.valueIncrease) || 0) - mortgage);
        } else {
            var offered = offer.offerOffered != null ? offer.offerOffered : offer.offer;
            settlement = money((Number(offered) || 0) - mortgage);
        }
        return {
            settlement: settlement,
            cashFlow: asset.cashFlow,
            id: asset.id
        };
    }

    /**
     * 资产变卖结算（sellAsset）：
     * 破产（debt）：现金 += settlement，assetIncome -= cashFlow，移除资产。
     * 金币 offer：现金 += settlementOffer，移除金币。
     * 房产 offer：现金 += settlement，assetIncome -= cashFlow，移除资产。
     */
    function sellAsset(player, assetIndex, settlement, cashFlow, kind, coinSettlement) {
        if (kind === "coin") {
            var coinArr = player.coinAssets;
            if (assetIndex !== undefined && coinArr[assetIndex]) {
                player.cash += coinSettlement;
                coinArr.splice(assetIndex, 1);
            }
            return { sold: true, revenue: coinSettlement };
        }
        player.cash += settlement;
        player.assetIncome -= cashFlow;
        if (assetIndex !== undefined && player.realEstateAssets[assetIndex]) {
            player.realEstateAssets.splice(assetIndex, 1);
        }
        return { sold: true, revenue: settlement };
    }

    /**
     * 市场风云对玩家资产的数值影响（getOffer 的纯状态部分）：
     * "limited"：每项合伙资产按 cost×2 结算并移除；
     * "3Br/2Ba-"：所有 3Br/2Ba 房产被法拍移除；
     * "business"：企业资产 cashFlow 增加 offer.cashFlow。
     * 其余类型仅高亮（适配层 DOM 处理），核心不做数值变更。
     * 返回事件数组（含 key/params）。
     */
    function applyMarketOffer(player, offer) {
        var events = [];
        var assetArr = player.realEstateAssets;

        if (offer.type === "limited") {
            for (var i = assetArr.length - 1; i >= 0; i--) {
                if (assetArr[i].landType === offer.type) {
                    var settlement = money((Number(assetArr[i].cost) || 0) * 2);
                    player.cash += settlement;
                    events.push({ key: "offer.settlement", params: { amount: settlement, type: "limited" } });
                    assetArr.splice(i, 1);
                }
            }
        } else if (offer.type === "3Br/2Ba-") {
            for (var j = assetArr.length - 1; j >= 0; j--) {
                if (assetArr[j].landType === "3Br/2Ba") {
                    assetArr.splice(j, 1);
                }
            }
            events.push({ key: "offer.foreclosure", params: { type: "3Br/2Ba" } });
        } else if (offer.type === "business") {
            var businessArr = player.businessAssets;
            for (var k = 0; k < businessArr.length; k++) {
                if (businessArr[k].landType === offer.type) {
                    businessArr[k].cashFlow += offer.cashFlow;
                    player.assetIncome += offer.cashFlow;
                    events.push({ key: "offer.businessBoost", params: { cashFlow: offer.cashFlow } });
                }
            }
        }

        return events;
    }

    /** 结算是否匹配 offer 类型（供适配层高亮/展示使用）。 */
    function offerMatchesAsset(offerType, asset, offer) {
        switch (offerType) {
            case "4-plex":
            case "8-plex":
            case "duplex":
            case "bed breakfast":
            case "6Br/6Ba":
            case "5Br/4Ba":
            case "10 acres":
            case "20 acres":
            case "3Br/2Ba":
            case "2Br/1Ba":
            case "car wash":
            case "mall":
                return asset.landType === offerType;
            case "plex":
                return asset.landType === offerType || asset.landType === "duplex" || asset.landType === "4-plex" || asset.landType === "8-plex";
            case "apartment":
                return asset.landType === offerType && asset.units > offer.lowestUnit;
            case "3Br/2Ba+":
                return asset.landType === "3Br/2Ba";
            case "Krugerrands":
                return asset.name === "Krugerrands";
            case "1500's Spanish":
                return asset.name === "1500's Spanish";
            default:
                return false;
        }
    }

    return {
        calcIncome: calcIncome,
        calcExpenses: calcExpenses,
        calcPayday: calcPayday,
        calcInsurance: calcInsurance,
        calcLoanPayment: calcLoanPayment,
        calcChildExpense: calcChildExpense,
        takeLoan: takeLoan,
        repayLoan: repayLoan,
        payLiability: payLiability,
        donate: donate,
        loanAmountNeeded: loanAmountNeeded,
        buyStock: buyStock,
        sellStock: sellStock,
        stockSplit: stockSplit,
        newId: newId,
        buyRealEstate: buyRealEstate,
        buyCoin: buyCoin,
        buyBusiness: buyBusiness,
        settlementFor: settlementFor,
        sellAsset: sellAsset,
        applyMarketOffer: applyMarketOffer,
        offerMatchesAsset: offerMatchesAsset
    };
});
