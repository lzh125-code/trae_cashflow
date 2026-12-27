#!/usr/bin/env node
'use strict';

/**
 * CashFlowJs 静态数据校验（无第三方依赖）
 *
 * 检查范围：
 *   1. js/cards.js      —— 小生意 / 大买卖 / 市场风云 / 额外支出牌库
 *   2. js/fasttrack.js  —— 快车道 40 格棋盘与梦想情景
 *
 * 默认只把结构性错误作为失败条件（退出码 1）；用法：
 *   node scripts/validate-data.js          标准模式：错误失败，警告不影响退出码
 *   node scripts/validate-data.js --strict 严格模式：警告同样失败
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const CARDS_PATH = path.join(ROOT, 'js', 'cards.js');
const FASTTRACK_PATH = path.join(ROOT, 'js', 'fasttrack.js');
const STRICT = process.argv.includes('--strict');

const errors = [];
const warnings = [];

function addError(message) {
    errors.push(message);
}

function addWarning(message) {
    warnings.push(message);
}

function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
}

/* ---------------- 源码重复键扫描 ---------------- */

function tokenizeSource(source) {
    const tokens = [];
    const issues = [];
    const length = source.length;
    let i = 0;
    let line = 1;

    while (i < length) {
        const ch = source[i];

        if (ch === '\n') {
            line++;
            i++;
            continue;
        }
        if (/\s/.test(ch)) {
            i++;
            continue;
        }
        if (ch === '/' && source[i + 1] === '/') {
            i += 2;
            while (i < length && source[i] !== '\n') {
                i++;
            }
            continue;
        }
        if (ch === '/' && source[i + 1] === '*') {
            const startLine = line;
            i += 2;
            let closed = false;
            while (i < length) {
                if (source[i] === '*' && source[i + 1] === '/') {
                    i += 2;
                    closed = true;
                    break;
                }
                if (source[i] === '\n') {
                    line++;
                }
                i++;
            }
            if (!closed) {
                issues.push('第 ' + startLine + ' 行开始的块注释未闭合');
            }
            continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') {
            const quote = ch;
            const startLine = line;
            let value = '';
            let closed = false;
            let invalidNewline = false;
            i++;
            while (i < length) {
                if (source[i] === quote) {
                    i++;
                    closed = true;
                    break;
                }
                if (source[i] === '\\') {
                    if (source[i + 1] === undefined) {
                        i++;
                        break;
                    }
                    if (source[i + 1] === '\n') {
                        line++;
                    }
                    value += source[i + 1];
                    i += 2;
                    continue;
                }
                if (source[i] === '\n' && quote !== '`') {
                    invalidNewline = true;
                    issues.push('第 ' + startLine + ' 行开始的普通字符串在第 ' + line + ' 行遇到未转义换行');
                    break;
                }
                if (source[i] === '\n') {
                    line++;
                }
                value += source[i];
                i++;
            }
            if (!closed && !invalidNewline) {
                issues.push('第 ' + startLine + ' 行开始的字符串/模板字符串未闭合');
            }
            tokens.push({ type: 'string', value: value, line: startLine });
            continue;
        }
        if (/[A-Za-z_$]/.test(ch)) {
            const start = i;
            i++;
            while (i < length && /[\w$]/.test(source[i])) {
                i++;
            }
            tokens.push({ type: 'ident', value: source.slice(start, i), line: line });
            continue;
        }
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[i + 1] || ''))) {
            const start = i;
            i++;
            while (i < length && /[0-9a-fA-FxX._]/.test(source[i])) {
                i++;
            }
            tokens.push({ type: 'number', value: source.slice(start, i), line: line });
            continue;
        }

        tokens.push({ type: 'punct', value: ch, line: line });
        i++;
    }

    tokens.issues = issues;
    return tokens;
}

