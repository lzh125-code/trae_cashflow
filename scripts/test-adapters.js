/*
 * 适配层最小回归：使用内存假 DOM + jQuery 空壳，不依赖 jsdom / 浏览器。
 * 运行：node scripts/test-adapters.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'js/core/constants'));
const E = require(path.join(ROOT, 'js/core/engine'));
const I18N = require(path.join(ROOT, 'js/core/i18n'));

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        passed++;
        console.log('  ok  ' + name);
    } catch (err) {
        failed++;
        console.error('FAIL  ' + name);
        console.error('      ' + (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n      ') : err));
    }
}

function fakeElement() {
    return {
        checked: false,
        value: '',
        innerHTML: '',
        innerText: '',
        style: {},
        dataset: {},
        options: [],
        className: ''
    };
}

function createJqStub() {
    const jq = new Proxy(function() { return jq; }, {
        get(target, prop) {
            if (prop === 'length') {
                return 0;
            }
            if (prop === 'jquery') {
                return '3.4.1-stub';
            }
            if (!(prop in target)) {
                target[prop] = function() { return jq; };
            }
            return target[prop];
        },
        apply() {
            return jq;
        }
    });
    return jq;
}

function createDocument(missingIds) {
    const elements = new Map();
    const missing = missingIds || new Set();
    return {
        getElementById(id) {
            if (missing.has(id)) {
                return null;
            }
            if (!elements.has(id)) {
                elements.set(id, fakeElement());
            }
            return elements.get(id);
        },
        querySelectorAll() {
            return [];
        },
        createElement() {
            return fakeElement();
        },
        addEventListener() {}
    };
}

function loadScript(context, relativePath) {
    const source = fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
    vm.runInContext(source, context, { filename: relativePath });
}

function createBaseContext(document) {
    const jq = createJqStub();
    const context = vm.createContext({
        console,
        document,
        window: null,
        localStorage: {
            getItem() { return null; },
            setItem() {},
            removeItem() {}
        },
        location: { reload() {} },
        $: jq,
        jQuery: jq,
        setTimeout() { return 0; },
        clearTimeout() {},
        setInterval() { return 0; },
        clearInterval() {}
    });
    context.window = context;
    context.CASHFLOW_CORE = {
        constants: C,
        finance: require(path.join(ROOT, 'js/core/finance')),
        engine: E,
        cards: require(path.join(ROOT, 'js/core/cards')),
        storage: require(path.join(ROOT, 'js/core/storage')),
        ai: require(path.join(ROOT, 'js/core/ai')),
        i18n: I18N
    };
    return context;
}

function cardFixture() {
    return {
        smallDeal: {
            realEstateS1: { key: 'realEstateS1' },
            stock001: { key: 'stock001' },
            coin1: { key: 'coin1' },
            companyS1: { key: 'companyS1' },
            mutual01: { key: 'mutual01' },
            keepSmall: { key: 'keepSmall' }
        },
        bigDeal: {
            realEstateB1: { key: 'realEstateB1' },
            automatedBusinessB1: { key: 'automatedBusinessB1' },
            limitedPartnershipB1: { key: 'limitedPartnershipB1' },
            keepBig: { key: 'keepBig' }
        },
        offer: {
            offer35: { key: 'offer35' },
            offer43: { key: 'offer43' },
            offer32: { key: 'offer32' },
            offer1: { key: 'offer1' }
        },
        doodad: { doodad1: { key: 'doodad1' } }
    };
}

function loadOptions(missingIds) {
    const document = createDocument(missingIds);
    const context = createBaseContext(document);
    const cards = cardFixture();
    const player = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    context.APP = {
        cards,
        players: [player],
        pCount: 1,
        finance: { getInsurance() {} }
    };
    loadScript(context, 'js/options.js');
    const OPTIONS = context.OPTIONS;
    ['smallRE', 'bigRE', 'stocks', 'mutuals', 'preferredStocks', 'cds', 'coins', 'limitedPartnership', 'companies'].forEach(function(key) {
        if (OPTIONS[key]) {
            OPTIONS[key].checked = true;
        }
    });
    if (OPTIONS.startingSavings) {
        OPTIONS.startingSavings.value = '1';
    }
    if (OPTIONS.slider) {
        OPTIONS.slider.value = '1';
    }
    return { context, OPTIONS, document, player };
}

function loadIndex() {
    const document = createDocument();
    const context = createBaseContext(document);
    loadScript(context, 'js/index.js');
    const APP = context.APP;
    APP.i18n = {
        msg(key, params) {
            return I18N.t(key, params, 'en');
        }
    };
    APP.display = APP.display || {};
    APP.display.numWithCommas = function(value) {
        return String(value);
    };
    APP.toast = function() {};
    APP.log = function() {};
    return { context, APP, document };
}

console.log('== 适配层最小回归 ==');

test('OPTIONS.setup 组合关牌可重复恢复且不改原始牌库', function() {
    const loaded = loadOptions();
    const O = loaded.OPTIONS;
    O.smallRE.checked = false;
    O.stocks.checked = false;
    O.coins.checked = false;
    O.companies.checked = false;
    O.setup();

    const small = APPKeys(loaded.context.APP.cards.smallDeal);
    assert.strictEqual(small.has('realEstateS1'), false);
    assert.strictEqual(small.has('stock001'), false);
    assert.strictEqual(small.has('coin1'), false);
    assert.strictEqual(small.has('companyS1'), false);
    assert.strictEqual(small.has('mutual01'), true);
    assert.strictEqual(small.has('keepSmall'), true);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.bigDeal).has('realEstateB1'), true);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.offer).has('offer35'), false);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.offer).has('offer43'), false);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.offer).has('offer32'), false);

    ['smallRE', 'stocks', 'coins', 'companies'].forEach(function(key) {
        O[key].checked = true;
    });
    O.setup();
    assert.strictEqual(APPKeys(loaded.context.APP.cards.smallDeal).has('realEstateS1'), true);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.smallDeal).has('stock001'), true);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.smallDeal).has('coin1'), true);
    assert.strictEqual(APPKeys(loaded.context.APP.cards.smallDeal).has('companyS1'), true);
});

function APPKeys(obj) {
    return new Set(Object.keys(obj));
}

test('OPTIONS.setup 缺保险、任一控件及全部控件缺失均不报错', function() {
    const missing = new Set();
    for (let i = 1; i <= 8; i++) {
        missing.add('po-insurance-p' + i);
    }
    const document = createDocument(missing);
    const context = createBaseContext(document);
    let insuranceCalls = 0;
    context.APP = {
        cards: cardFixture(),
        players: [E.createPlayer(C.SCENARIO_CHOICES[0].slice())],
        pCount: 1,
        finance: { getInsurance() { insuranceCalls++; } }
    };
    loadScript(context, 'js/options.js');
    const O = context.OPTIONS;
    ['smallRE', 'bigRE', 'stocks', 'mutuals', 'preferredStocks', 'cds', 'coins', 'limitedPartnership', 'companies'].forEach(function(key) {
        O[key].checked = true;
    });
    assert.doesNotThrow(function() { O.setup(); });
    assert.strictEqual(insuranceCalls, 0);

    const ids = [
        'player-number', 'start-savings-slide', 'start-savings-option-value',
        'ao-small-real-estate', 'ao-big-real-estate', 'ao-stocks',
        'ao-preferred-stocks', 'ao-mutuals', 'ao-cds', 'ao-coins',
        'ao-limited-partnership', 'ao-companies', 'oo-kids',
        'oo-paycheck-doodads', 'oo-choose-job', 'oo-mortgage-prepay',
        'oo-instant-ft', 'oo-one-cent-away', 'oo-no-loans', 'oo-manual-dice',
        'default-game-indicator', 'custom-game-indicator', 'manual-dice-input'
    ];
    for (let i = 1; i <= 8; i++) {
        ids.push('po-insurance-p' + i);
    }

    function exercise(loaded, label) {
        loaded.context.APP.pCount = 8;
        assert.doesNotThrow(function() {
            loaded.OPTIONS.defaultOptions();
            loaded.OPTIONS.checkState();
            loaded.OPTIONS.setup();
            loaded.OPTIONS.selectGameMode();
        }, label);
    }

    ids.forEach(function(id) {
        exercise(loadOptions(new Set([id])), 'missing ' + id);
    });
    exercise(loadOptions(new Set(ids)), 'missing all OPTIONS nodes');
});

test('OPTIONS 模式指示器与 mortgagePrepay 同步', function() {
    const loaded = loadOptions();
    const O = loaded.OPTIONS;
    const indicator = loaded.document.getElementById('custom-game-indicator');
    O.defaultOptions();
    assert.strictEqual(O.mortgagePrepay.checked, false);
    assert.strictEqual(indicator.dataset.mode, 'Custom');
    O.selectGameMode();
    assert.strictEqual(O.mortgagePrepay.checked, true);
    assert.strictEqual(indicator.dataset.mode, 'Fast');
    O.selectGameMode();
    assert.strictEqual(O.mortgagePrepay.checked, false);
    assert.strictEqual(indicator.dataset.mode, 'Hard');
    O.selectGameMode();
    assert.strictEqual(indicator.dataset.mode, 'Custom');
});

test('APP.finance.buyCoin 同名叠加且不新增重复持仓', function() {
    const loaded = loadIndex();
    const APP = loaded.APP;
    const player = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    player.cash = 5000;
    player.coinAssets = [{ name: 'Krugerrands', amount: 2, cost: 500 }];
    APP.players = [player];
    APP.pCount = 1;
    APP.currentPlayer = 1;
    APP.currentDeal = { name: 'Krugerrands', cost: 500 };
    APP.finishTurn = function() {};

    APP.finance.buyCoin();
    assert.strictEqual(player.coinAssets.length, 1);
    assert.strictEqual(player.coinAssets[0].amount, 3);
    assert.strictEqual(player.cash, 4500);

    APP.currentDeal.cost = 3000;
    APP.finance.buyCoin();
    assert.strictEqual(player.coinAssets.length, 1);
    assert.strictEqual(player.coinAssets[0].amount, 13);
    assert.strictEqual(player.cash, 1500);
});

test('APP.nextTurn 单人 downsizedTurns 迭代结束且只结算一次', function() {
    const loaded = loadIndex();
    const APP = loaded.APP;
    const player = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    player.downsizedTurns = 2;
    APP.players = [player];
    APP.pCount = 1;
    APP.currentPlayer = 1;
    APP.turnCount = 1;
    APP.dreamPhase = { dreamPhaseOn: false };
    APP.display.clearCards = function() {};
    APP.display.clearBtns = function() {};
    APP.clearAmounts = function() {};
    APP.showTurnBanner = function() {};
    APP.checkBankruptcy = function() {};
    let statements = 0;
    APP.finance.statement = function() { statements++; };

    assert.doesNotThrow(function() { APP.nextTurn(); });
    assert.strictEqual(player.downsizedTurns, 0);
    assert.strictEqual(APP.currentPlayer, 1);
    assert.strictEqual(APP.turnCount, 4);
    assert.strictEqual(statements, 1);
});

test('APP.nextTurn 跳过 finished 玩家', function() {
    const loaded = loadIndex();
    const APP = loaded.APP;
    const p1 = E.createPlayer(C.SCENARIO_CHOICES[2].slice());
    const p2 = E.createPlayer(C.SCENARIO_CHOICES[4].slice());
    p2.finished = true;
    APP.players = [p1, p2];
    APP.pCount = 2;
    APP.currentPlayer = 1;
    APP.turnCount = 1;
    APP.dreamPhase = { dreamPhaseOn: false };
    APP.display.clearCards = function() {};
    APP.display.clearBtns = function() {};
    APP.clearAmounts = function() {};
    APP.showTurnBanner = function() {};
    APP.checkBankruptcy = function() {};
    APP.finance.statement = function() {};

    APP.nextTurn();
    assert.strictEqual(APP.currentPlayer, 1);
    assert.strictEqual(p2.downsizedTurns, 0);
});

console.log('\n通过：' + passed + ' 项，失败：' + failed + ' 项。');
if (failed > 0) {
    process.exitCode = 1;
}
