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

    function setDollarMoney(node, value) {
        if (!node) {
            return;
        }
        var num = Number(value) || 0;
        var abs = Math.abs(Math.round(num));
        var formatted;
        if (APP.display && typeof APP.display.numWithCommas === 'function') {
            formatted = APP.display.numWithCommas(abs);
        } else {
            formatted = String(abs);
        }
        setText(node, (num < 0 ? '-$' : '$') + formatted);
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

    // 职业名 -> 头像文件名（与 assets/avatars/{name}-avatar.webp 对应）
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
        var netLabel = element('span', 'cf-net-label', T('dashboard.monthlyCashflow'));
        netLabel.setAttribute('data-cf-i18n', 'dashboard.monthlyCashflow');
        var netSmall = element('small', '', T('dashboard.netSmall'));
        netSmall.setAttribute('data-cf-i18n', 'dashboard.netSmall');
        netLabel.appendChild(netSmall);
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
        // 收入/支出卡片底部合计行（对齐预览：总收入 / 总支出）
        refs.incomeTotal = element('div', 'cf-fin-total cf-fin-total-inc');
        var itLabel = element('span', 'cf-fin-total-label', T('dashboard.incomeTotal'));
        itLabel.setAttribute('data-cf-i18n', 'dashboard.incomeTotal');
        refs.incomeTotalVal = element('strong', 'cf-fin-total-val');
        refs.incomeTotal.appendChild(itLabel);
        refs.incomeTotal.appendChild(refs.incomeTotalVal);
        incomeMount.appendChild(refs.incomeTotal);
        var expenseMount = element('div', 'cf-expense-mount');
        moveNode('expense-table', expenseMount);
        finance.panel.appendChild(expenseMount);
        refs.expenseTotal = element('div', 'cf-fin-total cf-fin-total-exp');
        var etLabel = element('span', 'cf-fin-total-label', T('dashboard.expenseTotal'));
        etLabel.setAttribute('data-cf-i18n', 'dashboard.expenseTotal');
        refs.expenseTotalVal = element('strong', 'cf-fin-total-val');
        refs.expenseTotal.appendChild(etLabel);
        refs.expenseTotal.appendChild(refs.expenseTotalVal);
        expenseMount.appendChild(refs.expenseTotal);
        // #finance-box 是 #game-area 直属节点，endDreamPhase 会 .show() 它；
        // 搬入现金容器避免成为隐式第 5 网格行把舞台/账本挤塌，unmount 时随 records 逆序原位还原。
        moveNode('finance-box', cashMount);

        var stage = makePanel('stage', 'dashboard.stage', 'cf-paper');
        stage.panel.setAttribute('data-cf-mode', 'board');
        stage.panel.setAttribute('data-cf-has-card', '0');
        refs.stagePanel = stage.panel;
        // 舞台左上角标题（对齐预览 stage-caption）
        refs.stageCaption = element('div', 'cf-stage-caption', T('dashboard.boardCaption'));
        refs.stageCaption.setAttribute('data-cf-i18n', 'dashboard.boardCaption');
        stage.panel.appendChild(refs.stageCaption);
        var heroWrap = element('div', 'cf-stage-hero-wrap');
        heroWrap.setAttribute('data-cf-shell', '');
        var hero = element('div', 'cf-stage-hero');
        heroWrap.appendChild(hero);
        stage.panel.appendChild(heroWrap);
        if (window.CASHFLOW_ELLIPSE && window.CASHFLOW_ELLIPSE.createRing) {
            window.CASHFLOW_ELLIPSE.createRing(hero);
        }

        var roadStageSlot = element('div', 'cf-stage-road-slot');
        roadStageSlot.setAttribute('data-cf-shell', '');
        stage.panel.appendChild(roadStageSlot);
        refs.roadStageSlot = roadStageSlot;

        var eventCard = element('div', 'cf-event-card');
        eventCard.setAttribute('data-cf-shell', '');
        var ribbon = element('div', 'cf-ribbon');
        refs.ribbonLabel = element('span', 'cf-ribbon-label', T('dashboard.stage'));
        ribbon.appendChild(refs.ribbonLabel);
        eventCard.appendChild(ribbon);
        eventCard.appendChild(makeAssetSlot('stage-event', 'dashboard.event', '', 'cf-event-illustration'));
        stage.panel.appendChild(eventCard);

        var turnMount = element('div', 'cf-turn-info-mount');
        moveNode('dream-choices', turnMount);
        moveNode('turn-info-box', turnMount);
        stage.panel.appendChild(turnMount);
        refs.turnMount = turnMount;

        var dealMeta = element('div', 'cf-deal-meta');
        refs.deal = element('span', 'cf-deal-name');
        refs.settlement = element('span', 'cf-settlement-offer');
        dealMeta.appendChild(refs.deal);
        dealMeta.appendChild(refs.settlement);
        dealMeta.hidden = true;
        stage.panel.appendChild(dealMeta);
        refs.dealMeta = dealMeta;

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

        var tradeEntryBtn = element('button', 'cf-board-trade-btn', T('dashboard.tradeBtn'));
        tradeEntryBtn.type = 'button';
        tradeEntryBtn.setAttribute('data-cf-shell', '1');
        tradeEntryBtn.setAttribute('data-cf-i18n', 'dashboard.tradeBtn');
        tradeEntryBtn.addEventListener('click', function() {
            var nativeTrade = document.getElementById('trade-btn');
            if (nativeTrade) {
                nativeTrade.click();
            }
        });
        stage.panel.appendChild(tradeEntryBtn);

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
        var roadDrawerSlot = element('div', 'cf-road-drawer-slot');
        roadDrawerSlot.setAttribute('data-cf-shell', '');
        boardDrawer.appendChild(roadDrawerSlot);
        refs.roadDrawerSlot = roadDrawerSlot;
        var roadMount = element('div', 'cf-road-mount');
        if (window.CASHFLOW_ELLIPSE && window.CASHFLOW_ELLIPSE.createHighway) {
            window.CASHFLOW_ELLIPSE.createHighway(roadMount);
        }
        roadDrawerSlot.appendChild(roadMount);
        refs.roadMount = roadMount;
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
                var chip = element('span', 'cf-player-chip', T('dashboard.acting'));
                chip.setAttribute('data-cf-i18n', 'dashboard.acting');
                var job = element('span', 'cf-player-job', '—');
                var progress = element('span', 'cf-player-progress');
                var bar = element('span', 'cf-player-progress-bar');
                progress.appendChild(bar);
                var nums = element('span', 'cf-player-nums', '—');
                row.appendChild(slot);
                row.appendChild(label);
                row.appendChild(chip);
                row.appendChild(job);
                row.appendChild(progress);
                row.appendChild(nums);
                row.setAttribute('data-cf-enhanced', '1');
                avatarRows.push(row);
            }

            var summary = state.playerStrip[index];
            var avatar = row.querySelector('.cf-player-avatar');
            var bar = row.querySelector('.cf-player-progress-bar');
            if (!summary) {
                return;
            }
            var isCurrent = index === state.currentPlayerIndex;
            row.classList.toggle('cf-current', isCurrent);
            row.classList.toggle('cf-finished', summary.finished);
            row.setAttribute('aria-current', isCurrent ? 'true' : 'false');
            var chip = row.querySelector('.cf-player-chip');
            if (chip) {
                chip.style.display = isCurrent ? 'inline-block' : 'none';
            }
            if (bar) {
                var progress = Math.max(0, Math.min(100, summary.passiveRatio * 100));
                bar.style.width = progress.toFixed(1) + '%';
            }
            var job = row.querySelector('.cf-player-job');
            if (job) {
                var playerObj = (typeof APP !== 'undefined' && APP.players && APP.players[index]) ? APP.players[index] : null;
                var jobTitle = playerObj && playerObj.jobTitle && playerObj.jobTitle[0] ? playerObj.jobTitle[0] : null;
                var jobLabel = jobTitle;
                if (jobTitle && APP.i18n && typeof APP.i18n.t === 'function') {
                    jobLabel = APP.i18n.t(jobTitle) || jobTitle;
                }
                setText(job, jobLabel || '—');
            }
            var nums = row.querySelector('.cf-player-nums');
            if (nums) {
                var playerObj = (typeof APP !== 'undefined' && APP.players && APP.players[index]) ? APP.players[index] : null;
                var passive = playerObj && playerObj.passiveIncome != null ? Number(playerObj.passiveIncome) : 0;
                var expenses = playerObj && playerObj.totalExpenses != null ? Number(playerObj.totalExpenses) : 0;
                setText(nums, T('dashboard.cardNums', {
                    p: APP.display && APP.display.numWithCommas ? APP.display.numWithCommas(Math.round(passive)) : Math.round(passive),
                    e: APP.display && APP.display.numWithCommas ? APP.display.numWithCommas(Math.round(expenses)) : Math.round(expenses)
                }));
            }
            var initial = summary.name ? Array.from(summary.name.trim())[0] : 'P';
            var slotName = 'avatar-' + (index + 1);
            // 按职业名匹配头像，而非按玩家序号
            var playerObj = (typeof APP !== 'undefined' && APP.players && APP.players[index]) ? APP.players[index] : null;
            var src = careerAvatarSrc(playerObj);
            window.CASHFLOW_ASSETS = window.CASHFLOW_ASSETS || {};
            window.CASHFLOW_ASSETS[slotName] = src;
            applyAsset(slotName, initial);
            if (avatar) {
                avatar.setAttribute('aria-label', T('dashboard.avatar', { number: index + 1 }));
            }
        });
    }

    // 卡牌 DOM id -> 事件卡插画文件名 + 丝带标题词条键
    var CARD_ILLUSTRATIONS = [
        ['deal-card-real-estate', 'real-estate', 'eventCard.realEstate'],
        ['deal-card-limited', 'business', 'eventCard.business'],
        ['deal-card-automated', 'business', 'eventCard.business'],
        ['deal-company-card', 'business', 'eventCard.business'],
        ['deal-personal-loan-card', 'business', 'eventCard.business'],
        ['deal-coin-card', 'real-estate', 'eventCard.realEstate'],
        ['deal-card-stock', 'stock', 'eventCard.stock'],
        ['deal-cd-card', 'stock', 'eventCard.stock'],
        ['offer-card', 'market', 'eventCard.market'],
        ['settlement-card', 'market', 'eventCard.market'],
        ['charity-card', 'charity', 'eventCard.charity'],
        ['doodad-card', 'doodad', 'eventCard.doodad'],
        ['downsize-card', 'doodad', 'eventCard.doodad'],
        ['kid-card', 'kid', 'eventCard.kid'],
        ['opp-card', 'business', 'eventCard.opportunity'],
        ['ft-opp-card', 'business', 'eventCard.business'],
        ['ft-doodad-card', 'doodad', 'eventCard.doodad'],
        ['ft-cashflow-day', 'market', 'eventCard.cashflowDay'],
        ['fast-track-intro-card', 'business', 'eventCard.fastTrack'],
        ['fast-track-option-card', 'business', 'eventCard.fastTrack'],
        ['ft-finish-turn-card', 'business', 'eventCard.fastTrack'],
        ['win-game-card', 'dream', 'eventCard.win']
    ];

    // 没有专属插画的表单/结算卡（借款、还款、确认支付、破产、快车道回合说明等），同样触发事件卡态避免挤压棋盘
    var STAGE_FORM_IDS = [
        'repay-card', 'borrow-card', 'repay-loan-card', 'cannot-afford-card',
        'cannot-afford-loan-card', 'pay-confirm-card', 'bankrupt-card', 'lose-card',
        'bankrupt-game-over-card', 'ft-turn-instructions'
    ];

    // getClientRects 为空代表自身或祖先 display:none（jQuery .hide() 只改内联样式时最可靠）
    function isRendered(node) {
        return !!(node && !node.hidden && node.getClientRects().length > 0);
    }

    function findRenderedCard() {
        for (var i = 0; i < CARD_ILLUSTRATIONS.length; i++) {
            var entry = CARD_ILLUSTRATIONS[i];
            if (entry[0] === 'dream-choices') {
                continue;
            }
            if (isRendered(document.getElementById(entry[0]))) {
                return entry;
            }
        }
        return null;
    }

    function findRenderedForm() {
        for (var i = 0; i < STAGE_FORM_IDS.length; i++) {
            if (isRendered(document.getElementById(STAGE_FORM_IDS[i]))) {
                return true;
            }
        }
        return false;
    }

    var NON_ACTION_ROLL_IDS = { 'roll-btn': true, 'roll2-btn': true, 'ft-roll-btn': true, 'ft-roll2-btn': true, 'trade-btn': true };

    // 只按引擎自身的 display/hidden 判断可见，不读祖先 opacity：
    // board 态下壳层用 opacity:0 + height:0 收纳容器，读 opacity 会反向误判导致永远无法切回交互态
    function isEngineShown(node) {
        return !!(node && !node.hidden && node.getClientRects().length > 0 &&
            window.getComputedStyle(node).display !== 'none');
    }

    // 回合结束阶段（finishTurn 隐藏所有卡片，只显示结束回合与借还款按钮）或无卡但有操作按钮时，
    // 必须切出 board 态，否则 board 态收纳规则会把按钮一起隐藏导致卡死
    function hasPendingStageActions() {
        var ids = ['finish-turn-container', 'card-btns', 'repay-borrow-btns'];
        for (var i = 0; i < ids.length; i++) {
            var box = document.getElementById(ids[i]);
            if (!isEngineShown(box)) continue;
            var btns = box.querySelectorAll('button');
            for (var j = 0; j < btns.length; j++) {
                if (NON_ACTION_ROLL_IDS[btns[j].id]) continue;
                if (isEngineShown(btns[j])) return true;
            }
        }
        var infoBox = document.getElementById('turn-info-box');
        if (isEngineShown(infoBox)) {
            var ib = infoBox.querySelectorAll('button, input[type="button"], input[type="submit"]');
            for (var k = 0; k < ib.length; k++) {
                if (NON_ACTION_ROLL_IDS[ib[k].id]) continue;
                if (isEngineShown(ib[k])) return true;
            }
        }
        return false;
    }

    // 主舞台四态：dream（选梦想）/ board（棋盘态 A）/ card（事件卡态 B）/ fasttrack（公路态 C）
    function updateStageMode(state) {
        var stagePanel = refs.stagePanel;
        if (!stagePanel) {
            return { mode: 'board', hasCard: false };
        }
        var inDream = isRendered(document.getElementById('dream-choices'));
        var cardEntry = findRenderedCard();
        var formActive = !cardEntry && findRenderedForm();
        var onFastTrack = !!(state.player && state.player.fastTrack === true);
        var actionPending = hasPendingStageActions();

        var mode = 'board';
        if (inDream) {
            mode = 'dream';
        } else if (onFastTrack) {
            mode = 'fasttrack';
        } else if (cardEntry || formActive || actionPending) {
            mode = 'card';
        }

        var finishOnly = mode === 'card' && !cardEntry && !formActive;
        if (stagePanel.getAttribute('data-cf-finish') !== (finishOnly ? '1' : '0')) {
            stagePanel.setAttribute('data-cf-finish', finishOnly ? '1' : '0');
        }

        var hasCard = mode === 'dream' || !!(cardEntry || formActive);
        if (stagePanel.getAttribute('data-cf-mode') !== mode) {
            stagePanel.setAttribute('data-cf-mode', mode);
        }
        var hasCardFlag = hasCard ? '1' : '0';
        if (stagePanel.getAttribute('data-cf-has-card') !== hasCardFlag) {
            stagePanel.setAttribute('data-cf-has-card', hasCardFlag);
        }
        if (refs.turnMount) {
            refs.turnMount.classList.toggle('cf-hide-dream', !inDream);
        }
        if (refs.dealMeta) {
            var showDeal = !!state.deal && mode !== 'board';
            if (refs.dealMeta.hidden !== !showDeal) {
                refs.dealMeta.hidden = !showDeal;
            }
        }

        // 公路态 C 把同一条公路节点搬进主舞台，其余时候放回抽屉原位，不重建 DOM
        var roadMount = refs.roadMount;
        var targetSlot = mode === 'fasttrack' ? refs.roadStageSlot : refs.roadDrawerSlot;
        if (roadMount && targetSlot && roadMount.parentNode !== targetSlot) {
            targetSlot.appendChild(roadMount);
        }
        return { mode: mode, hasCard: hasCard, cardEntry: cardEntry };
    }

    function updateEventCard(state, mode, cardEntry) {
        var match = mode === 'dream'
            ? ['dream-choices', 'dream', 'eventCard.dream']
            : cardEntry;
        window.CASHFLOW_ASSETS = window.CASHFLOW_ASSETS || {};
        if (match) {
            window.CASHFLOW_ASSETS['stage-event'] = 'assets/cards/' + match[1] + '.webp';
            setText(refs.ribbonLabel, T(match[2]));
        } else {
            window.CASHFLOW_ASSETS['stage-event'] = null;
            setText(refs.ribbonLabel, T(mode === 'fasttrack' ? 'eventCard.fastTrack' : 'dashboard.stage'));
        }
        applyAsset('stage-event', '');
        var slot = assetNodes['stage-event'] && assetNodes['stage-event'].slot;
        if (slot) {
            slot.classList.toggle('cf-illustration-empty', !match);
        }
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
        setDollarMoney(refs.netCash, state.payday);
        if (refs.incomeTotalVal) {
            setDollarMoney(refs.incomeTotalVal, state.totalIncome);
        }
        if (refs.expenseTotalVal) {
            setDollarMoney(refs.expenseTotalVal, state.totalExpenses);
        }
        syncBalanceSheetExtras(state);
        syncFinanceCards();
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
        var stageInfo = updateStageMode(state);
        updateEventCard(state, stageInfo.mode, stageInfo.cardEntry);
        if (window.CASHFLOW_ELLIPSE && window.CASHFLOW_ELLIPSE.syncRing) {
            window.CASHFLOW_ELLIPSE.syncRing(state);
        }
        if (window.CASHFLOW_ELLIPSE && window.CASHFLOW_ELLIPSE.syncHighway) {
            window.CASHFLOW_ELLIPSE.syncHighway(state);
        }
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

    function makeBsExtraRow(label, valueText, cls) {
        var tr = element('tr', 'cf-bs-extra ' + cls);
        tr.appendChild(element('td', '', label));
        tr.appendChild(element('td', '', valueText));
        return tr;
    }

    function formatDollar(value) {
        var num = Math.round(Number(value) || 0);
        var abs = APP.display && APP.display.numWithCommas ? APP.display.numWithCommas(Math.abs(num)) : String(Math.abs(num));
        return (num < 0 ? '-$' : '$') + abs;
    }

    // 对齐预览资产负债表：补“手头现金”首行，空持仓分类补 $0 占位行；卸载时全部移除
    function syncBalanceSheetExtras(state) {
        var table = document.getElementById('asset-table');
        if (!table) {
            return;
        }
        var header = document.getElementById('asset-table-header');
        var cashBody = header && header.parentNode ? header.parentNode.nextElementSibling : null;
        if (cashBody && cashBody.tagName === 'TBODY') {
            var cashRow = table.querySelector('tr.cf-bs-cash-row');
            var label = T('dashboard.bsCash');
            var val = formatDollar(state.cash);
            if (!cashRow) {
                cashRow = makeBsExtraRow(label, val, 'cf-bs-cash-row');
                cashBody.appendChild(cashRow);
            } else {
                if (cashRow.parentNode !== cashBody) {
                    cashBody.appendChild(cashRow);
                }
                var tds = cashRow.querySelectorAll('td');
                setText(tds[0], label);
                setText(tds[1], val);
            }
        }
        [['asset-stock-body', 'dashboard.bsStock'], ['asset-real-estate-body', 'dashboard.bsRE']].forEach(function(pair) {
            var body = document.getElementById(pair[0]);
            if (!body) {
                return;
            }
            var placeholder = body.querySelector('tr.cf-bs-placeholder-row');
            var realCount = 0;
            for (var i = 0; i < body.rows.length; i++) {
                if (!body.rows[i].classList.contains('cf-bs-extra')) {
                    realCount++;
                }
            }
            var headRow = body.previousElementSibling ? body.previousElementSibling.querySelector('tr') : null;
            if (headRow) {
                headRow.classList.toggle('cf-bs-empty-head', realCount === 0);
            }
            if (realCount === 0) {
                var text = T(pair[1]);
                if (!placeholder) {
                    placeholder = makeBsExtraRow(text, '$0', 'cf-bs-placeholder-row');
                    body.appendChild(placeholder);
                } else {
                    var cells = placeholder.querySelectorAll('td');
                    setText(cells[0], text);
                    setText(cells[1], '$0');
                }
            } else if (placeholder && placeholder.parentNode) {
                placeholder.parentNode.removeChild(placeholder);
            }
        });
    }

    function toggleFinClass(node, cls, on) {
        if (!node) {
            return;
        }
        var want = !!on;
        if (node.classList.contains(cls) !== want) {
            node.classList.toggle(cls, want);
        }
    }

    // 收支卡片：收入/支出高度由 CSS 均分；项目超过 4 项自动切两列，空分类小标题隐藏
    // 可见性只读引擎写入的内联 style.display / hidden，不读被 CSS 影响的计算 display
    function syncFinanceCards() {
        var configs = [
            {
                tableId: 'income-table',
                headId: 'income-row-head',
                rowClass: 'income-row',
                groups: {
                    'income-interest-title': 'income-interest-body',
                    'income-real-estate-title': 'income-real-estate-body'
                }
            },
            {
                tableId: 'expense-table',
                headId: 'expenses-row-head',
                rowClass: 'expenses-row',
                groups: {}
            }
        ];
        for (var c = 0; c < configs.length; c++) {
            var cfg = configs[c];
            var table = document.getElementById(cfg.tableId);
            if (!table) {
                continue;
            }
            var itemCount = 0;
            var rows = Array.prototype.slice.call(table.getElementsByTagName('tr'));
            for (var i = 0; i < rows.length; i++) {
                var tr = rows[i];
                if (tr.id === cfg.headId) {
                    toggleFinClass(tr, 'cf-fin-row', false);
                    toggleFinClass(tr, 'cf-fin-group', false);
                    toggleFinClass(tr, 'cf-fin-hide', false);
                    continue;
                }
                var groupBodyId = cfg.groups[tr.id];
                if (groupBodyId) {
                    var body = document.getElementById(groupBodyId);
                    var hasItems = false;
                    if (body) {
                        for (var b = 0; b < body.rows.length; b++) {
                            var br = body.rows[b];
                            if (br.style.display !== 'none' && !br.hidden) {
                                hasItems = true;
                                break;
                            }
                        }
                    }
                    toggleFinClass(tr, 'cf-fin-row', false);
                    toggleFinClass(tr, 'cf-fin-group', hasItems);
                    toggleFinClass(tr, 'cf-fin-hide', !hasItems);
                    continue;
                }
                var isRealItem = tr.classList.contains(cfg.rowClass) && tr.cells && tr.cells.length >= 2;
                var shown = isRealItem && tr.style.display !== 'none' && !tr.hidden;
                toggleFinClass(tr, 'cf-fin-group', false);
                toggleFinClass(tr, 'cf-fin-row', shown);
                toggleFinClass(tr, 'cf-fin-hide', !shown);
                if (shown) {
                    itemCount++;
                }
            }
            toggleFinClass(table, 'cf-two-col', itemCount > 4);
        }
    }

    function restoreFinanceCards() {
        var ids = ['income-table', 'expense-table'];
        for (var k = 0; k < ids.length; k++) {
            var table = document.getElementById(ids[k]);
            if (!table) {
                continue;
            }
            table.classList.remove('cf-two-col');
            if (!table.getAttribute('class')) {
                table.removeAttribute('class');
            }
            var rows = table.getElementsByTagName('tr');
            for (var i = 0; i < rows.length; i++) {
                rows[i].classList.remove('cf-fin-row', 'cf-fin-hide', 'cf-fin-group');
                if (!rows[i].getAttribute('class')) {
                    rows[i].removeAttribute('class');
                }
            }
        }
    }

    function restoreBalanceSheetExtras() {
        var extras = document.querySelectorAll('#asset-table tr.cf-bs-extra');
        Array.prototype.forEach.call(extras, function(node) {
            if (node.parentNode) {
                node.parentNode.removeChild(node);
            }
        });
        var heads = document.querySelectorAll('#asset-table tr.cf-bs-empty-head');
        Array.prototype.forEach.call(heads, function(node) {
            node.classList.remove('cf-bs-empty-head');
            if (!node.getAttribute('class')) {
                node.removeAttribute('class');
            }
        });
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
            var extra = row.querySelectorAll('.cf-player-avatar, .cf-player-progress, .cf-player-sub, .cf-player-job, .cf-player-nums, .cf-player-chip');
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
        restoreBalanceSheetExtras();
        restoreFinanceCards();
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
            root.removeAttribute('class');
            // 清理 refresh() 期间写入的能力标记属性，保证经典 DOM 0 差异还原
            var capabilityNodes = root.querySelectorAll('[data-cf-capability]');
            Array.prototype.forEach.call(capabilityNodes, function(node) {
                node.removeAttribute('data-cf-capability');
            });
        }
        if (window.CASHFLOW_ELLIPSE && window.CASHFLOW_ELLIPSE.reset) {
            window.CASHFLOW_ELLIPSE.reset();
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