function findDuplicateLiteralKeys(source) {
    const tokens = tokenizeSource(source);
    const contexts = [];
    const issues = tokens.issues.slice();

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const top = contexts[contexts.length - 1];

        if (token.type === 'punct') {
            if (token.value === '{') {
                contexts.push({ kind: 'object', keys: new Map(), expectKey: true });
            } else if (token.value === '[' || token.value === '(') {
                contexts.push({ kind: 'other' });
            } else if (token.value === '}' || token.value === ']' || token.value === ')') {
                contexts.pop();
            } else if (token.value === ',') {
                if (top && top.kind === 'object') {
                    top.expectKey = true;
                }
            } else if (token.value === ':') {
                if (top && top.kind === 'object' && top.expectKey === 'pending') {
                    top.expectKey = false;
                }
            }
            continue;
        }

        if (token.type === 'ident' || token.type === 'string') {
            if (top && top.kind === 'object' && top.expectKey === true) {
                const next = tokens[i + 1];
                const isKey = next && next.type === 'punct' && next.value === ':';
                if (isKey) {
                    if (top.keys.has(token.value)) {
                        issues.push({
                            key: token.value,
                            firstLine: top.keys.get(token.value),
                            secondLine: token.line
                        });
                    } else {
                        top.keys.set(token.value, token.line);
                    }
                    top.expectKey = 'pending';
                } else {
                    top.expectKey = false;
                }
            }
        } else if (token.type === 'number') {
            if (top && top.kind === 'object' && top.expectKey === true) {
                top.expectKey = false;
            }
        }
    }

    return issues;
}

/* ---------------- 数据加载 ---------------- */

function loadCards() {
    const sandbox = { APP: {} };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(CARDS_PATH, 'utf8'), sandbox, { filename: 'js/cards.js' });
    return sandbox.APP && sandbox.APP.cards;
}

function loadFastTrack() {
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(FASTTRACK_PATH, 'utf8'), sandbox, { filename: 'js/fasttrack.js' });
    return sandbox.FASTTRACK;
}

/* ---------------- 通用断言 ---------------- */

function requireStrings(pathName, card, fields) {
    fields.forEach(function(field) {
        if (!isNonEmptyString(card[field])) {
            addError(pathName + '.' + field + ' 缺失或不是非空字符串');
        }
    });
}

function requireNumber(pathName, card, field, rule) {
    const value = card[field];
    if (!isFiniteNumber(value)) {
        addError(pathName + '.' + field + ' 必须是有限数值，当前为 ' + JSON.stringify(value));
        return;
    }
    if (rule && rule.min !== undefined && value < rule.min) {
        addError(pathName + '.' + field + ' 不能小于 ' + rule.min + '，当前为 ' + value);
    }
    if (rule && rule.gt !== undefined && !(value > rule.gt)) {
        addError(pathName + '.' + field + ' 必须大于 ' + rule.gt + '，当前为 ' + value);
    }
    if (rule && rule.max !== undefined && value > rule.max) {
        addError(pathName + '.' + field + ' 不能大于 ' + rule.max + '，当前为 ' + value);
    }
    if (rule && rule.integer && !Number.isInteger(value)) {
        addError(pathName + '.' + field + ' 必须是整数，当前为 ' + value);
    }
}

function checkNonNegativeNumbers(pathName, card, fields) {
    fields.forEach(function(field) {
        if (typeof card[field] === 'number' && !isFiniteNumber(card[field])) {
            addError(pathName + '.' + field + ' 不是有限数值，当前为 ' + card[field]);
        } else if (isFiniteNumber(card[field]) && card[field] < 0) {
            addError(pathName + '.' + field + ' 不能为负数，当前为 ' + card[field]);
        }
    });
}

/* ---------------- cards.js 校验 ---------------- */

const REQUIRED_CARD_GROUPS = ['smallDeal', 'bigDeal', 'offer', 'doodad'];

const STOCK_LIKE_TYPES = ['Mutual Fund', 'Stock', 'Preferred Stock', 'Certificate of Deposit'];
const SPLIT_TYPES = ['Stock Split', 'Reverse Split'];
const PROPERTY_OR_BUSINESS_TYPES = ['Company', 'Automated Business', 'Limited Partnership'];
const OFFER_NEEDS_OFFER = [
    '3Br/2Ba', '2Br/1Ba', 'car wash', '10 acres', 'bed breakfast',
    'software', 'mall', '20 acres', 'widget', 'Krugerrands',
    "1500's Spanish", '6Br/6Ba', '5Br/4Ba'
];

