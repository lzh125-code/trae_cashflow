/*
 * js/core/engine.js — 核心状态机（零 DOM / 零 jQuery / 零全局副作用）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.engine（依赖 CASHFLOW_CORE.constants），Node 下 module.exports。
 * 覆盖：骰子、老鼠赛跑移动与发薪、回合流转、破产判定、快车道进入/移动/机会/doodad/梦想/获胜。
 * 所有随机均通过注入 rng 实现确定性；所有金额写入以 Math.round 整数化。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory(require('./constants'));
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.engine = factory(root.CASHFLOW_CORE.constants);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function(C) {
    'use strict';

    function money(value) {
        return Math.round(value);
    }

    /** 掷骰：dieCount 颗骰子之和（注入 rng，默认 Math.random）。 */
    function rollDie(dieCount, rng) {
        var random = rng || Math.random;
        var total = 0;
        var count = isNaN(dieCount) ? 1 : Number(dieCount);
        for (var i = 0; i < count; i++) {
            total += Math.floor(random() * 6) + 1;
        }
        return total;
    }

    /** 创建玩家对象（字段与旧 APP.scenario 完全一致；name/color/isAI 由适配层设置）。 */
    function createPlayer(jobTitle) {
        // 复制 13 元组，避免玩家还款等原地修改污染 SCENARIO_CHOICES 或其他同职业玩家。
        jobTitle = Array.isArray(jobTitle) ? jobTitle.slice() : jobTitle;
        return {
            jobTitle: jobTitle,
            startingSalary: jobTitle[1],
            startingSavings: jobTitle[2],
            taxes: jobTitle[3],
            mortgagePayment: jobTitle[4],
            carPayment: jobTitle[5],
            creditCardPayment: jobTitle[6],
            retailPayment: jobTitle[7],
            otherExpenses: jobTitle[8],
            cash: 0,
            mortgage: jobTitle[9],
            carLoan: jobTitle[10],
            creditDebt: jobTitle[11],
            retailDebt: jobTitle[12],
            position: 0,
            charityTurns: 0,
            childExpense: 0,
            children: 0,
            totalIncome: 0,
            totalExpenses: 0,
            payday: 0,
            assetIncome: 0,
            passiveIncome: 0,
            loans: 0,
            loanPayment: 0,
            boatLoan: 0,
            boatPayment: 0,
            downsizedTurns: 0,
            stockAssets: [],
            realEstateAssets: [],
            businessAssets: [],
            coinAssets: [],
            personalAssets: [],
            fastTrack: false,
            fastTrackOption: false,
            fastTrackTurn: 1,
            cashFlowDay: 0,
            insurance: 0,
            hasInsurance: false,
            fastTrackAssets: [],
            loanApproval: true,
            mortgagePrepay: false,
            finished: false,
            name: "",
            color: "",
            isAI: false
        };
    }

    /** 创建游戏状态对象。 */
    function createGame(config) {
        return {
            players: [],
            pCount: 0,
            remainingPlayers: 0,
            currentPlayer: 1,
            turnCount: 1,
            dreamPhaseOn: true,
            roll2Enabled: false,
            config: config || {}
        };
    }

    /**
     * 老鼠赛跑移动：落点 position = (pos + dice) % 24；
     * 经过/停留在工资日 5/13/21 格按 payday × 次数发薪（绕过一圈也计入）。
     * 写 player.position / player.cash，返回结构化结果。
     */
    function moveRatRace(player, dice) {
        var previousPosition = player.position;
        var currentPosition = (previousPosition + dice) % 24;
        player.position = currentPosition;

        var squares = [5, 13, 21];
        var paydaysPassed = 0;
        for (var i = 0; i < squares.length; i++) {
            var sq = squares[i];
            if (currentPosition >= previousPosition) {
                if (sq > previousPosition && sq <= currentPosition) {
                    paydaysPassed++;
                }
            } else {
                if (sq > previousPosition || sq <= currentPosition) {
                    paydaysPassed++;
                }
            }
        }

        var pay = 0;
        if (paydaysPassed > 0) {
            pay = player.payday * paydaysPassed;
            player.cash += pay;
        }
        return { newPosition: currentPosition, paydaysPassed: paydaysPassed, pay: pay };
    }

    /** 老鼠赛跑格类型分类。 */
    function ratRaceSquareType(position) {
        if (position % 2 === 0 || position === 0) {
            return "opportunity";
        }
        if (position === 1 || position === 9 || position === 17) {
            return "doodad";
        }
        if (position === 7 || position === 15 || position === 23) {
            return "offer";
        }
        if (position === 5 || position === 13 || position === 21) {
            return "payday";
        }
        if (position === 3) {
            return "charity";
        }
        if (position === 11) {
            return "kid";
        }
        if (position === 19) {
            return "downsize";
        }
        return "space";
    }

    /**
     * 孩子出生（落到 11 格）：
     * 单孩月支出 = Math.round(月收入 × 5.6%)；孩子数 0→1、3 且有 kidLimit 保持不变、否则 +1；
     * childExpense = 孩子数 × 单孩支出。写 children / childExpense。
     */
    function birthChild(player) {
        var expense = money(player.totalIncome * 0.056);
        if (player.children === 0) {
            player.children += 1;
        } else if (player.children === 3 && player.kidLimit === true) {
            // 保持 3 孩上限
        } else {
            player.children += 1;
        }
        player.childExpense = player.children * expense;
        return { expense: expense, children: player.children, childExpense: player.childExpense };
    }

    /**
     * 裁员（落到 19 格）：有保险则 downsizedTurns += 3 并跳过，否则需支付总支出。
     * 返回 { amount, insured }。
     */
    function downsize(player) {
        var amount = player.totalExpenses;
        if (player.hasInsurance === true) {
            player.downsizedTurns += 3;
            return { amount: amount, insured: true };
        }
        return { amount: amount, insured: false };
    }

    /**
     * 回合推进（nextTurn 纯状态部分）：
     * currentPlayer 1→N 循环递增；turnCount++；当前玩家 charityTurns>0 时减一并启用双骰；
     * 被裁员的玩家（downsizedTurns≠0）减一后递归跳过（继续推进）。
     * 写 state.currentPlayer / state.turnCount / state.roll2Enabled / 玩家回合标记。
     */
    function advanceTurn(state) {
        var guard = 0;
        while (guard < 100) {
            guard++;
            if (state.currentPlayer < state.pCount) {
                state.currentPlayer++;
            } else {
                state.currentPlayer = 1;
            }
            var player = state.players[state.currentPlayer - 1];
            if (!player) {
                break;
            }
            state.turnCount++;
            if (player.charityTurns === 0) {
                state.roll2Enabled = false;
            } else {
                state.roll2Enabled = true;
                player.charityTurns--;
            }
            if (player.finished === true) {
                continue;
            }
            if (player.downsizedTurns !== 0) {
                player.downsizedTurns--;
                continue;
            }
            break;
        }
        return state.currentPlayer;
    }

    /**
     * 破产判定（checkBankruptcy 纯状态部分）：
     * payday<0 → loanApproval=false，否则 true；
     * payday<0 且 cash<0 → debt=true，debtSale=有房产可变卖；
     * 否则 debt=false。写 player.loanApproval / debt / debtSale。
     */
    function evaluateBankruptcy(player) {
        player.loanApproval = player.payday < 0 ? false : true;

        if (player.payday < 0 && player.cash < 0) {
            player.debt = true;
            player.debtSale = player.realEstateAssets.length > 0;
        } else {
            player.debt = false;
            if (player.payday >= 0 || player.cash >= 0) {
                player.debt = false;
            }
        }
        return { debt: player.debt, debtSale: player.debtSale, loanApproval: player.loanApproval };
    }

    /** 快车道准入：被动收入 >= 总支出 时置 fastTrackOption=true。返回是否触发。 */
    function evaluateFastTrackEntry(player) {
        if (
            player.fastTrack === false &&
            player.totalExpenses > 0 &&
            player.passiveIncome >= player.totalExpenses
        ) {
            if (player.fastTrackOption === false) {
                player.fastTrackOption = true;
                return true;
            }
        }
        return false;
    }

    /**
     * 进入快车道（init 纯状态部分）：
     * fastTrack=true、fastTrackTurn=1、cash += payday×100、cashFlowDay=payday、winPay=cashFlowDay+50000；
     * 清空老鼠赛跑五类资产；position 按玩家数组下标映射起始格。
     */
    function enterFastTrack(state, playerIndex) {
        var player = state.players[playerIndex];
        if (!player) {
            return { fastTrack: false, position: 0, cashFlowDay: 0, winPay: 0, cashBonus: 0 };
        }
        player.fastTrack = true;
        player.fastTrackTurn = 1;

        player.cash += player.payday * 100;
        player.cashFlowDay = player.payday;
        player.winPay = player.cashFlowDay + 50000;

        player.stockAssets.splice(0, player.stockAssets.length);
        player.realEstateAssets.splice(0, player.realEstateAssets.length);
        player.businessAssets.splice(0, player.businessAssets.length);
        player.coinAssets.splice(0, player.coinAssets.length);
        player.personalAssets.splice(0, player.personalAssets.length);

        player.position = C.FASTTRACK_START_POSITIONS[playerIndex % C.FASTTRACK_START_POSITIONS.length];
        return {
            fastTrack: true,
            position: player.position,
            cashFlowDay: player.cashFlowDay,
            winPay: player.winPay,
            cashBonus: player.payday * 100
        };
    }

    /** 快车道移动：position = ((pos+dice-1) % 40) + 1；经过现金流日 10/18/30/38 按 payday × 次数发薪。 */
    function moveFastTrack(player, dice) {
        var previousPosition = player.position;
        var currentPosition = ((previousPosition + dice - 1) % 40) + 1;
        player.position = currentPosition;

        var paydaysPassed = 0;
        var squares = C.FASTTRACK_PAYDAY_SQUARES;
        for (var i = 0; i < squares.length; i++) {
            var sq = squares[i];
            if (currentPosition >= previousPosition) {
                if (sq > previousPosition && sq <= currentPosition) {
                    paydaysPassed++;
                }
            } else {
                if (sq > previousPosition || sq <= currentPosition) {
                    paydaysPassed++;
                }
            }
        }

        var pay = 0;
        if (paydaysPassed > 0) {
            pay = player.payday * paydaysPassed;
            player.cash += pay;
        }
        return { newPosition: currentPosition, paydaysPassed: paydaysPassed, pay: pay };
    }

    /** 快车道格类型分类。 */
    function fastTrackSquareType(position) {
        if (C.FASTTRACK_DOODAD_SQUARES.indexOf(position) !== -1) {
            return "doodad";
        }
        if (C.FASTTRACK_PAYDAY_SQUARES.indexOf(position) !== -1) {
            return "cashFlowDay";
        }
        if (position === 2) {
            return "charity";
        }
        if (position === 24) {
            return "dream";
        }
        if (C.FASTTRACK_ROLL_OPPORTUNITY_SQUARES.indexOf(position) !== -1) {
            return "opportunity-roll";
        }
        return "opportunity";
    }

    /**
     * 快车道机会买入（opportunity 纯状态部分）：
     * 通用：cash -= cost、cashFlowDay += cashFlow、深拷贝入 fastTrackAssets（含新 id）；
     * 17 格（Foreign Oil Deal）：掷骰=6 → cashFlow 75000，否则 0；
     * 23 格（Software Co. IPO）：掷骰=6 → cash += roi；
     * 33 格（Bio Tech Co. IPO）：掷骰=5/6 → cash += roi。
     * 返回 { ok, rolled, success, asset, cashFlowDelta, cashDelta }。
     */
    function ftOpportunity(player, squareData, rng) {
        var asset = JSON.parse(JSON.stringify(squareData));
        var key = squareData.key;
        var rolled = null;
        var success = null;
        var cashFlowDelta = asset.cashFlow || 0;
        var cashDelta = 0;

        player.cash -= asset.cost;
        player.cashFlowDay += cashFlowDelta;
        asset.id = money(((rng || Math.random)() * (9999999 - 1000000) + 1000000));
        player.fastTrackAssets.push(asset);

        if (key === "square17") {
            rolled = rollDie(1, rng);
            var baseCashFlow = asset.cashFlow || 0;
            if (rolled === 6) {
                success = true;
                asset.cashFlow = 75000;
                player.cashFlowDay += 75000 - baseCashFlow;
                cashFlowDelta = 75000;
            } else {
                success = false;
                asset.cashFlow = 0;
                player.cashFlowDay -= baseCashFlow;
                cashFlowDelta = 0;
            }
        } else if (key === "square23") {
            rolled = rollDie(1, rng);
            if (rolled === 6) {
                success = true;
                player.cash += asset.roi;
                cashDelta = asset.roi;
            } else {
                success = false;
            }
        } else if (key === "square33") {
            rolled = rollDie(1, rng);
            if (rolled === 5 || rolled === 6) {
                success = true;
                player.cash += asset.roi;
                cashDelta = asset.roi;
            } else {
                success = false;
            }
        }

        return { ok: true, rolled: rolled, success: success, asset: asset, cashFlowDelta: cashFlowDelta, cashDelta: cashDelta };
    }

    /**
     * 快车道 doodad 结算（doodad 纯状态部分）：
     * 1：掷骰≥4 → cash=0；
     * 7/14/27：cash = Math.round(cash×50%)；
     * 21：失去最低现金流资产（cashFlowDay 扣减并移除）；
     * 34：维修费 = 最低现金流×10，付不起则失去资产。
     * 返回 { key, rolled, halfCash, repairCost, lostAsset }。
     */
    function ftDoodad(player, position, rng) {
        var result = { position: position };

        if (position === 1) {
            result.rolled = rollDie(1, rng);
            if (result.rolled >= 4) {
                player.cash = 0;
                result.lostAllCash = true;
            } else {
                result.lostAllCash = false;
            }
        } else if (position === 7 || position === 14 || position === 27) {
            var halfCash = money(player.cash * 0.5);
            player.cash = halfCash;
            result.halfCash = halfCash;
        } else if (position === 21) {
            result.lostAsset = loseLowestAsset(player);
        } else if (position === 34) {
            var assets = player.fastTrackAssets.slice().sort(function(a, b) { return a.cashFlow - b.cashFlow; });
            if (assets.length === 0) {
                result.lostAsset = null;
            } else {
                var lowest = assets[0];
                var repairCost = lowest.cashFlow * 10;
                if (repairCost < player.cash) {
                    player.cash -= repairCost;
                    result.repairCost = repairCost;
                    result.paid = true;
                } else {
                    player.cashFlowDay -= lowest.cashFlow;
                    var idx = player.fastTrackAssets.indexOf(lowest);
                    if (idx > -1) {
                        player.fastTrackAssets.splice(idx, 1);
                    }
                    result.repairCost = repairCost;
                    result.paid = false;
                    result.lostAsset = lowest;
                }
            }
        }
        return result;
    }

    /** 移除现金流最低的一项快车道资产。返回被移除资产或 null。 */
    function loseLowestAsset(player) {
        if (!player.fastTrackAssets.length) {
            return null;
        }
        var assets = player.fastTrackAssets.slice().sort(function(a, b) { return a.cashFlow - b.cashFlow; });
        var lowest = assets[0];
        player.cashFlowDay -= lowest.cashFlow;
        var idx = player.fastTrackAssets.indexOf(lowest);
        if (idx > -1) {
            player.fastTrackAssets.splice(idx, 1);
        }
        return lowest;
    }

    /** 梦想花费：绑定开局选择的梦想，缺省 50000。 */
    function ftDreamCost(player) {
        return player.dreamCost || 50000;
    }

    /**
     * 快车道梦想掷骰（dreamRoll 纯状态部分）：
     * 扣 dreamCost；偶数 → 梦想成功；奇数 → 随机 universal 事件结算。
     * 返回 { success, rolled, event, income, expense, gainedAsset, lostAsset, charityTurns }。
     */
    function ftDreamRoll(player, dreamScenarios, rng) {
        var random = rng || Math.random;
        var cost = ftDreamCost(player);
        player.cash -= cost;

        var rolled = rollDie(1, rng);
        if (rolled % 2 === 0) {
            return { success: true, rolled: rolled, cost: cost };
        }

        // 梦想失败：随机 universal 事件
        var universal = dreamScenarios.universal || {};
        var eventKeys = Object.keys(universal);
        var selectedEvent = eventKeys.length ? eventKeys[Math.floor(random() * eventKeys.length)] : null;
        var event = selectedEvent ? universal[selectedEvent] : null;
        var result = { success: false, rolled: rolled, cost: cost, event: event, eventKey: selectedEvent };

        if (!event) {
            return result;
        }

        if (event.type === "income") {
            var income = Math.floor(random() * 500000);
            player.cash += income;
            result.income = income;
        } else if (event.type === "expense") {
            var expense = Math.floor(random() * 500000);
            if (player.cash <= expense) {
                player.cash = 0;
            } else {
                player.cash -= expense;
            }
            result.expense = expense;
        } else if (event.type === "asset gain") {
            var assetKeys = Object.keys(dreamScenarios.assets || {});
            var assetKey = assetKeys.length ? assetKeys[Math.floor(random() * assetKeys.length)] : null;
            if (assetKey) {
                var gained = JSON.parse(JSON.stringify(dreamScenarios.assets[assetKey]));
                gained.id = money(random() * (9999999 - 1000000) + 1000000);
                player.fastTrackAssets.push(gained);
                player.cashFlowDay += gained.cashFlow;
                result.gainedAsset = gained;
            }
        } else if (event.type === "asset loss") {
            result.lostAsset = loseLowestAsset(player);
        } else if (event.type === "charity") {
            player.charityTurns += 3;
            result.charityTurns = 3;
        }
        // "asset loss, nothing" / "nothing" / "roll" 无数值变化

        return result;
    }

    /**
     * 快车道获胜结算（winGame 纯状态部分）：
     * cashFlowDay >= winPay 且未 finished → remainingPlayers--、finished=true（防重复触发）。
     * 返回 { won, remainingPlayers }。
     */
    function evaluateFastTrackWin(state, player) {
        if (player.finished === true) {
            return { won: false, remainingPlayers: state.remainingPlayers };
        }
        if (player.cashFlowDay >= player.winPay) {
            state.remainingPlayers -= 1;
            player.finished = true;
            return { won: true, remainingPlayers: state.remainingPlayers };
        }
        return { won: false, remainingPlayers: state.remainingPlayers };
    }

    return {
        rollDie: rollDie,
        createPlayer: createPlayer,
        createGame: createGame,
        moveRatRace: moveRatRace,
        ratRaceSquareType: ratRaceSquareType,
        birthChild: birthChild,
        downsize: downsize,
        advanceTurn: advanceTurn,
        evaluateBankruptcy: evaluateBankruptcy,
        evaluateFastTrackEntry: evaluateFastTrackEntry,
        enterFastTrack: enterFastTrack,
        moveFastTrack: moveFastTrack,
        fastTrackSquareType: fastTrackSquareType,
        ftOpportunity: ftOpportunity,
        ftDoodad: ftDoodad,
        ftDreamCost: ftDreamCost,
        ftDreamRoll: ftDreamRoll,
        evaluateFastTrackWin: evaluateFastTrackWin,
        loseLowestAsset: loseLowestAsset
    };
});
