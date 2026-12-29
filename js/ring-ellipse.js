/*
 * Step 4b 椭圆厚边棋盘（仪表盘模式专用，第三批）。
 * 只渲染 + 从 DOM 读棋子位置做同步，不回写游戏状态；经典界面不加载本模块。
 * 几何对齐 docs/design/01_rat_race_board.jpg：扁椭圆 24 格扇环 + 前侧外壁厚度带
 * + 后侧内壁厚度带 + 内凹绒面骰盘 + 中央常驻 3D 骰子 + 8 个动物棋子。
 * 棋子位置以真实棋盘 DOM（tokenSectionN / tokenSection2-N）为准；
 * 移动动画期间由 dashboard 的 MutationObserver -> refresh() -> syncRing 逐格跟随。
 */
(function() {
    'use strict';

    var APP = window.APP;
    if (!APP || typeof CASHFLOW_CORE === 'undefined') {
        return;
    }

    // 椭圆棋盘几何（viewBox 1000 x 430）
    var CX = 500, CY = 214;
    var RX = 452, RY = 136;        // 外缘
    var RXI = 216, RYI = 44;       // 内缘
    var TH = 18;                   // 前侧外壁厚度
    var TD = 12;                   // 后侧内壁厚度
    var START = 130;               // 起始角（对应预览摆位）
    var STEP = 15;                 // 24 格均分

    // 格类型 -> 顶面色/侧壁色/短标签（分类与 js/core/engine.js ratRaceSquareType 一致）
    var SQ = {
        opportunity: { top: '#45c468', side: '#237c3e', en: 'DEAL',  zh: '机会' },
        doodad:      { top: '#ee6256', side: '#a8342c', en: 'BILL',  zh: '支出' },
        offer:       { top: '#8c6ad6', side: '#523794', en: 'MKT',   zh: '市场' },
        payday:      { top: '#f5d150', side: '#b08d1e', en: 'PAY',   zh: '发薪' },
        charity:     { top: '#f3a143', side: '#ad641d', en: 'GIVE',  zh: '慈善' },
        kid:         { top: '#5cb2e4', side: '#2d6e9e', en: 'BABY',  zh: '添丁' },
        downsize:    { top: '#e34b44', side: '#96231e', en: 'JOB',   zh: '失业' }
    };
    // 完整标签词条键（第一档）与紧凑标签词条键（第二/三档）
    var SQ_FULL_KEY = {
        opportunity: 'ring.sq.opportunity',
        doodad: 'ring.sq.doodad',
        offer: 'ring.sq.offer',
        payday: 'ring.sq.payday',
        charity: 'ring.sq.charity',
        kid: 'ring.sq.kid',
        downsize: 'ring.sq.downsize'
    };
    var SQ_SHORT_KEY = {
        opportunity: 'ring.sqShort.opportunity',
        doodad: 'ring.sqShort.doodad',
        offer: 'ring.sqShort.offer',
        payday: 'ring.sqShort.payday',
        charity: 'ring.sqShort.charity',
        kid: 'ring.sqShort.kid',
        downsize: 'ring.sqShort.downsize'
    };
    var FULL = {
        opportunity: { en: 'OPPORTUNITY', zh: '机会' },
        doodad:      { en: 'DOODAD',      zh: '额外支出' },
        offer:       { en: 'MARKET',      zh: '市场风云' },
        payday:      { en: 'PAYCHECK',    zh: '发工资日' },
        charity:     { en: 'CHARITY',     zh: '慈善' },
        kid:         { en: 'BABY',        zh: '添丁' },
        downsize:    { en: 'DOWNSIZED',   zh: '失业' }
    };
    var SHORT_EN = {
        opportunity: 'DEAL', doodad: 'BILL', offer: 'MKT',
        payday: 'PAY', charity: 'GIVE', kid: 'BABY', downsize: 'JOB'
    };
    var SHORT_ZH = {
        opportunity: '机会', doodad: '支出', offer: '市场',
        payday: '发薪', charity: '慈善', kid: '添丁', downsize: '失业'
    };

    var refs = {
        container: null,
        svg: null,
        host: null,      // 棋子/骰盘覆盖层容器（HTML 绝对定位）
        tokens: null,
        dice: null,
        restCubes: [],
        avatar: null,
        playerName: null,
        rollBtn: null,
        ftChip: null,
        hintLeft: null,
        hintRight: null,
        labelNodes: [],
        textNodes: [],
        highway: { strip: null, cells: [], preview: null, previewList: null }
    };
    var lastDice = '';
    var tokenElements = [];

    function T(key, params) {
        var loc = APP.i18n && APP.i18n.getLocale ? APP.i18n.getLocale() : 'en';
        return CASHFLOW_CORE.i18n.t(key, params, loc);
    }

    function element(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text != null) {
            node.textContent = text;
        }
        return node;
    }

    function setText(node, value) {
        if (!node) {
            return;
        }
        var next = value == null ? '' : String(value);
        if (node.textContent !== next) {
            node.textContent = next;
        }
    }

    function svgEl(name, attrs) {
        var n = document.createElementNS('http://www.w3.org/2000/svg', name);
        for (var k in attrs) {
            n.setAttribute(k, attrs[k]);
        }
        return n;
    }

    function pt(a, rx, ry, dy) {
        var t = a * Math.PI / 180;
        return [CX + rx * Math.cos(t), CY + ry * Math.sin(t) + (dy || 0)];
    }

    function sectorPath(a0, a1) {
        var steps = 5, d = '';
        for (var i = 0; i <= steps; i++) {
            var p = pt(a0 + (a1 - a0) * i / steps, RX, RY);
            d += (i === 0 ? 'M' : 'L') + p[0].toFixed(2) + ',' + p[1].toFixed(2) + ' ';
        }
        for (var j = steps; j >= 0; j--) {
            var q = pt(a0 + (a1 - a0) * j / steps, RXI, RYI);
            d += 'L' + q[0].toFixed(2) + ',' + q[1].toFixed(2) + ' ';
        }
        return d + 'Z';
    }

    function wallQuad(a0, a1, rx, ry, drop) {
        var p1 = pt(a0, rx, ry), p2 = pt(a1, rx, ry);
        var p3 = pt(a1, rx, ry, drop), p4 = pt(a0, rx, ry, drop);
        return 'M' + p1[0].toFixed(2) + ',' + p1[1].toFixed(2) +
               ' L' + p2[0].toFixed(2) + ',' + p2[1].toFixed(2) +
               ' L' + p3[0].toFixed(2) + ',' + p3[1].toFixed(2) +
               ' L' + p4[0].toFixed(2) + ',' + p4[1].toFixed(2) + ' Z';
    }

    function buildSvg(types) {
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 1000 430');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', T('ring.aria'));
        svg.classList.add('cf-ellipse-svg');

        var defs = svgEl('defs', {});
        defs.innerHTML =
            '<radialGradient id="cfFelt" cx="50%" cy="36%" r="68%">' +
            '<stop offset="0%" stop-color="#4b3574"/>' +
            '<stop offset="58%" stop-color="#2c1d4a"/>' +
            '<stop offset="100%" stop-color="#170e2b"/>' +
            '</radialGradient>' +
            '<filter id="cfBoardShadow" x="-10%" y="-20%" width="120%" height="150%">' +
            '<feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#070312" flood-opacity="0.6"/>' +
            '</filter>';
        svg.appendChild(defs);

        // 底部椭圆投影
        svg.appendChild(svgEl('ellipse', { cx: CX, cy: CY + TH + 8, rx: RX + 6, ry: RY + 4, fill: '#0b0518', opacity: '0.48' }));

        // 1) 内圈后壁（sin<0 的上半圈内凹侧壁）
        for (var k = 0; k < 24; k++) {
            var a0i = START + k * STEP, a1i = a0i + STEP;
            for (var s = 0; s < 4; s++) {
                var b0 = a0i + s * 3.75, b1 = b0 + 3.75, bm = (b0 + b1) / 2;
                if (Math.sin(bm * Math.PI / 180) < 0) {
                    svg.appendChild(svgEl('path', { d: wallQuad(b0, b1, RXI, RYI, TD), fill: '#211438' }));
                }
            }
        }

        // 2) 外圈前侧壁（下半圈可见，按各格本色加深）
        for (var m = 0; m < 24; m++) {
            var stw = SQ[types[m]] || SQ.opportunity;
            var a0w = START + m * STEP, a1w = a0w + STEP;
            for (var t = 0; t < 5; t++) {
                var c0 = a0w + t * 3, c1 = c0 + 3, cm = (c0 + c1) / 2;
                if (Math.sin(cm * Math.PI / 180) > 0) {
                    svg.appendChild(svgEl('path', {
                        d: wallQuad(c0, c1, RX, RY, TH),
                        fill: stw.side,
                        stroke: 'rgba(0,0,0,0.18)',
                        'stroke-width': '0.5'
                    }));
                }
            }
        }

        // 3) 外壁底部金色包边弧线
        var rimD = '';
        for (var r = 0; r <= 120; r++) {
            var ang = 180 * r / 120;
            var pp = pt(ang, RX, RY, TH);
            rimD += (r === 0 ? 'M' : 'L') + pp[0].toFixed(2) + ',' + pp[1].toFixed(2) + ' ';
        }
        svg.appendChild(svgEl('path', { d: rimD, fill: 'none', stroke: '#d8b252', 'stroke-width': '2.6' }));

        // 4) 内凹绒面骰盘底
        svg.appendChild(svgEl('ellipse', {
            cx: CX, cy: CY + TD, rx: RXI, ry: RYI,
            fill: 'url(#cfFelt)', stroke: 'rgba(216,178,82,.5)', 'stroke-width': '1.2'
        }));

        // 5) 24 个扇形顶面 + 金线分隔
        for (var n = 0; n < 24; n++) {
            var st = SQ[types[n]] || SQ.opportunity;
            var a0 = START + n * STEP, a1 = a0 + STEP;
            svg.appendChild(svgEl('path', {
                d: sectorPath(a0, a1),
                fill: st.top,
                stroke: '#f2d079',
                'stroke-width': '1.35',
                'stroke-linejoin': 'round'
            }));
        }

        // 6) 内外圈金色细描边
        svg.appendChild(svgEl('ellipse', { cx: CX, cy: CY, rx: RX, ry: RY, fill: 'none', stroke: '#f6d985', 'stroke-width': '2.6' }));
        svg.appendChild(svgEl('ellipse', { cx: CX, cy: CY, rx: RXI, ry: RYI, fill: 'none', stroke: '#e8c56d', 'stroke-width': '2.2' }));

        // 7) 扇格文字：沿椭圆切线排布且永不倒立；按相邻格心距自动降级（完整双行/紧凑双行/单行中文）
        var mx = RXI + (RX - RXI) * 0.54, my = RYI + (RY - RYI) * 0.54;
        function centerAt(idx) {
            var mid = (START + idx * STEP + STEP / 2) * Math.PI / 180;
            return [CX + mx * Math.cos(mid), CY + my * Math.sin(mid)];
        }
        for (var q = 0; q < 24; q++) {
            var typ = types[q];
            var stl = FULL[typ] || FULL.opportunity;
            var pC = centerAt(q), pL = centerAt(q - 1), pR = centerAt(q + 1);
            var minDist = Math.min(
                Math.hypot(pC[0] - pL[0], pC[1] - pL[1]),
                Math.hypot(pC[0] - pR[0], pC[1] - pR[1])
            );
            var mid = (START + q * STEP + STEP / 2) * Math.PI / 180;
            var deg = Math.atan2(my * Math.cos(mid), -mx * Math.sin(mid)) * 180 / Math.PI;
            while (deg > 90) deg -= 180;
            while (deg <= -90) deg += 180;

            var g = svgEl('g', { transform: 'translate(' + pC[0].toFixed(1) + ',' + pC[1].toFixed(1) + ') rotate(' + deg.toFixed(1) + ')', 'text-anchor': 'middle' });
            var halo = { 'paint-order': 'stroke', stroke: 'rgba(255,248,225,0.38)', 'stroke-width': '2' };
            if (minDist >= 84) {
                var a1 = svgEl('text', Object.assign({ y: '-2', 'font-size': '10', 'font-weight': '800', 'letter-spacing': '0.4', fill: '#3b2044' }, halo));
                a1.textContent = stl.en;
                var b1 = svgEl('text', Object.assign({ y: '13', 'font-size': '12.5', 'font-weight': '800', fill: '#3b2044' }, halo));
                b1.textContent = stl.zh;
                g.appendChild(a1);
                g.appendChild(b1);
                refs.labelNodes.push({ node: a1, key: SQ_FULL_KEY[typ], tier: 1 });
                refs.labelNodes.push({ node: b1, key: SQ_FULL_KEY[typ], tier: 1 });
            } else if (minDist >= 52) {
                var a2 = svgEl('text', Object.assign({ y: '-1', 'font-size': '9.5', 'font-weight': '800', 'letter-spacing': '0.3', fill: '#3b2044' }, halo));
                a2.textContent = SQ[typ].en;
                var b2 = svgEl('text', Object.assign({ y: '11', 'font-size': '10.5', 'font-weight': '800', fill: '#3b2044' }, halo));
                b2.textContent = SQ[typ].zh;
                g.appendChild(a2);
                g.appendChild(b2);
                refs.labelNodes.push({ node: a2, key: SQ_SHORT_KEY[typ], tier: 2 });
                refs.labelNodes.push({ node: b2, key: SQ_SHORT_KEY[typ], tier: 2 });
            } else {
                var b3 = svgEl('text', Object.assign({ y: '4', 'font-size': '11.5', 'font-weight': '800', fill: '#3b2044' }, halo));
                b3.textContent = SHORT_ZH[typ];
                g.appendChild(b3);
                refs.labelNodes.push({ node: b3, key: SQ_SHORT_KEY[typ], tier: 3 });
            }
            svg.appendChild(g);
        }

        return svg;
    }

    function engineTypes() {
        var out = [];
        for (var i = 0; i < 24; i++) {
            var type = CASHFLOW_CORE.engine.ratRaceSquareType(i);
            out.push(type);
        }
        return out;
    }

    // 8 名玩家各一种动物造型棋子（与 js/ring-board.js 共用同一套素材路径）
    var TOKEN_IMAGES = [
        'assets/tokens/mouse-token.webp',
        'assets/tokens/turtle-token.webp',
        'assets/tokens/dog-token.webp',
        'assets/tokens/cat-token.webp',
        'assets/tokens/lion-token.webp',
        'assets/tokens/fox-token.webp',
        'assets/tokens/bear-token.webp',
        'assets/tokens/rabbit-token.webp'
    ];

    // 棋子坐标：沿格带中线（内缘偏外 34% 处）绝对定位
    function tokenPoint(pos) {
        var a = (START + pos * STEP + STEP / 2) * Math.PI / 180;
        var rx = RXI + (RX - RXI) * 0.34;
        var ry = RYI + (RY - RYI) * 0.34;
        return { x: CX + rx * Math.cos(a), y: CY + ry * Math.sin(a) };
    }

    // 掷骰动画层激活期间隐藏常驻骰子，避免与抛入的动画骰子同框重复（动画停稳后原位交接）
    var diceOverlayObs = null;
    function syncDiceHold() {
        var overlay = document.getElementById('dice-overlay');
        var active = !!(overlay && overlay.classList.contains('show'));
        if (refs.dice) {
            refs.dice.classList.toggle('cf-dice-hold', active);
        }
    }
    function ensureDiceOverlayObserver() {
        if (diceOverlayObs || typeof MutationObserver === 'undefined') {
            return;
        }
        var overlay = document.getElementById('dice-overlay');
        if (!overlay) {
            return;
        }
        diceOverlayObs = new MutationObserver(function() { syncDiceHold(); });
        diceOverlayObs.observe(overlay, { attributes: true, attributeFilter: ['class'] });
    }

    function buildRestCubes(values) {
        if (!refs.dice || !window.CF_DICE_3D) {
            return;
        }
        // 老鼠赛跑默认单骰：未掷骰前只摆 1 颗，真实数量在 cf:dice-result 中按 values 同步
        var vals = (Array.isArray(values) && values.length)
            ? values
            : [6];
        refs.dice.innerHTML = '';
        refs.restCubes = [];
        for (var i = 0; i < vals.length; i++) {
            var unit = window.CF_DICE_3D.createTiltCube(vals[i]);
            refs.dice.appendChild(unit.tilt);
            refs.restCubes.push(unit.ctrl);
        }
    }

    function syncRestValues(values) {
        if (!refs.dice || !window.CF_DICE_3D) {
            return;
        }
        var list = (Array.isArray(values) && values.length)
            ? values
            : [6];
        if (refs.restCubes.length !== list.length || refs.dice.children.length !== list.length) {
            buildRestCubes(list);
            return;
        }
        for (var i = 0; i < list.length; i++) {
            refs.restCubes[i].setValue(list[i]);
        }
    }

    document.addEventListener('cf:dice-result', function(e) {
        var detail = e && e.detail;
        if (detail && Array.isArray(detail.values)) {
            if (window.CF_DICE_3D) {
                window.CF_DICE_3D.setLastValues(detail.values);
            }
            syncRestValues(detail.values);
        }
    });

    function resolveRollTarget() {
        var ids = ['ft-roll-btn', 'roll-btn', 'roll2-btn'];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (el && !el.hidden && el.getClientRects().length > 0 &&
                window.getComputedStyle(el).visibility !== 'hidden') {
                return { el: el, kind: ids[i] };
            }
        }
        return null;
    }

    function createMascot(side, src) {
        var fig = element('figure', 'cf-mascot cf-mascot-' + side);
        var img = document.createElement('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        fig.appendChild(img);
        return fig;
    }

    // 气泡独立挂在舞台层，百分比直接相对舞台（与预览 .bubble 一致）
    function createBubble(side) {
        var bubble = element('div', 'cf-mascot-bubble cf-bubble-' + side);
        var text = element('span', 'cf-mascot-text');
        bubble.appendChild(text);
        return bubble;
    }

    function createRing(container) {
        if (!container) {
            return;
        }
        if (refs.container && refs.container.isConnected) {
            return;
        }
        reset();
        refs.container = container;
        container.classList.add('cf-ellipse-board');
        container.setAttribute('role', 'group');
        container.setAttribute('aria-label', T('ring.aria'));

        // 装饰层宿主：天际线挂 heroWrap；吉祥物挂舞台级（对齐预览：42% 高、站在舞台两侧）
        var decorHost = container.parentNode || container;
        var stageHost = (container.parentNode && container.parentNode.parentNode) || container;

        // 城市天际线横向交错平铺（对齐预览：4 块重叠交叉淡化 + 奇偶镜像，无缝接街）
        var sky = element('div', 'cf-skyline-band');
        [0, 20, 40, 60].forEach(function(l, idx) {
            var t = element('div', 'cf-sky-tile');
            t.style.left = l + '%';
            var im = document.createElement('img');
            im.src = 'assets/bg/city-skyline.webp';
            im.alt = '';
            if (idx % 2 === 1) {
                im.style.transform = 'scaleX(-1)';
            }
            t.appendChild(im);
            sky.appendChild(t);
        });
        decorHost.appendChild(sky);

        var svg = buildSvg(engineTypes());
        refs.svg = svg;
        container.appendChild(svg);

        // 棋子 + 中央骰盘覆盖层（HTML 绝对定位，避免 SVG 内嵌 <image> 压扁造型）
        var host = element('div', 'cf-ellipse-host');
        refs.host = host;
        container.appendChild(host);

        var tokens = element('div', 'cf-ellipse-tokens');
        tokens.setAttribute('aria-hidden', 'true');
        host.appendChild(tokens);
        refs.tokens = tokens;
        for (var i = 0; i < 8; i++) {
            var token = document.createElement('img');
            token.className = 'cf-ring-token cf-ring-token-' + (i + 1);
            token.alt = '';
            token.src = TOKEN_IMAGES[i];
            tokens.appendChild(token);
            tokenElements.push(token);
        }

        var center = element('div', 'cf-ring-center');
        refs.center = center;
        var dice = element('div', 'cf-ring-dice');
        dice.setAttribute('aria-hidden', 'true');
        refs.dice = dice;
        center.appendChild(dice);
        host.appendChild(center);
        buildRestCubes([6]);
        ensureDiceOverlayObserver();
        syncDiceHold();

        // 棋盘下方控制条：当前玩家头像 + 名字 + 掷骰按钮 + 快车道人数徽章
        var bar = element('div', 'cf-ring-playerbar');
        var avatar = document.createElement('img');
        avatar.className = 'cf-ring-avatar';
        avatar.alt = '';
        avatar.loading = 'lazy';
        avatar.decoding = 'async';
        refs.avatar = avatar;
        var name = element('div', 'cf-ring-player', '—');
        refs.playerName = name;
        var roll = element('button', 'cf-ring-roll', T('ring.rollFab'));
        roll.type = 'button';
        roll.addEventListener('click', function() {
            var target = resolveRollTarget();
            if (target && !target.el.disabled) {
                target.el.click();
            }
        });
        refs.rollBtn = roll;
        var ftChip = element('div', 'cf-ring-ft-chip');
        refs.ftChip = ftChip;
        // 对齐预览 roll-fab：胶囊内只显示掷骰按钮；头像/名字/徽章保留引用供状态同步但不挂载
        bar.appendChild(roll);
        stageHost.appendChild(bar);

        stageHost.appendChild(createMascot('left', 'assets/careers/mouse-coach.webp'));
        stageHost.appendChild(createBubble('left'));
        stageHost.appendChild(createMascot('right', 'assets/careers/turtle-apprentice.webp'));
        stageHost.appendChild(createBubble('right'));
        refs.hintLeft = stageHost.querySelector('.cf-bubble-left .cf-mascot-text');
        refs.hintRight = stageHost.querySelector('.cf-bubble-right .cf-mascot-text');
    }

    function readTokenPlacements() {
        var out = [];
        for (var i = 1; i <= 8; i++) {
            var el = document.getElementById('player' + i + '-piece');
            var place = null;
            if (el && el.parentNode && el.parentNode.id) {
                var m = /^tokenSection(\d+)$/.exec(el.parentNode.id);
                if (m) {
                    place = { board: 'rat', pos: Number(m[1]) };
                } else {
                    var m2 = /^tokenSection2-(\d+)$/.exec(el.parentNode.id);
                    if (m2) {
                        place = { board: 'ft', pos: Number(m2[1]) };
                    }
                }
            }
            out.push(place);
        }
        return out;
    }

    function renderTokens(placements) {
        if (!refs.host) {
            return;
        }
        var groups = Object.create(null);
        placements.forEach(function(place, index) {
            if (place && place.board === 'rat') {
                (groups[place.pos] = groups[place.pos] || []).push(index);
            }
        });
        for (var p = 0; p < 8; p++) {
            var token = tokenElements[p];
            var place = placements[p];
            if (place && place.board === 'rat') {
                var members = groups[place.pos];
                var k = members.indexOf(p);
                var n = members.length;
                var offset = (k - (n - 1) / 2);
                var a = (START + place.pos * STEP + STEP / 2) * Math.PI / 180;
                var rx = RXI + (RX - RXI) * 0.34;
                var ry = RYI + (RY - RYI) * 0.34;
                var x = CX + rx * Math.cos(a);
                var y = CY + ry * Math.sin(a);
                var pt2 = { x: x + offset * 11, y: y + offset * 3 };
                token.style.display = 'block';
                token.style.left = ((pt2.x / 1000) * 100).toFixed(3) + '%';
                token.style.top = ((pt2.y / 430) * 100).toFixed(3) + '%';
            } else {
                token.style.display = 'none';
            }
        }
    }

    function syncCenter(state, placements) {
        if (!refs.center) {
            return;
        }
        syncDiceHold();

        var player = state.player;
        setText(refs.playerName, player && player.name ? player.name : '—');
        var job = player && player.jobTitle && player.jobTitle[0] ? player.jobTitle[0] : null;
        var base = CAREER_AVATAR_MAP[job];
        var src = base ? 'assets/avatars/' + base + '-avatar.webp' : null;
        if (src && refs.avatar.getAttribute('src') !== src) {
            refs.avatar.src = src;
        }
        refs.avatar.style.display = src ? 'block' : 'none';

        var target = resolveRollTarget();
        if (target) {
            if (refs.rollBtn.hidden) {
                refs.rollBtn.hidden = false;
            }
            refs.rollBtn.disabled = target.el.disabled;
            var key = target.kind === 'ft-roll-btn' ? 'ring.rollFt'
                : (target.kind === 'roll2-btn' ? 'ring.rollDouble' : 'ring.rollFab');
            setText(refs.rollBtn, T(key));
        } else {
            if (!refs.rollBtn.hidden) {
                refs.rollBtn.hidden = true;
            }
        }

        var ftCount = 0;
        placements.forEach(function(p) {
            if (p && p.board === 'ft') {
                ftCount++;
            }
        });
        if (ftCount > 0) {
            setText(refs.ftChip, T('ring.ftChip', { n: ftCount }));
            refs.ftChip.style.display = 'block';
        } else {
            refs.ftChip.style.display = 'none';
        }
    }

    function syncMascots(state) {
        if (refs.hintLeft) {
            var name = state.player && state.player.name ? state.player.name : '—';
            setText(refs.hintLeft, '“' + T('ring.hint.roll', { name: name }) + '”');
        }
        if (refs.hintRight) {
            var pct = Math.round((state.passiveRatio || 0) * 100);
            setText(refs.hintRight, '“' + T('ring.hint.passive', { pct: pct }) + '”');
        }
    }

    function syncRing(state) {
        if (!refs.container) {
            return;
        }
        var placements = readTokenPlacements();
        renderTokens(placements);
        syncCenter(state, placements);
        syncMascots(state);
        refs.labelNodes.forEach(function(entry) {
            if (entry && entry.node && entry.node.textContent !== undefined) {
                setText(entry.node, T(entry.key));
            }
        });
    }

    function reset() {
        if (diceOverlayObs) {
            diceOverlayObs.disconnect();
            diceOverlayObs = null;
        }
        refs.container = null;
        refs.svg = null;
        refs.host = null;
        refs.tokens = null;
        refs.dice = null;
        refs.restCubes = [];
        refs.avatar = null;
        refs.playerName = null;
        refs.rollBtn = null;
        refs.ftChip = null;
        refs.hintLeft = null;
        refs.hintRight = null;
        refs.labelNodes = [];
        tokenElements = [];
        resetHighway();
        lastDice = '';
    }

    function resetHighway() {
        refs.highway.strip = null;
        refs.highway.cells = [];
        refs.highway.preview = null;
        refs.highway.previewList = null;
    }

    // ===== 快车道公路（沿用 Step4a 的 cf-road-* 结构与样式，含跑车棋子） =====
    var CAREER_AVATAR_MAP = {
        'Airline Pilot': 'dog-pilot',
        'Business Manager': 'mouse-coach',
        'Doctor (MD)': 'cat-doctor',
        'Engineer': 'engineer-fox',
        'Janitor': 'turtle-apprentice',
        'Lawyer': 'raccoon-professor',
        'Mechanic': 'squirrel-mechanic',
        'Nurse': 'nurse-rabbit',
        'Police Officer': 'dog-police',
        'Secretary': 'secretary-owl',
        'Teacher (K-12)': 'civet-professor',
        'Truck Driver': 'truck-driver-bear',
        'CEO': 'ceo-lion'
    };

    var FT_STYLES = {
        cashFlowDay: { color: '#e2c31f', icon: '💰', label: 'ring.ft.cashflowDay' },
        dream: { color: '#1aa88c', icon: '🌟', label: 'ring.ft.dream' },
        doodad: { color: '#d2453a', icon: '⚠️', label: 'ring.ft.doodad' },
        'opportunity-roll': { color: '#c98f2e', icon: '🎲', label: 'ring.ft.roll' },
        opportunity: { color: '#2e9e4f', icon: '💼', label: 'ring.ft.opportunity' },
        charity: { color: '#a06cd5', icon: '💝', label: 'ring.ft.charity' }
    };

    var TOKEN_COLORS = ['#2ec15c', '#d43b2e', '#3b7dd8', '#4a4d55', '#e14a92', '#17c2a8', '#ed9c2f', '#f2f2f2'];

    function buildRoadStrip() {
        var strip = element('div', 'cf-road-strip');
        strip.setAttribute('aria-label', T('ring.ft.title'));
        var cells = [];
        for (var pos = 1; pos <= 40; pos++) {
            var type = CASHFLOW_CORE.engine.fastTrackSquareType(pos);
            var style = FT_STYLES[type] || FT_STYLES.opportunity;
            var cell = element('div', 'cf-road-cell');
            cell.setAttribute('data-pos', String(pos));
            cell.style.background = style.color;
            cell.title = pos + ' · ' + T(style.label);
            cell.appendChild(element('span', '', style.icon));
            strip.appendChild(cell);
            cells.push(cell);
        }
        return { strip: strip, cells: cells };
    }

    function buildPreview() {
        var wrap = element('div', 'cf-road-preview');
        var title = element('div', 'cf-road-preview-title', T('ring.ft.title'));
        var list = element('ul', 'cf-road-preview-list');
        wrap.appendChild(title);
        wrap.appendChild(list);
        return { wrap: wrap, title: title, list: list };
    }

    function createHighway(container) {
        if (!container) {
            return;
        }
        if (refs.highway.strip && refs.highway.strip.isConnected) {
            return;
        }
        resetHighway();
        var hero = element('div', 'cf-road-hero');
        var stripData = buildRoadStrip();
        hero.appendChild(stripData.strip);
        refs.highway.strip = stripData.strip;
        refs.highway.cells = stripData.cells;
        var preview = buildPreview();
        refs.highway.preview = preview.wrap;
        refs.highway.previewList = preview.list;
        container.appendChild(hero);
        container.appendChild(preview.wrap);
    }

    function syncHighway(state) {
        if (!refs.highway.strip) {
            return;
        }
        var cells = refs.highway.cells;
        cells.forEach(function(cell) {
            cell.classList.remove('cf-road-current');
            var car = cell.querySelector('.cf-road-car');
            if (car) {
                cell.removeChild(car);
            }
        });

        var placements = readTokenPlacements();
        placements.forEach(function(place, index) {
            if (place && place.board === 'ft') {
                var cell = cells[place.pos - 1];
                if (cell) {
                    var dot = element('i', 'cf-road-car');
                    dot.style.setProperty('--car-color', TOKEN_COLORS[index]);
                    dot.title = 'P' + (index + 1);
                    cell.appendChild(dot);
                }
            }
        });

        var list = refs.highway.previewList;
        if (!list) {
            return;
        }
        while (list.firstChild) {
            list.removeChild(list.firstChild);
        }
        var player = state.player;
        if (!player || player.fastTrack !== true || typeof player.position !== 'number') {
            refs.highway.preview.style.display = 'none';
            return;
        }
        refs.highway.preview.style.display = 'block';
        var pos = player.position;
        for (var d = 0; d <= 12; d++) {
            var p = ((pos + d - 1) % 40) + 1;
            var type = CASHFLOW_CORE.engine.fastTrackSquareType(p);
            if (type === 'opportunity') {
                continue;
            }
            var style = FT_STYLES[type];
            var label = T(style.label);
            var li = element('li', '');
            li.textContent = d === 0
                ? T('ring.ft.here', { label: label })
                : T('ring.ft.ahead', { label: label, d: d });
            list.appendChild(li);
        }
        if (refs.highway.previewList.children.length === 0) {
            refs.highway.preview.style.display = 'none';
        }
    }

    window.CASHFLOW_ELLIPSE = {
        createRing: createRing,
        syncRing: syncRing,
        createHighway: createHighway,
        syncHighway: syncHighway,
        reset: reset
    };
})();