function checkSecurityRange(pathName, card) {
    const range = card.range || card.tradingRange;
    if (!isNonEmptyString(range)) {
        addError(pathName + '.range 或 tradingRange 缺失');
        return;
    }
    const match = range.match(/\$([\d,]+)\s+to\s+\$([\d,]+)/);
    if (!match) {
        addError(pathName + '.range 格式异常：' + range);
        return;
    }
    const low = Number(match[1].replace(/,/g, ''));
    const high = Number(match[2].replace(/,/g, ''));
    if (!(low <= high)) {
        addError(pathName + '.range 上下限颠倒：' + range);
    } else if (isFiniteNumber(card.price) && (card.price < low || card.price > high)) {
        addWarning(pathName + ' 价格 $' + card.price + ' 不在标注区间 ' + range + ' 内');
    }
}

function checkDealCard(group, key, card) {
    const pathName = group + '.' + key;

    requireStrings(pathName, card, ['name', 'type', 'description', 'rule']);
    // roi 与 cashFlow 允许为负（亏损类房产/企业牌），只需在各自类型中校验为有限数值
    checkNonNegativeNumbers(pathName, card, [
        'price', 'cost', 'downPayment', 'mortgage', 'liability',
        'units', 'amount', 'loan', 'payment', 'dividend'
    ]);

    const type = card.type;
    if (!isNonEmptyString(type)) {
        return;
    }

    if (STOCK_LIKE_TYPES.indexOf(type) !== -1) {
        requireStrings(pathName, card, ['symbol', 'id']);
        checkSecurityRange(pathName, card);
        requireNumber(pathName, card, 'price', { gt: 0 });
        requireNumber(pathName, card, 'shares', { min: 0 });
        if (type === 'Stock' || type === 'Mutual Fund') {
            if (typeof card.dividend !== 'boolean') {
                addError(pathName + '.dividend 应为布尔值，当前为 ' + JSON.stringify(card.dividend));
            }
        } else {
            requireNumber(pathName, card, 'dividend', { min: 0 });
        }
    } else if (SPLIT_TYPES.indexOf(type) !== -1) {
        requireStrings(pathName, card, ['symbol']);
    } else if (type === 'Real Estate') {
        requireStrings(pathName, card, ['landType']);
        requireNumber(pathName, card, 'cost', { gt: 0 });
        requireNumber(pathName, card, 'downPayment', { min: 0 });
        requireNumber(pathName, card, 'mortgage', { min: 0 });
        requireNumber(pathName, card, 'cashFlow');
        if (card.roi !== undefined) {
            requireNumber(pathName, card, 'roi');
        } else {
            addWarning(pathName + '.roi 缺失（历史占位牌，规则文案为 "??% ROI"）');
        }
        if (card.units !== undefined) {
            requireNumber(pathName, card, 'units', { gt: 0, integer: true });
        }
    } else if (type === 'Property Damage') {
        requireStrings(pathName, card, ['propertyType']);
        requireNumber(pathName, card, 'cost', { min: 0 });
    } else if (type === 'Coin') {
        requireStrings(pathName, card, ['title']);
        requireNumber(pathName, card, 'cost', { gt: 0 });
        requireNumber(pathName, card, 'downPayment', { min: 0 });
        requireNumber(pathName, card, 'cashFlow');
        requireNumber(pathName, card, 'amount', { gt: 0 });
    } else if (PROPERTY_OR_BUSINESS_TYPES.indexOf(type) !== -1) {
        requireStrings(pathName, card, ['landType']);
        requireNumber(pathName, card, 'cost', { gt: 0 });
        requireNumber(pathName, card, 'downPayment', { min: 0 });
        requireNumber(pathName, card, 'cashFlow');
        requireNumber(pathName, card, 'roi');
        if (card.liability !== undefined) {
            requireNumber(pathName, card, 'liability', { min: 0 });
        }
    } else {
        addError(pathName + '.type 为未登记类型：' + type);
        return;
    }

    // 数值一致性警告：首付/贷款与总价、ROI 与年现金流
    if (isFiniteNumber(card.cost) && card.cost > 0) {
        if (isFiniteNumber(card.downPayment) && card.downPayment > card.cost) {
            addError(pathName + '.downPayment 大于 cost');
        }
        if (isFiniteNumber(card.mortgage) && card.mortgage > card.cost) {
            addError(pathName + '.mortgage 大于 cost');
        }
        if (isFiniteNumber(card.liability) && card.liability > card.cost) {
            addError(pathName + '.liability 大于 cost');
        }

        const financed = isFiniteNumber(card.downPayment)
            ? card.downPayment + (isFiniteNumber(card.mortgage) ? card.mortgage : 0)
                + (isFiniteNumber(card.liability) ? card.liability : 0)
            : null;
        if (financed !== null && Math.abs(financed - card.cost) > 0.01) {
            addWarning(pathName + ' 首付+贷款/负债=' + financed + ' 与 cost=' + card.cost + ' 不一致');
        }
    }

    if (isFiniteNumber(card.roi) && isFiniteNumber(card.cashFlow)
        && isFiniteNumber(card.downPayment) && card.downPayment > 0) {
        const calcRoi = (card.cashFlow * 12) / card.downPayment;
        if (Math.abs(calcRoi - card.roi) > 0.02) {
            addWarning(pathName + ' roi=' + card.roi + ' 与 cashFlow*12/downPayment=' + calcRoi.toFixed(3) + ' 不一致');
        }
    }
}

