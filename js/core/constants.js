/*
 * js/core/constants.js — 核心常量与纯数据表（零 DOM / 零 jQuery / 零全局副作用）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.constants，Node 下 module.exports。
 * 内容：13 职业表、老鼠赛跑 24 格定义、快车道 40 格键序、金额/利率常量。
 * 该文件的数据语义与 js/index.js 旧字面量完全一致，索引约定不可变更。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory();
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.constants = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    /**
     * 13 职业 × 13 元组（索引约定不可变，与存档字段 jobTitle 一一对应）：
     * [0] 职业名 / [1] 月薪 / [2] 初始储蓄 / [3] 税 / [4] 房贷月供 / [5] 车贷月供
     * [6] 信用卡月供 / [7] 零售月供 / [8] 其他支出 / [9] 房贷本金 / [10] 车贷本金
     * [11] 信用卡债务 / [12] 零售债务
     */
    var SCENARIO_CHOICES = [
        ["Airline Pilot", 9500, 400, 2350, 1300, 300, 660, 50, 2210, 143000, 15000, 22000, 1000],
        ["Business Manager", 4600, 400, 910, 700, 120, 90, 50, 1000, 75000, 6000, 3000, 1000],
        ["Doctor (MD)", 13200, 400, 3420, 1900, 380, 270, 50, 2880, 202000, 19000, 9000, 1000],
        ["Engineer", 4900, 400, 1050, 700, 140, 120, 50, 1090, 75000, 7000, 4000, 1000],
        ["Janitor", 1600, 560, 280, 200, 60, 60, 50, 300, 20000, 4000, 2000, 1000],
        ["Lawyer", 7500, 400, 1830, 1100, 220, 180, 50, 1650, 115000, 11000, 6000, 1000],
        ["Mechanic", 2000, 670, 360, 300, 60, 60, 50, 450, 31000, 3000, 2000, 1000],
        ["Nurse", 3100, 480, 600, 400, 100, 90, 50, 710, 47000, 5000, 3000, 1000],
        ["Police Officer", 3000, 520, 580, 400, 100, 60, 50, 690, 46000, 5000, 2000, 1000],
        ["Secretary", 2500, 710, 460, 400, 80, 60, 50, 570, 38000, 4000, 2000, 1000],
        ["Teacher (K-12)", 3300, 400, 630, 500, 100, 90, 50, 760, 50000, 5000, 3000, 1000],
        ["Truck Driver", 2500, 750, 460, 400, 80, 60, 50, 570, 38000, 4000, 2000, 1000],
        ["CEO", 24000, 60000, 7200, 1900, 800, 250, 50, 4200, 750000, 30000, 11000, 1000]
    ];

    /** 13 元组索引语义（供核心/适配层引用，避免魔法数字） */
    var JOB = {
        TITLE: 0,
        SALARY: 1,
        SAVINGS: 2,
        TAXES: 3,
        MORTGAGE_PAYMENT: 4,
        CAR_PAYMENT: 5,
        CREDIT_PAYMENT: 6,
        RETAIL_PAYMENT: 7,
        OTHER_EXPENSES: 8,
        MORTGAGE: 9,
        CAR_LOAN: 10,
        CREDIT_DEBT: 11,
        RETAIL_DEBT: 12
    };

    /** 老鼠赛跑 24 格行为分类（boardPosition → 格类型） */
    var RAT_RACE_SQUARES = {
        OPPORTUNITY: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22],
        DOODAD: [1, 9, 17],
        OFFER: [7, 15, 23],
        PAYDAY: [5, 13, 21],
        CHARITY: [3],
        KID: [11],
        DOWNSIZE: [19]
    };

    /** 快车道 40 格：位置(1-40) → FASTTRACK.square 数据键 */
    var FASTTRACK_SQUARE_ORDER = {
        1: "doodad1", 2: "charity", 3: "square3", 4: "square4", 5: "square5", 6: "square6",
        7: "doodad2", 8: "square8", 9: "square9", 10: "cashFlowDay1",
        11: "square11", 12: "square12", 13: "square13", 14: "doodad3",
        15: "square15", 16: "square16", 17: "square17", 18: "cashFlowDay2",
        19: "square19", 20: "square20", 21: "doodad4", 22: "square22", 23: "square23",
        24: "square24", 25: "square25", 26: "square26", 27: "doodad5",
        28: "square28", 29: "square29", 30: "cashFlowDay3",
        31: "square31", 32: "square32", 33: "square33", 34: "doodad6",
        35: "square35", 36: "square36", 37: "square37", 38: "cashFlowDay4",
        39: "square39", 40: "square40"
    };

    /** 快车道现金流日格（经过/停留发薪） */
    var FASTTRACK_PAYDAY_SQUARES = [10, 18, 30, 38];

    /** 快车道骰子机会格（需要掷骰判定结果） */
    var FASTTRACK_ROLL_OPPORTUNITY_SQUARES = [17, 23, 33];

    /** 快车道 doodad 格 */
    var FASTTRACK_DOODAD_SQUARES = [1, 7, 14, 21, 27, 34];

    /** 进入快车道后各玩家初始格位（玩家数组下标 0-7） */
    var FASTTRACK_START_POSITIONS = [1, 7, 14, 21, 27, 34, 1, 7];

    /** 金额/百分比常量（与旧版一致，均以 Math.round 整数化为基准） */
    var RATES = {
        LOAN_INTEREST: 0.1,          // 银行借款月息 10%
        DONATION: 0.1,               // 慈善捐款 = 月收入 10%
        INSURANCE_BASE: 0.08,        // 裁员保险基础费率 8%
        INSURANCE_PER_CHILD: 0.01,   // 每名受抚养人 +1%
        CHILD_EXPENSE: 0.056,        // 新增孩子月支出 = 月收入 5.6%
        BANKRUPTCY_ASSET: 0.5,       // 破产变卖 = 首付 50%
        FASTTRACK_DOODAD: 0.5,       // 快车道 doodad 扣 50% 现金
        FASTTRACK_REPAIR_MULT: 10,   // 快车道维修费 = 最低现金流 ×10
        FASTTRACK_WIN_INCREMENT: 50000, // 快车道获胜线 = cashFlowDay + 50000
        LOAN_ROUND: 1000             // 借款按千位取整
    };

    /** 旧存档字段默认值（migrate 用；缺失字段补默认，不重命名/重排） */
    var PLAYER_DEFAULTS = {
        isAI: false,
        charityTurns: 0,
        downsizedTurns: 0,
        children: 0,
        childExpense: 0,
        insurance: 0,
        hasInsurance: false,
        mortgagePrepay: false,
        kidLimit: true,
        fastTrack: false,
        fastTrackOption: false,
        cashFlowDay: 0,
        winPay: 0,
        boatLoan: 0,
        boatPayment: 0,
        loans: 0,
        loanPayment: 0,
        loanApproval: true,
        fastTrackTurn: 1
    };

    /** 资产数组字段（migrate 补 []） */
    var PLAYER_ASSET_FIELDS = [
        "stockAssets", "realEstateAssets", "businessAssets", "coinAssets",
        "personalAssets", "fastTrackAssets"
    ];

    // 职业元组是全局单一真源：冻结可直接拦截误写；玩家实例始终持有 slice 副本。
    SCENARIO_CHOICES.forEach(function(job) {
        Object.freeze(job);
    });
    Object.freeze(SCENARIO_CHOICES);

    return {
        SCENARIO_CHOICES: SCENARIO_CHOICES,
        JOB: JOB,
        RAT_RACE_SQUARES: RAT_RACE_SQUARES,
        FASTTRACK_SQUARE_ORDER: FASTTRACK_SQUARE_ORDER,
        FASTTRACK_PAYDAY_SQUARES: FASTTRACK_PAYDAY_SQUARES,
        FASTTRACK_ROLL_OPPORTUNITY_SQUARES: FASTTRACK_ROLL_OPPORTUNITY_SQUARES,
        FASTTRACK_DOODAD_SQUARES: FASTTRACK_DOODAD_SQUARES,
        FASTTRACK_START_POSITIONS: FASTTRACK_START_POSITIONS,
        RATES: RATES,
        PLAYER_DEFAULTS: PLAYER_DEFAULTS,
        PLAYER_ASSET_FIELDS: PLAYER_ASSET_FIELDS
    };
});
