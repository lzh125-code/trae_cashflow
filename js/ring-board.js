/*
 * Step 4a 环形棋盘与快车道公路（仪表盘模式专用）。
 * 只渲染 + 从 DOM 读棋子位置做同步，不回写游戏状态；经典界面不加载本模块。
 * 棋子位置以真实棋盘 DOM（tokenSectionN / tokenSection2-N）为准，
 * 移动动画期间由 dashboard 的 MutationObserver -> refresh() -> syncRing 逐格跟随。
 */
(function() {
    'use strict';

    var APP = window.APP;
    if (!APP) {
        return;
    }

    var SIZE = 440;
    var CENTER = SIZE / 2;
    var INNER = 128;
    var OUTER = 192;
    var TOKEN_R = 162;
    var ICON_R = 148;
    var LABEL_R = 180;

    var refs = {
        container: null,
        center: null,
        tokens: null,
        dice: null,
        restCubes: [],
        playerName: null,
        playerAvatar: null,
        rollBtn: null,
        ftChip: null,
        hintLeft: null,
        hintRight: null,
        labelNodes: [],
        highway: { strip: null, cells: [], preview: null, previewList: null }
    };
    var lastDice = '';

    function T(key, params) {
        if (window.CASHFLOW_CORE && window.CASHFLOW_CORE.i18n) {
            var loc = APP.i18n && APP.i18n.getLocale ? APP.i18n.getLocale() : 'en';
            return window.CASHFLOW_CORE.i18n.t(key, params, loc);
        }
        return key;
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

    function polar(angleDeg, radius) {
        var rad = angleDeg * Math.PI / 180;
        return { x: CENTER + radius * Math.cos(rad), y: CENTER + radius * Math.sin(rad) };
    }

    function cellAngle(index) {
        return -90 + index * 15;
    }

    // 格类型 -> 颜色/图标（分类与 js/core/engine.js 的 ratRaceSquareType 保持一致）
    var RING_SQUARES = {
        opportunity: { color: '#2e9e4f', icon: '💼', showLabel: false },
        doodad: { color: '#d2453a', icon: '💸', showLabel: true, label: 'ring.sq.doodad' },
        offer: { color: '#3b7dd8', icon: '🏠', showLabel: true, label: 'ring.sq.offer' },
        payday: { color: '#e2c31f', icon: '💵', showLabel: true, label: 'ring.sq.payday' },
        charity: { color: '#d8b45a', icon: '💝', showLabel: true, label: 'ring.sq.charity' },
        kid: { color: '#1aa88c', icon: '🍼', showLabel: true, label: 'ring.sq.kid' },
        downsize: { color: '#5a7485', icon: '📉', showLabel: true, label: 'ring.sq.downsize' }
    };

    // 快车道 40 格分类（与 engine.fastTrackSquareType 一致）
    var FT_STYLES = {
        cashFlowDay: { color: '#e2c31f', icon: '💰', label: 'ring.ft.cashflowDay' },
        dream: { color: '#1aa88c', icon: '🌟', label: 'ring.ft.dream' },
        doodad: { color: '#d2453a', icon: '⚠️', label: 'ring.ft.doodad' },
        'opportunity-roll': { color: '#c98f2e', icon: '🎲', label: 'ring.ft.roll' },
        opportunity: { color: '#2e9e4f', icon: '💼', label: 'ring.ft.opportunity' },
        charity: { color: '#a06cd5', icon: '💝', label: 'ring.ft.charity' }
    };

    var TOKEN_COLORS = ['#2ec15c', '#d43b2e', '#3b7dd8', '#4a4d55', '#e14a92', '#17c2a8', '#ed9c2f', '#f2f2f2'];

    // 职业名 -> 头像文件名（与 js/dashboard.js 保持一致）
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

    function careerAvatarSrc(playerObj) {
        var job = playerObj && playerObj.jobTitle && playerObj.jobTitle[0];
        var base = CAREER_AVATAR_MAP[job];
        return base ? 'assets/avatars/' + base + '-avatar.webp' : null;
    }

    function buildSvg() {
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 ' + SIZE + ' ' + SIZE);
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', T('ring.aria'));
        svg.classList.add('cf-ring-svg');

        for (var i = 0; i < 24; i++) {
            var a = cellAngle(i);
            var type = CASHFLOW_CORE.engine.ratRaceSquareType(i);
            var style = RING_SQUARES[type] || RING_SQUARES.opportunity;
            var gap = 0.7;
            var p0 = polar(a - 7.5 + gap, INNER);
            var p1 = polar(a + 7.5 - gap, INNER);
            var p2 = polar(a + 7.5 - gap, OUTER);
            var p3 = polar(a - 7.5 + gap, OUTER);

            var path = document.createElementNS(ns, 'path');
            path.setAttribute('d',
                'M' + p0.x.toFixed(1) + ' ' + p0.y.toFixed(1) +
                ' A' + INNER + ' ' + INNER + ' 0 0 1 ' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) +
                ' L' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1) +
                ' A' + OUTER + ' ' + OUTER + ' 0 0 1 ' + p3.x.toFixed(1) + ' ' + p3.y.toFixed(1) + ' Z');
            path.setAttribute('fill', style.color);
            path.setAttribute('stroke', 'rgba(255,255,255,.28)');
            path.setAttribute('stroke-width', '1');
            svg.appendChild(path);

            var icon = document.createElementNS(ns, 'text');
            var ip = polar(a, ICON_R);
            icon.setAttribute('x', ip.x.toFixed(1));
            icon.setAttribute('y', (ip.y + 5).toFixed(1));
            icon.setAttribute('text-anchor', 'middle');
            icon.setAttribute('font-size', '15');
            icon.textContent = style.icon;
            svg.appendChild(icon);

            if (style.showLabel) {
                var lab = document.createElementNS(ns, 'text');
                var lp = polar(a, LABEL_R);
                lab.setAttribute('x', lp.x.toFixed(1));
                lab.setAttribute('y', (lp.y + 2).toFixed(1));
                lab.setAttribute('text-anchor', 'middle');
                lab.setAttribute('font-size', '6.5');
                lab.setAttribute('font-weight', '600');
                lab.setAttribute('fill', '#fff');
                lab.textContent = T(style.label);
                svg.appendChild(lab);
                refs.labelNodes.push({ node: lab, key: style.label });
            }
        }
        return svg;
    }

    function createMascot(side, src) {
        var fig = element('figure', 'cf-mascot cf-mascot-' + side);
        var img = document.createElement('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        var caption = element('figcaption', 'cf-mascot-bubble');
        var text = element('span', 'cf-mascot-text');
        caption.appendChild(text);
        fig.appendChild(img);
        fig.appendChild(caption);
        return fig;
    }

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

    function resetHighway() {
        refs.highway.strip = null;
        refs.highway.cells = [];
        refs.highway.preview = null;
        refs.highway.previewList = null;
    }

    function reset() {
        refs.container = null;
        refs.center = null;
        refs.tokens = null;
        refs.dice = null;
        refs.restCubes = [];
        refs.playerName = null;
        refs.playerAvatar = null;
        refs.rollBtn = null;
        refs.ftChip = null;
        refs.hintLeft = null;
        refs.hintRight = null;
        refs.labelNodes = [];
        resetHighway();
        lastDice = '';
    }

    // 8 名玩家各一种动物造型棋子（透明水晶鼠 + 7 个已上色动物棋子），颜色由素材本身呈现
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

    function buildRestCubes(values) {
        if (!refs.dice || !window.CF_DICE_3D) {
            return;
        }
        var vals = (Array.isArray(values) && values.length)
            ? values
            : window.CF_DICE_3D.getLastValues();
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
            : window.CF_DICE_3D.getLastValues();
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

    function createRing(container) {
        if (!container) {
            return;
        }
        if (refs.container && refs.container.isConnected) {
            return;
        }
        reset();
        refs.container = container;
        container.classList.add('cf-ring-board');
        container.setAttribute('role', 'group');
        container.setAttribute('aria-label', T('ring.aria'));

        container.appendChild(buildSvg());

        var tokens = element('div', 'cf-ring-tokens');
        tokens.setAttribute('aria-hidden', 'true');
        container.appendChild(tokens);
        refs.tokens = tokens;

        var center = element('div', 'cf-ring-center');
        refs.center = center;
        var avatar = document.createElement('img');
        avatar.className = 'cf-ring-avatar';
        avatar.alt = '';
        avatar.loading = 'lazy';
        avatar.decoding = 'async';
        refs.playerAvatar = avatar;
        var dice = element('div', 'cf-ring-dice');
        dice.setAttribute('aria-hidden', 'true');
        refs.dice = dice;
        var name = element('div', 'cf-ring-player', '—');
        refs.playerName = name;
        var roll = element('button', 'cf-ring-roll', T('ring.roll'));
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
        center.appendChild(avatar);
        center.appendChild(dice);
        center.appendChild(name);
        center.appendChild(roll);
        center.appendChild(ftChip);
        container.appendChild(center);
        buildRestCubes(null);

        container.appendChild(createMascot('left', 'assets/careers/mouse-coach.webp'));
        container.appendChild(createMascot('right', 'assets/careers/turtle-apprentice.webp'));
        refs.hintLeft = container.querySelector('.cf-mascot-left .cf-mascot-text');
        refs.hintRight = container.querySelector('.cf-mascot-right .cf-mascot-text');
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
        if (!refs.tokens) {
            return;
        }
        var groups = Object.create(null);
        placements.forEach(function(place, index) {
            if (place && place.board === 'rat') {
                (groups[place.pos] = groups[place.pos] || []).push(index);
            }
        });
        for (var p = 0; p < 8; p++) {
            var token = refs.tokens.children[p];
            if (!token) {
                token = document.createElement('img');
                token.className = 'cf-ring-token cf-ring-token-' + (p + 1);
                token.alt = '';
                refs.tokens.appendChild(token);
            }
            if (token.getAttribute('src') !== TOKEN_IMAGES[p]) {
                token.src = TOKEN_IMAGES[p];
            }
            var place = placements[p];
            if (place && place.board === 'rat') {
                var members = groups[place.pos];
                var k = members.indexOf(p);
                var n = members.length;
                var offset = (k - (n - 1) / 2);
                var a = cellAngle(place.pos) + offset * 3.4;
                var r = TOKEN_R + offset * 7;
                var pt = polar(a, r);
                token.style.display = 'block';
                token.style.left = ((pt.x / SIZE) * 100).toFixed(3) + '%';
                token.style.top = ((pt.y / SIZE) * 100).toFixed(3) + '%';
            } else {
                token.style.display = 'none';
            }
        }
    }

    function syncCenter(state, placements) {
        if (!refs.center) {
            return;
        }
        if (window.CF_DICE_3D) {
            syncRestValues(window.CF_DICE_3D.getLastValues());
        }

        var player = state.player;
        setText(refs.playerName, player && player.name ? player.name : '—');
        var src = careerAvatarSrc(player);
        if (src && refs.playerAvatar.getAttribute('src') !== src) {
            refs.playerAvatar.src = src;
        }
        refs.playerAvatar.style.display = src ? 'block' : 'none';

        var target = resolveRollTarget();
        if (target) {
            if (refs.rollBtn.hidden) {
                refs.rollBtn.hidden = false;
            }
            refs.rollBtn.disabled = target.el.disabled;
            var key = target.kind === 'ft-roll-btn' ? 'ring.rollFt'
                : (target.kind === 'roll2-btn' ? 'ring.rollDouble' : 'ring.roll');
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

    function setText(node, value) {
        if (!node) {
            return;
        }
        var next = value == null ? '' : String(value);
        if (node.textContent !== next) {
            node.textContent = next;
        }
    }

    function syncMascots(state) {
        if (refs.hintLeft) {
            var name = state.player && state.player.name ? state.player.name : '—';
            setText(refs.hintLeft, T('ring.hint.roll', { name: name }));
        }
        if (refs.hintRight) {
            var pct = Math.round((state.passiveRatio || 0) * 100);
            setText(refs.hintRight, T('ring.hint.passive', { pct: pct }));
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
        refs.labelNodes.forEach(function(item) {
            setText(item.node, T(item.key));
        });
    }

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

    window.CASHFLOW_RING = {
        createRing: createRing,
        syncRing: syncRing,
        createHighway: createHighway,
        syncHighway: syncHighway,
        reset: reset
    };
})();