function checkOfferCard(key, card) {
    const pathName = 'offer.' + key;

    requireStrings(pathName, card, ['name', 'type', 'description']);
    if (typeof card.rule1 !== 'string' || typeof card.rule2 !== 'string') {
        addError(pathName + '.rule1/rule2 必须为字符串');
    }
    // offer28 引入负现金流条款，cashFlow 允许为负，仅要求有限数值
    checkNonNegativeNumbers(pathName, card, ['offerPerUnit', 'lowestUnit', 'offer', 'valueIncrease']);

    const type = card.type;
    if (!isNonEmptyString(type)) {
        return;
    }

    if (type === 'plex') {
        requireNumber(pathName, card, 'offerPerUnit', { gt: 0 });
    } else if (type === 'apartment') {
        requireNumber(pathName, card, 'offerPerUnit', { gt: 0 });
        // 部分公寓买家牌 lowestUnit 为 0，表示不限制最小单元数
        requireNumber(pathName, card, 'lowestUnit', { min: 0, integer: true });
    } else if (type === 'limited') {
        // 无报价数值字段
    } else if (type === 'business' || type === '3Br/2Ba-') {
        requireNumber(pathName, card, 'cashFlow');
    } else if (type === '3Br/2Ba+') {
        requireNumber(pathName, card, 'valueIncrease', { gt: 0 });
    } else if (OFFER_NEEDS_OFFER.indexOf(type) !== -1) {
        requireNumber(pathName, card, 'offer', { gt: 0 });
    } else {
        addError(pathName + '.type 为未登记类型：' + type);
    }
}

function checkDoodadCard(key, card) {
    const pathName = 'doodad.' + key;

    requireStrings(pathName, card, ['name', 'text']);
    checkNonNegativeNumbers(pathName, card, ['cost', 'amount', 'loan', 'payment']);

    const hasCost = card.cost !== undefined;
    const hasAmount = card.amount !== undefined;
    if (!hasCost && !hasAmount) {
        addError(pathName + ' 缺少 cost 或 amount');
    }
    if (hasCost) {
        requireNumber(pathName, card, 'cost', { gt: 0 });
    }
    if (hasAmount) {
        requireNumber(pathName, card, 'amount', { gt: 0, max: 1 });
    }
    if (card.child !== undefined && typeof card.child !== 'boolean') {
        addError(pathName + '.child 应为布尔值');
    }
    if (card.loan !== undefined || card.payment !== undefined) {
        requireNumber(pathName, card, 'loan', { gt: 0 });
        requireNumber(pathName, card, 'payment', { gt: 0 });
    }
}

