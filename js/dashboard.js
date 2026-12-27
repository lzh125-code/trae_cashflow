/*
 * Step 4a 渐进式仪表盘壳层。
 * 只搬移既有 DOM 节点，不复制游戏 ID；卸载时通过原位注释恢复。
 */
(function() {
    'use strict';

    var APP = window.APP;
    var VM = window.CASHFLOW_DASHBOARD && window.CASHFLOW_DASHBOARD.viewModel;
    if (!APP || !VM) {
        return;
    }

    var PREF_KEY = 'cashflow.ui.dashboard';
    var GLOW_KEY = 'cashflow.ui.glow';
    var mounted = false;
    var mounting = false;
    var records = [];
    var avatarRows = [];
    var assetNodes = Object.create(null);
    var refs = {};
    var root = null;
    var boardDrawer = null;
    var boardOpen = false;
    var mobileTab = 'stage';
    var refreshTimer = null;
    var observer = null;
    var waitObserver = null;
    var restoreButton = null;
    var query = new URLSearchParams(window.location.search);
    var legacyOverride = query.get('ui') === 'legacy';
    var dashboardOverride = query.get('ui') === 'dashboard';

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

    function T(key, params) {
        if (window.CASHFLOW_CORE && window.CASHFLOW_CORE.i18n) {
            return window.CASHFLOW_CORE.i18n.t(key, params, locale());
        }
        return key;
    }

    function locale() {
        return APP.i18n && APP.i18n.getLocale ? APP.i18n.getLocale() : 'en';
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

    function setMoney(node, value) {
        var formatted;
        if (APP.display && typeof APP.display.numWithCommas === 'function') {
            formatted = APP.display.numWithCommas(Math.round(Number(value) || 0));
        } else {
            formatted = String(Math.round(Number(value) || 0));
        }
        setText(node, formatted);
    }

    function setSignedTone(node, value) {
        if (!node) {
            return;
        }
        node.classList.toggle('cf-negative', Number(value) < 0);
        node.classList.toggle('cf-positive', Number(value) > 0);
    }

    function readStorage(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    }

    function writeStorage(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (error) {
            // 存储不可用时仅保留当前页面状态。
        }
    }

    function dashboardPreferred() {
        if (legacyOverride) {
            return false;
        }
        if (dashboardOverride) {
            return true;
        }
        return readStorage(PREF_KEY) !== 'off';
    }

    function currentState() {
        return VM.createViewModel({
            players: APP.players,
            currentPlayer: APP.currentPlayer,
            turnCount: APP.turnCount,
            currentDeal: APP.currentDeal,
            currentSettlement: APP.currentSettlement,
            settlementOffer: APP.settlementOffer,
            remainingPlayers: APP.remainingPlayers,
            locale: locale()
        });
    }

    function moveNode(id, parent) {
        var node = document.getElementById(id);
        if (!node || !parent) {
            return null;
        }
        var marker = document.createComment('cf-original:' + id);
        node.parentNode.insertBefore(marker, node);
        parent.appendChild(node);
        records.push({ node: node, marker: marker });
        return node;
    }

    function makeAssetSlot(name, labelKey, initial, extraClass) {
        var slot = element('div', 'cf-asset-slot ' + (extraClass || ''));
        slot.setAttribute('data-asset', name);
        var image = document.createElement('img');
        image.alt = T(labelKey);
        image.loading = 'lazy';
        image.decoding = 'async';
        var fallback = element('span', 'cf-asset-fallback', initial || 'CF');
        fallback.setAttribute('aria-hidden', 'true');
        var record = { slot: slot, image: image, fallback: fallback, loadedSrc: null, failed: false };
        image.addEventListener('error', function() {
            record.failed = true;
            image.style.display = 'none';
            fallback.style.display = 'flex';
            slot.setAttribute('data-asset-state', 'fallback');
        });
        slot.appendChild(image);
        slot.appendChild(fallback);
        assetNodes[name] = record;
        return slot;
    }

    function applyAsset(name, initial) {
        var record = assetNodes[name];
        if (!record) {
            return;
        }
        var assets = window.CASHFLOW_ASSETS || {};
        var mapping = assets[name];
        var src = mapping && typeof mapping === 'object' ? mapping.src : mapping;
        if (src !== record.loadedSrc) {
            record.loadedSrc = src || null;
            record.failed = false;
        }
        setText(record.fallback, initial || 'CF');
        if (!src || record.failed) {
            record.image.removeAttribute('src');
            record.image.style.display = 'none';
            record.fallback.style.display = 'flex';
            record.slot.setAttribute('data-asset-state', 'fallback');
            return;
        }
        if (record.image.getAttribute('src') !== src) {
            record.image.src = src;
        }
        record.image.style.display = 'block';
        record.fallback.style.display = 'none';
        record.slot.setAttribute('data-asset-state', 'image');
    }

    function makePanel(area, titleKey, className) {
        var panel = element('section', 'cf-panel cf-' + area + (className ? ' ' + className : ''));
        panel.setAttribute('data-cf-area', area);
        var heading = element('header', 'cf-panel-heading');
        var title = element('h2', '', T(titleKey));
        title.setAttribute('data-cf-i18n', titleKey);
        heading.appendChild(title);
        var close = element('button', 'cf-drawer-close', '×');
        close.type = 'button';
        close.setAttribute('data-cf-action', 'close-drawer');
        close.setAttribute('data-cf-i18n-title', 'dashboard.closeDrawer');
        close.title = T('dashboard.closeDrawer');
        close.setAttribute('aria-label', close.title);
        heading.appendChild(close);
        panel.appendChild(heading);
        root.appendChild(panel);
        return { panel: panel, heading: heading };
    }

    function makeKpi(labelKey, valueClass) {
        var item = element('div', 'cf-kpi-item');
        var label = element('span', 'cf-kpi-label', T(labelKey));
        label.setAttribute('data-cf-i18n', labelKey);
        var value = element('output', 'cf-kpi-value ' + (valueClass || ''), '0');
        item.appendChild(label);
        item.appendChild(value);
        return { item: item, value: value };
    }

    function buildShell() {
        root = document.getElementById('game-area');
        root.classList.add('cf-shell');
        root.setAttribute('data-mobile-tab', mobileTab);

        var header = element('header', 'cf-topbar');
        header.setAttribute('data-cf-shell', '');
        var brand = element('div', 'cf-brand');
        var title = element('div', 'cf-brand-title', T('dashboard.title'));
        title.setAttribute('data-cf-i18n', 'dashboard.title');
        var meta = element('div', 'cf-brand-meta');
        refs.round = element('span', 'cf-round');
        refs.job = element('span', 'cf-job');
        meta.appendChild(refs.round);
        meta.appendChild(refs.job);
        brand.appendChild(title);
        brand.appendChild(meta);
        header.appendChild(brand);

        var menu = element('div', 'cf-menu-mount');
        moveNode('game-menu', menu);
        header.appendChild(menu);

        var controls = element('div', 'cf-top-controls');
        var language = moveNode('language-toggle', controls);
        if (language) {
            language.classList.add('cf-top-button');
        }
        var help = moveNode('help-btn', controls);
        if (help) {
            help.classList.add('cf-top-button');
        }
        var glow = element('button', 'cf-top-button', T('dashboard.glow'));
        glow.type = 'button';
        glow.setAttribute('data-cf-action', 'toggle-glow');
        glow.setAttribute('data-cf-i18n', 'dashboard.glow');
        var classic = element('button', 'cf-top-button cf-classic-button', T('dashboard.classicUi'));
        classic.type = 'button';
        classic.setAttribute('data-cf-action', 'classic-ui');
        classic.setAttribute('data-cf-i18n', 'dashboard.classicUi');
        var decorations = element('div', 'cf-window-decorations');
        decorations.setAttribute('aria-hidden', 'true');
        for (var dot = 0; dot < 3; dot++) {
            decorations.appendChild(element('span'));
        }
        controls.appendChild(glow);
        controls.appendChild(classic);
        controls.appendChild(decorations);
        header.appendChild(controls);
        root.appendChild(header);

        var kpi = element('div', 'cf-kpi-bar');
        kpi.setAttribute('data-cf-shell', '');
        refs.kpiCash = makeKpi('dashboard.cash');
        refs.kpiPayday = makeKpi('dashboard.monthlyCashflow');
        refs.kpiPassive = makeKpi('dashboard.passiveIncome', 'cf-positive');
        refs.kpiExpenses = makeKpi('dashboard.totalExpenses', 'cf-expense');
        refs.kpiRound = makeKpi('dashboard.round');
        kpi.appendChild(refs.kpiCash.item);
        kpi.appendChild(refs.kpiPayday.item);
        kpi.appendChild(refs.kpiPassive.item);
        kpi.appendChild(refs.kpiExpenses.item);
        kpi.appendChild(refs.kpiRound.item);
        header.appendChild(kpi);

        var players = element('section', 'cf-players-panel cf-paper');
        players.setAttribute('data-cf-shell', '');
        var playerMount = element('div', 'cf-player-list-mount');
        moveNode('player-list-table', playerMount);
        players.appendChild(playerMount);
        refs.remaining = element('span', 'cf-remaining');
        players.appendChild(refs.remaining);
        root.appendChild(players);

        var ring = element('section', 'cf-passive-ring-panel cf-paper');
        ring.setAttribute('data-cf-shell', '');
        var ringVisual = element('div', 'cf-passive-ring');
        refs.ring = ringVisual;
        refs.ringValue = element('strong', '');
        var ringLabel = element('span', '', T('dashboard.passiveProgress'));
        ringLabel.setAttribute('data-cf-i18n', 'dashboard.passiveProgress');
        ringVisual.appendChild(refs.ringValue);
        ringVisual.appendChild(ringLabel);
        ring.appendChild(ringVisual);
        var ringNumbers = element('div', 'cf-ring-numbers');
        refs.ringPassive = element('strong', 'cf-positive');
        refs.ringExpenses = element('span', 'cf-expense');
        ringNumbers.appendChild(refs.ringPassive);
        ringNumbers.appendChild(refs.ringExpenses);
        ring.appendChild(ringNumbers);
        root.appendChild(ring);

        var finance = makePanel('finance', 'dashboard.incomeExpenses', 'cf-paper');
        var cashMount = element('div', 'cf-cash-mount');
        moveNode('finance-summary', cashMount);
        finance.panel.appendChild(cashMount);
        var netBar = element('div', 'cf-net-cash-bar');
        var netLabel = element('span', '', T('dashboard.monthlyCashflow'));
        netLabel.setAttribute('data-cf-i18n', 'dashboard.monthlyCashflow');
        refs.netCash = element('output', 'cf-money');
        netBar.appendChild(netLabel);
        netBar.appendChild(refs.netCash);
        finance.panel.appendChild(netBar);
        var expenseBarMount = element('div', 'cf-expense-bar-mount');
        moveNode('expense-bar', expenseBarMount);
        finance.panel.appendChild(expenseBarMount);
        var incomeMount = element('div', 'cf-income-mount');
        moveNode('income-table', incomeMount);
        finance.panel.appendChild(incomeMount);
        var expenseMount = element('div', 'cf-expense-mount');
        moveNode('expense-table', expenseMount);
        finance.panel.appendChild(expenseMount);

        var stage = makePanel('stage', 'dashboard.stage', 'cf-paper');
        var art = element('div', 'cf-stage-art');
        art.appendChild(makeAssetSlot('stage-ribbon', 'dashboard.ribbon', '', 'cf-ribbon-slot'));
        art.appendChild(makeAssetSlot('stage-house', 'dashboard.house', 'CF', 'cf-house-slot'));
        art.appendChild(makeAssetSlot('stage-event', 'dashboard.event', '', 'cf-event-slot'));
        stage.panel.appendChild(art);
        var dealMeta = element('div', 'cf-deal-meta');
        refs.deal = element('span', 'cf-deal-name');
        refs.settlement = element('span', 'cf-settlement-offer');
        dealMeta.appendChild(refs.deal);
        dealMeta.appendChild(refs.settlement);
        stage.panel.appendChild(dealMeta);
        var turnMount = element('div', 'cf-turn-info-mount');
        moveNode('dream-choices', turnMount);
        moveNode('turn-info-box', turnMount);
        stage.panel.appendChild(turnMount);
        var pending = element('div', 'cf-pending-actions');
        ['sellToPlayer', 'auction'].forEach(function(capability) {
            var key = capability === 'sellToPlayer' ? 'dashboard.sellToPlayer' : 'dashboard.auction';
            var button = element('button', 'cf-action-button', T(key));
            button.type = 'button';
            button.disabled = true;
            button.setAttribute('data-cf-capability', 'disabled');
            button.setAttribute('data-cf-reason', 'enginePending');
            button.setAttribute('data-cf-i18n', key);
            button.title = T('dashboard.enginePending');
            button.setAttribute('aria-describedby', 'cf-engine-pending');
            pending.appendChild(button);
        });
        stage.panel.appendChild(pending);
        refs.pendingReason = element('p', 'cf-pending-reason', T('dashboard.enginePending'));
        refs.pendingReason.id = 'cf-engine-pending';
        stage.panel.appendChild(refs.pendingReason);
        var actions = element('div', 'cf-stage-actions');
        moveNode('card-btns', actions);
        moveNode('finish-turn-container', actions);
        stage.panel.appendChild(actions);
        var boardToggle = element('button', 'cf-board-toggle', T('dashboard.showBoard'));
        boardToggle.type = 'button';
        boardToggle.setAttribute('data-cf-action', 'toggle-board');
        boardToggle.setAttribute('data-cf-i18n', 'dashboard.showBoard');
        refs.boardToggle = boardToggle;
        stage.panel.appendChild(boardToggle);

        var assets = makePanel('assets', 'dashboard.assetsLiabilities', 'cf-paper');
        var assetsMount = element('div', 'cf-assets-mount');
        moveNode('assets-liabilities-statement', assetsMount);
        assets.panel.appendChild(assetsMount);

        var log = makePanel('log', 'dashboard.gameLog', 'cf-paper');
        var logMount = element('div', 'cf-log-mount');
        moveNode('game-log-panel', logMount);
        log.panel.appendChild(logMount);

        boardDrawer = element('section', 'cf-board-drawer');
        boardDrawer.setAttribute('data-cf-shell', '');
        boardDrawer.hidden = true;
        var boardHeading = element('header', 'cf-board-heading');
        var boardTitle = element('h2', '', T('dashboard.classicBoard'));
        boardTitle.setAttribute('data-cf-i18n', 'dashboard.classicBoard');
        boardHeading.appendChild(boardTitle);
        boardDrawer.appendChild(boardHeading);
        var highway = makeAssetSlot('ft-highway', 'dashboard.highway', 'FT', 'cf-highway-slot');
        boardDrawer.appendChild(highway);
        var boardBody = element('div', 'cf-board-body');
        moveNode('game-container', boardBody);
        boardDrawer.appendChild(boardBody);
        root.appendChild(boardDrawer);

        var backdrop = element('button', 'cf-drawer-backdrop');
        backdrop.type = 'button';
        backdrop.setAttribute('data-cf-action', 'close-drawer');
        backdrop.setAttribute('aria-label', T('dashboard.closeDrawer'));
        root.appendChild(backdrop);

        var nav = element('nav', 'cf-mobile-tabs');
        nav.setAttribute('aria-label', 'Dashboard');
        [
            ['stage', 'dashboard.tab.stage'],
            ['finance', 'dashboard.tab.finance'],
            ['assets', 'dashboard.tab.assets'],
            ['log', 'dashboard.tab.log']
        ].forEach(function(item) {
            var button = element('button', 'cf-tab-button', T(item[1]));
            button.type = 'button';
            button.setAttribute('data-cf-tab', item[0]);
            button.setAttribute('data-cf-i18n', item[1]);
            button.setAttribute('aria-controls', 'cf-panel-' + item[0]);
            button.addEventListener('click', function() {
                setMobileTab(item[0]);
            });
            nav.appendChild(button);
        });
        root.appendChild(nav);

        finance.panel.id = 'cf-panel-finance';
        assets.panel.id = 'cf-panel-assets';
        log.panel.id = 'cf-panel-log';
        stage.panel.id = 'cf-panel-stage';

        root.classList.toggle('cf-no-glow', readStorage(GLOW_KEY) === 'off');
    }

    function enhancePlayerRows(state) {
        var table = document.getElementById('player-list-table');
        if (!table) {
            return;
        }
        var rows = table.querySelectorAll('.table-row-player');
        Array.prototype.forEach.call(rows, function(row, index) {
            if (row.getAttribute('data-cf-enhanced') !== '1') {
                var label = element('span', 'cf-player-name');
                while (row.firstChild) {
                    label.appendChild(row.firstChild);
                }
                var slot = makeAssetSlot('avatar-' + (index + 1), 'dashboard.avatar', 'P');
                slot.classList.add('cf-player-avatar');
                slot.setAttribute('data-avatar-number', String(index + 1));
                var progress = element('span', 'cf-player-progress');
                var bar = element('span', 'cf-player-progress-bar');
                progress.appendChild(bar);
                row.appendChild(slot);
                row.appendChild(label);
                row.appendChild(progress);
                row.setAttribute('data-cf-enhanced', '1');
                avatarRows.push(row);
            }

            var summary = state.playerStrip[index];
            var avatar = row.querySelector('.cf-player-avatar');
            var bar = row.querySelector('.cf-player-progress-bar');
            if (!summary) {
                return;
            }
            row.classList.toggle('cf-current', index === state.currentPlayerIndex);
            row.classList.toggle('cf-finished', summary.finished);
            row.setAttribute('aria-current', index === state.currentPlayerIndex ? 'true' : 'false');
            if (bar) {
                var progress = Math.max(0, Math.min(100, summary.passiveRatio * 100));
                bar.style.width = progress.toFixed(1) + '%';
            }
            var initial = summary.name ? Array.from(summary.name.trim())[0] : 'P';
            var slotName = 'avatar-' + (index + 1);
            applyAsset(slotName, initial);
            if (avatar) {
                avatar.setAttribute('aria-label', T('dashboard.avatar', { number: index + 1 }));
            }
        });
    }

    function syncCapabilityMarkers() {
        var buttons = document.querySelectorAll('#card-btns button, #finish-turn-container button, #turn-info-box button, #repay-borrow-btns button');
        Array.prototype.forEach.call(buttons, function(button) {
            var hidden = button.hidden || button.style.display === 'none';
            var node = button.parentNode;
            while (!hidden && node && node.id !== 'turn-info-box' && node.id !== 'card-btns') {
                if (node.style && node.style.display === 'none') {
                    hidden = true;
                }
                node = node.parentNode;
            }
            var status = hidden ? 'hidden' : (button.disabled ? 'disabled' : 'enabled');
            if (button.getAttribute('data-cf-capability') !== status) {
                button.setAttribute('data-cf-capability', status);
            }
        });
    }

    function syncTexts() {
        if (!root) {
            return;
        }
        var nodes = root.querySelectorAll('[data-cf-i18n]');
        Array.prototype.forEach.call(nodes, function(node) {
            setText(node, T(node.getAttribute('data-cf-i18n')));
        });
        var titled = root.querySelectorAll('[data-cf-i18n-title]');
        Array.prototype.forEach.call(titled, function(node) {
            var text = T(node.getAttribute('data-cf-i18n-title'));
            node.title = text;
            node.setAttribute('aria-label', text);
        });
        setText(refs.pendingReason, T('dashboard.enginePending'));
        if (refs.boardToggle) {
            setText(refs.boardToggle, T(boardOpen ? 'dashboard.hideBoard' : 'dashboard.showBoard'));
        }
    }

    function refresh() {
        refreshTimer = null;
        if (!mounted) {
            return;
        }
        if (!Array.isArray(APP.players) || APP.players.length === 0) {
            var setupScreen = document.getElementById('setup-screen');
            if (setupScreen && window.getComputedStyle(setupScreen).display !== 'none') {
                unmount(false);
                return;
            }
        }

        var state = currentState();
        var player = state.player;
        setText(refs.round, T('dashboard.round', { turn: APP.turnCount || 0 }));
        setText(refs.job, T('dashboard.profession', {
            job: player && player.jobTitle && player.jobTitle[0] ? player.jobTitle[0] : '—'
        }));

        setMoney(refs.kpiCash.value, state.cash);
        setMoney(refs.kpiPayday.value, state.payday);
        setMoney(refs.kpiPassive.value, state.passiveIncome);
        setMoney(refs.kpiExpenses.value, state.totalExpenses);
        setText(refs.kpiRound.value, APP.turnCount || 0);
        setMoney(refs.netCash, state.payday);
        setMoney(refs.ringPassive, state.passiveIncome);
        setMoney(refs.ringExpenses, state.totalExpenses);
        setSignedTone(refs.kpiCash.value, state.cash);
        setSignedTone(refs.kpiPayday.value, state.payday);
        setSignedTone(refs.netCash, state.payday);

        var percent = Math.round(state.passiveRatio * 100);
        setText(refs.ringValue, percent + '%');
        refs.ringValue.classList.toggle('cf-positive', percent >= 100);
        refs.ring.style.setProperty('--cf-ring-progress', Math.max(0, Math.min(100, percent)) + '%');
        setText(refs.remaining, T('dashboard.remaining', { count: state.remainingPlayers }));

        if (state.deal) {
            var dealName = state.deal.name || state.deal.tag || state.deal.symbol || state.deal.type;
            setText(refs.deal, dealName ? T('dashboard.currentDeal') + ': ' + dealName : T('dashboard.currentDeal'));
        } else {
            setText(refs.deal, T(player ? 'dashboard.noDeal' : 'dashboard.noPlayer'));
        }
        if (state.settlement != null) {
            setText(refs.settlement, T('dashboard.settlement') + ': $' + (APP.display && APP.display.numWithCommas
                ? APP.display.numWithCommas(state.settlement)
                : state.settlement));
        } else {
            setText(refs.settlement, '');
        }

        enhancePlayerRows(state);
        applyAsset('stage-ribbon', '');
        applyAsset('stage-house', 'CF');
        applyAsset('stage-event', '');
        applyAsset('ft-highway', 'FT');
        syncCapabilityMarkers();
    }

    function scheduleRefresh() {
        if (!mounted || refreshTimer !== null) {
            return;
        }
        var raf = window.requestAnimationFrame;
        if (raf) {
            refreshTimer = raf(refresh);
        } else {
            refreshTimer = window.setTimeout(refresh, 16);
        }
    }

    function setMobileTab(tab) {
        mobileTab = tab || 'stage';
        if (root) {
            root.setAttribute('data-mobile-tab', mobileTab);
            root.classList.toggle('cf-mobile-drawer-open', mobileTab !== 'stage');
        }
        if (root) {
            var tabs = root.querySelectorAll('[data-cf-tab]');
            Array.prototype.forEach.call(tabs, function(button) {
                var active = button.getAttribute('data-cf-tab') === mobileTab;
                button.classList.toggle('cf-active', active);
                button.setAttribute('aria-selected', active ? 'true' : 'false');
            });
        }
        scheduleRefresh();
    }

    function toggleBoard() {
        boardOpen = !boardOpen;
        if (boardDrawer) {
            boardDrawer.hidden = !boardOpen;
        }
        syncTexts();
        scheduleRefresh();
    }

    function restorePlayerRows() {
        avatarRows.forEach(function(row) {
            var label = row.querySelector('.cf-player-name');
            if (label) {
                while (label.firstChild) {
                    row.insertBefore(label.firstChild, label);
                }
                row.removeChild(label);
            }
            var extra = row.querySelectorAll('.cf-player-avatar, .cf-player-progress');
            Array.prototype.forEach.call(extra, function(node) {
                if (node.parentNode === row) {
                    row.removeChild(node);
                }
            });
            row.classList.remove('cf-current', 'cf-finished');
            row.removeAttribute('aria-current');
            row.removeAttribute('data-cf-enhanced');
        });
        avatarRows = [];
    }

    function removeRestoreButton() {
        if (restoreButton && restoreButton.parentNode) {
            restoreButton.parentNode.removeChild(restoreButton);
        }
        restoreButton = null;
    }

    function showRestoreButton() {
        if (legacyOverride || restoreButton) {
            return;
        }
        restoreButton = element('button', 'cf-restore-dashboard', T('dashboard.dashboardUi'));
        restoreButton.type = 'button';
        restoreButton.addEventListener('click', function() {
            writeStorage(PREF_KEY, 'on');
            removeRestoreButton();
            mount();
        });
        document.body.appendChild(restoreButton);
    }

    function unmount(showRestore) {
        if (observer) {
            observer.disconnect();
            observer = null;
        }
        if (refreshTimer !== null) {
            if (window.cancelAnimationFrame) {
                window.cancelAnimationFrame(refreshTimer);
            } else {
                window.clearTimeout(refreshTimer);
            }
            refreshTimer = null;
        }
        restorePlayerRows();
        for (var i = records.length - 1; i >= 0; i--) {
            var record = records[i];
            if (record.marker && record.marker.parentNode) {
                record.marker.parentNode.insertBefore(record.node, record.marker);
                record.marker.parentNode.removeChild(record.marker);
            }
        }
        records = [];
        var movedLanguage = document.getElementById('language-toggle');
        var movedHelp = document.getElementById('help-btn');
        if (movedLanguage) {
            movedLanguage.classList.remove('cf-top-button');
        }
        if (movedHelp) {
            movedHelp.classList.remove('cf-top-button');
        }
        if (root) {
            var shells = root.querySelectorAll('[data-cf-shell], .cf-panel, .cf-kpi-bar, .cf-mobile-tabs, .cf-drawer-backdrop');
            Array.prototype.forEach.call(shells, function(node) {
                if (node.parentNode === root) {
                    root.removeChild(node);
                }
            });
            root.classList.remove('cf-shell', 'cf-no-glow', 'cf-mobile-drawer-open');
            root.removeAttribute('data-mobile-tab');
        }
        document.body.classList.remove('cf-dashboard-on');
        mounted = false;
        mounting = false;
        root = null;
        boardDrawer = null;
        refs = {};
        assetNodes = Object.create(null);
        boardOpen = false;
        if (showRestore) {
            showRestoreButton();
        }
    }

    function mount() {
        if (mounted || mounting || !dashboardPreferred()) {
            return;
        }
        if (!Array.isArray(APP.players) || APP.players.length === 0) {
            return;
        }
        mounting = true;
        removeRestoreButton();
        try {
            buildShell();
            mounted = true;
            mounting = false;
            document.body.classList.add('cf-dashboard-on');
            syncTexts();
            setMobileTab('stage');
            refresh();
            observer = new MutationObserver(scheduleRefresh);
            observer.observe(root, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['style', 'class', 'disabled', 'hidden']
            });
            if (waitObserver) {
                waitObserver.disconnect();
                waitObserver = null;
            }
        } catch (error) {
            console.error('[dashboard] mount failed; restoring classic UI', error);
            mounting = false;
            unmount(true);
        }
    }

    function ensureMounted() {
        if (!mounted && dashboardPreferred() && Array.isArray(APP.players) && APP.players.length > 0) {
            mount();
        }
    }

    function onDocumentClick() {
        window.setTimeout(ensureMounted, 0);
        scheduleRefresh();
    }

    function onClick(event) {
        var actionNode = event.target.closest('[data-cf-action]');
        if (!actionNode || !root || !root.contains(actionNode)) {
            return;
        }
        var action = actionNode.getAttribute('data-cf-action');
        if (action === 'toggle-board') {
            toggleBoard();
        } else if (action === 'toggle-glow') {
            var disabled = root.classList.toggle('cf-no-glow');
            writeStorage(GLOW_KEY, disabled ? 'off' : 'on');
            actionNode.setAttribute('aria-pressed', disabled ? 'false' : 'true');
        } else if (action === 'classic-ui') {
            writeStorage(PREF_KEY, 'off');
            unmount(true);
        } else if (action === 'close-drawer') {
            setMobileTab('stage');
        }
    }

    function init() {
        if (legacyOverride) {
            return;
        }
        document.addEventListener('click', onDocumentClick);
        document.addEventListener('click', onClick);
        window.addEventListener('resize', function() {
            if (mounted && window.innerWidth >= VM.BREAKPOINTS.mobile && mobileTab !== 'stage') {
                setMobileTab('stage');
            }
            scheduleRefresh();
        });
        window.addEventListener('cashflow:languagechange', function() {
            syncTexts();
            refresh();
        });
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape' && mounted && mobileTab !== 'stage') {
                setMobileTab('stage');
            }
        });

        var playerTable = document.getElementById('player-list-table');
        waitObserver = new MutationObserver(function() {
            window.setTimeout(ensureMounted, 0);
        });
        if (playerTable) {
            waitObserver.observe(playerTable, { childList: true });
        }
        var container = document.getElementById('game-container');
        if (container) {
            waitObserver.observe(container, { attributes: true, attributeFilter: ['style', 'class'] });
        }
        ensureMounted();
        if (!dashboardPreferred() && !dashboardOverride) {
            showRestoreButton();
        }
    }

    APP.dashboard = {
        mount: mount,
        unmount: function() { unmount(true); },
        refresh: scheduleRefresh,
        getState: currentState,
        isMounted: function() { return mounted; }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