function validateCards() {
    const source = fs.readFileSync(CARDS_PATH, 'utf8');
    const duplicateIssues = findDuplicateLiteralKeys(source);
    duplicateIssues.forEach(function(issue) {
        addError('cards.js 对象字面量存在重复键 "' + issue.key + '"（第 ' + issue.firstLine + ' 行与第 ' + issue.secondLine + ' 行）');
    });

    const cards = loadCards();
    if (!cards || typeof cards !== 'object') {
        addError('cards.js 未能导出 APP.cards 对象');
        return;
    }

    REQUIRED_CARD_GROUPS.forEach(function(group) {
        if (!cards[group] || typeof cards[group] !== 'object' || Array.isArray(cards[group])) {
            addError('cards.js 缺少牌库分组 APP.cards.' + group);
        }
    });

    Object.keys(cards).forEach(function(group) {
        if (REQUIRED_CARD_GROUPS.indexOf(group) === -1) {
            addWarning('cards.js 存在未登记牌库分组 APP.cards.' + group);
        }
    });

    if (cards.smallDeal && typeof cards.smallDeal === 'object') {
        Object.keys(cards.smallDeal).forEach(function(key) {
            checkDealCard('smallDeal', key, cards.smallDeal[key]);
        });
    }
    if (cards.bigDeal && typeof cards.bigDeal === 'object') {
        Object.keys(cards.bigDeal).forEach(function(key) {
            checkDealCard('bigDeal', key, cards.bigDeal[key]);
        });
    }
    if (cards.offer && typeof cards.offer === 'object') {
        Object.keys(cards.offer).forEach(function(key) {
            checkOfferCard(key, cards.offer[key]);
        });
    }
    if (cards.doodad && typeof cards.doodad === 'object') {
        Object.keys(cards.doodad).forEach(function(key) {
            checkDoodadCard(key, cards.doodad[key]);
        });
    }

    return cards;
}

/* ---------------- fasttrack.js 校验 ---------------- */

const EXPECTED_SQUARE_KEYS = [
    'doodad1', 'charity', 'square3', 'square4', 'square5', 'square6', 'doodad2',
    'square8', 'square9', 'cashFlowDay1', 'square11', 'square12', 'square13',
    'doodad3', 'square15', 'square16', 'square17', 'cashFlowDay2', 'square19',
    'square20', 'doodad4', 'square22', 'square23', 'square24', 'square25',
    'square26', 'doodad5', 'square28', 'square29', 'cashFlowDay3', 'square31',
    'square32', 'square33', 'doodad6', 'square35', 'square36', 'square37',
    'cashFlowDay4', 'square39', 'square40'
];

function parseMoneyText(text) {
    return Number(String(text).replace(/[$,]/g, ''));
}

function validateFastTrack() {
    const source = fs.readFileSync(FASTTRACK_PATH, 'utf8');
    const duplicateIssues = findDuplicateLiteralKeys(source);
    duplicateIssues.forEach(function(issue) {
        addError('fasttrack.js 对象字面量存在重复键 "' + issue.key + '"（第 ' + issue.firstLine + ' 行与第 ' + issue.secondLine + ' 行）');
    });

    const fasttrack = loadFastTrack();
    if (!fasttrack || typeof fasttrack !== 'object') {
        addError('fasttrack.js 未能导出 FASTTRACK 对象');
        return;
    }

    const square = fasttrack.square;
    if (!square || typeof square !== 'object') {
        addError('fasttrack.js 缺少 FASTTRACK.square');
    } else {
        EXPECTED_SQUARE_KEYS.forEach(function(key) {
            if (!Object.prototype.hasOwnProperty.call(square, key)) {
                addError('FASTTRACK.square 缺少格子 ' + key);
            }
        });
        Object.keys(square).forEach(function(key) {
            if (EXPECTED_SQUARE_KEYS.indexOf(key) === -1) {
                addError('FASTTRACK.square 存在未登记格子 ' + key);
            }
        });

        Object.keys(square).forEach(function(key) {
            const pathName = 'FASTTRACK.square.' + key;
            const cell = square[key];
            if (!cell || typeof cell !== 'object') {
                addError(pathName + ' 不是对象');
                return;
            }
            requireStrings(pathName, cell, ['title']);
            if (key.indexOf('cashFlowDay') !== 0) {
                requireStrings(pathName, cell, ['text']);
            }
            checkNonNegativeNumbers(pathName, cell, ['cost']);
            if (cell.cost !== undefined) {
                requireNumber(pathName, cell, 'cost', { gt: 0 });
            }
            if (cell.cashFlow !== undefined) {
                requireNumber(pathName, cell, 'cashFlow', { min: 0 });
            }
            if (cell.roi !== undefined) {
                requireNumber(pathName, cell, 'roi', { gt: 0 });
            }
            ['cashFlowText', 'costText', 'possibleReturn', 'returnText'].forEach(function(field) {
                if (cell[field] !== undefined && typeof cell[field] !== 'string') {
                    addError(pathName + '.' + field + ' 应为字符串');
                }
            });

            if (cell.cashFlowText !== undefined && cell.cashFlow !== undefined
                && !/if you roll|or else/i.test(String(cell.text))) {
                const textCashFlow = parseMoneyText(cell.cashFlowText);
                if (textCashFlow !== cell.cashFlow) {
                    addWarning(pathName + ' cashFlowText=' + cell.cashFlowText + ' 与 cashFlow=' + cell.cashFlow + ' 不一致');
                }
            }
            if (cell.costText !== undefined && cell.cost !== undefined) {
                const textCost = parseMoneyText(cell.costText);
                if (textCost !== cell.cost) {
                    addWarning(pathName + ' costText=' + cell.costText + ' 与 cost=' + cell.cost + ' 不一致');
                }
            }

            if (isFiniteNumber(cell.cost) && cell.cost > 0 && isFiniteNumber(cell.cashFlow)) {
                const roiMatch = String(cell.text || '').match(/\+([\d,]+)\/mo Cash Flow ([\d.]+)% Cash-on-Cash return/);
                if (roiMatch) {
                    const calcRoi = (cell.cashFlow * 12 / cell.cost) * 100;
                    if (Math.abs(calcRoi - Number(roiMatch[2])) > 0.5) {
                        addWarning(pathName + ' 文案标注 ' + roiMatch[2] + '% 回报率，按 cashFlow*12/cost 计算为 '
                            + calcRoi.toFixed(1) + '%');
                    }
                }
            }
        });
    }

    const dreamScenarios = fasttrack.dreamScenarios;
    if (!dreamScenarios || typeof dreamScenarios !== 'object') {
        addError('fasttrack.js 缺少 FASTTRACK.dreamScenarios');
        return;
    }

    ['universal', 'family', 'occupation', 'assets'].forEach(function(category) {
        const events = dreamScenarios[category];
        if (!events || typeof events !== 'object') {
            addError('FASTTRACK.dreamScenarios 缺少分类 ' + category);
            return;
        }
        Object.keys(events).forEach(function(eventKey) {
            const event = events[eventKey];
            const pathName = 'FASTTRACK.dreamScenarios.' + category + '.' + eventKey;
            if (!event || typeof event !== 'object') {
                addError(pathName + ' 不是对象');
                return;
            }
            if (category === 'assets') {
                requireStrings(pathName, event, ['title', 'text']);
                requireNumber(pathName, event, 'cost', { gt: 0 });
                requireNumber(pathName, event, 'cashFlow', { min: 0 });
            } else {
                requireStrings(pathName, event, ['type']);
                ['name', 'text'].forEach(function(field) {
                    if (typeof event[field] !== 'string') {
                        addError(pathName + '.' + field + ' 缺失或不是字符串');
                    } else if (event[field].trim() === '') {
                        addWarning(pathName + '.' + field + ' 为空字符串（历史占位事件）');
                    }
                });
            }
        });
    });
}

/* ---------------- 核心常量 / i18n / 分词器门禁 ---------------- */

function validateConstants() {
    let constants;
    try {
        constants = require(path.join(ROOT, 'js', 'core', 'constants.js'));
    } catch (err) {
        addError('无法加载 core/constants.js：' + err.message);
        return;
    }

    const scenarios = constants.SCENARIO_CHOICES;
    if (!Array.isArray(scenarios) || scenarios.length !== 13) {
        addError('SCENARIO_CHOICES 必须为 13 条，实际为 ' + (Array.isArray(scenarios) ? scenarios.length : typeof scenarios));
        return;
    }

    const names = new Set();
    scenarios.forEach(function(job, index) {
        const label = 'SCENARIO_CHOICES[' + index + ']';
        if (!Array.isArray(job) || job.length !== 13) {
            addError(label + ' 必须是长度严格为 13 的数组');
            return;
        }
        if (!isNonEmptyString(job[0])) {
            addError(label + '[0] 职业名必须为非空字符串');
        } else if (names.has(job[0])) {
            addError(label + ' 职业名重复：' + job[0]);
        } else {
            names.add(job[0]);
        }
        for (let i = 1; i < 13; i++) {
            if (!isFiniteNumber(job[i])) {
                addError(label + '[' + i + '] 必须为有限数值，实际为 ' + String(job[i]));
            }
        }
    });
}

function validateI18n() {
    let i18n;
    try {
        i18n = require(path.join(ROOT, 'js', 'core', 'i18n.js'));
    } catch (err) {
        addError('无法加载 core/i18n.js：' + err.message);
        return;
    }

    const entries = i18n.getEntries();
    const en = entries.en || {};
    const zh = entries.zh || {};
    const keys = Array.from(new Set(Object.keys(en).concat(Object.keys(zh)))).sort();

    function placeholders(text) {
        const found = [];
        const re = /\{(\w+)\}/g;
        let match;
        while ((match = re.exec(text))) {
            found.push(match[1]);
        }
        return found.sort();
    }

    keys.forEach(function(key) {
        if (!Object.prototype.hasOwnProperty.call(en, key)) {
            addError('i18n 缺少 en 词条：' + key);
            return;
        }
        if (!Object.prototype.hasOwnProperty.call(zh, key)) {
            addError('i18n 缺少 zh 词条：' + key);
            return;
        }
        if (!isNonEmptyString(en[key]) || !isNonEmptyString(zh[key])) {
            addError('i18n 词条必须为非空字符串：' + key);
            return;
        }

        const enPlaceholders = placeholders(en[key]);
        const zhPlaceholders = placeholders(zh[key]);
        if (JSON.stringify(enPlaceholders) !== JSON.stringify(zhPlaceholders)) {
            addError('i18n 占位符不一致：' + key + ' en={' + enPlaceholders.join(',') + '} zh={' + zhPlaceholders.join(',') + '}');
        }

        const params = {};
        enPlaceholders.forEach(function(name) {
            params[name] = 'X';
        });
        ['en', 'zh'].forEach(function(locale) {
            const rendered = i18n.t(key, params, locale);
            if (/\{\w+\}/.test(rendered)) {
                addError('i18n 渲染后仍有悬空占位符：' + key + ' (' + locale + ') => ' + rendered);
            }
        });
    });
}

function validateTokenizerBoundaries() {
    const cases = [
        { source: '/* 未闭合', expected: /块注释未闭合/ },
        { source: "var x = '未闭合", expected: /字符串\/模板字符串未闭合/ },
        { source: 'var x = "第一行\n第二行";', expected: /未转义换行/ }
    ];
    cases.forEach(function(testCase, index) {
        const tokens = tokenizeSource(testCase.source);
        if (!tokens.issues.some(function(issue) { return testCase.expected.test(issue); })) {
            addError('tokenizeSource 边界自测 case ' + index + ' 未报告预期问题');
        }
    });

    const valid = tokenizeSource('/* ok */ var x = "a"; var y = `b`;');
    if (valid.issues.length > 0) {
        addError('tokenizeSource 正常输入误报：' + valid.issues.join('; '));
    }
}

/* ---------------- 执行与输出 ---------------- */

const cards = validateCards();
validateFastTrack();
validateConstants();
validateI18n();
validateTokenizerBoundaries();

const counts = cards && cards.smallDeal ? [
    'smallDeal=' + Object.keys(cards.smallDeal || {}).length,
    'bigDeal=' + Object.keys(cards.bigDeal || {}).length,
    'offer=' + Object.keys(cards.offer || {}).length,
    'doodad=' + Object.keys(cards.doodad || {}).length
].join(' / ') : '未读取';

console.log('CashFlowJs 数据校验 ' + (STRICT ? '（严格模式）' : '（标准模式）'));
console.log('牌库统计：' + counts);

if (errors.length > 0) {
    console.log('\n错误（' + errors.length + '）：');
    errors.forEach(function(message) {
        console.log('  ✗ ' + message);
    });
}

if (warnings.length > 0) {
    console.log('\n警告（' + warnings.length + '）：');
    warnings.forEach(function(message) {
        console.log('  ! ' + message);
    });
}

if (errors.length === 0 && warnings.length === 0) {
    console.log('\n通过：未发现缺失字段、重复键或异常数值。');
} else if (errors.length === 0) {
    console.log('\n通过：无结构性错误；存在 ' + warnings.length + ' 条历史数据一致性警告'
        + (STRICT ? '（严格模式下视为失败）。' : '（不影响退出码）。'));
} else {
    console.log('\n失败：发现 ' + errors.length + ' 条错误。');
}

if (errors.length > 0 || (STRICT && warnings.length > 0)) {
    process.exitCode = 1;
}
