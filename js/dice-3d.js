/**
 * 纯 CSS 3D 骰子组件（仪表盘模式专用，零外部依赖）。
 * 1. preserve-3d 六面圆角立方体，CSS 圆点（Pips），象牙白底 + 深棕/红点（1、4 红点）。
 * 2. 白框弹窗内翻滚：弹出白色圆角卡片，骰子在白框内原地弹跳翻滚减速 -> 最终朝上的顶面精确等于点数 -> 底部紫色胶囊显示总点数 -> 淡出并把结果交给棋子按相同步数移动。
 * 3. 保持 APP.animateDice(total, count, callback) 签名与回调时序不变；
 *    仅当 body.cf-dashboard-on 开启时使用 3D 骰子，否则完整回退原 animateDice（经典界面零影响）。
 */
(function() {
    'use strict';

    var APP = window.APP;
    if (!APP || typeof APP.animateDice !== 'function' || window.CF_DICE_3D) {
        return;
    }

    var origAnimateDice = APP.animateDice;

    // 面法线约定（未旋转时）：1=+Z(前)、6=-Z(后)、3=+X(右)、4=-X(左)、5=-Y(顶)、2=+Y(底)。
    // 下表经过矩阵验证：应用 rotateX(rx) rotateY(ry) rotateZ(rz) 后，点数 v 的面法线恰为 (0,-1,0) 竖直朝上。
    var TOP_ANGLE = {
        1: [90, 0, 0],
        2: [0, 0, 180],
        3: [0, 0, 270],
        4: [0, 0, 90],
        5: [0, 0, 0],
        6: [90, 180, 0]
    };

    function T(key) {
        try {
            var loc = APP.i18n && APP.i18n.getLocale ? APP.i18n.getLocale() : 'zh';
            if (window.CASHFLOW_CORE && CASHFLOW_CORE.i18n) {
                return CASHFLOW_CORE.i18n.t(key, null, loc);
            }
        } catch (e) { /* 忽略并回退 */ }
        return key === 'dashboard.diceTitle' ? 'Roll Dice' : key;
    }

    var FACE_ROTATE = {
        1: 'rotateY(0deg)',     // front  -> 1
        6: 'rotateY(180deg)',   // back   -> 6
        3: 'rotateY(90deg)',    // right  -> 3
        4: 'rotateY(-90deg)',   // left   -> 4
        5: 'rotateX(90deg)',    // top    -> 5
        2: 'rotateX(-90deg)'    // bottom -> 2
    };

    var PIP_LAYOUT = {
        1: [[50, 50]],
        2: [[28, 28], [72, 72]],
        3: [[27, 27], [50, 50], [73, 73]],
        4: [[28, 28], [72, 28], [28, 72], [72, 72]],
        5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
        6: [[29, 24], [29, 50], [29, 76], [71, 24], [71, 50], [71, 76]]
    };

    var lastValues = [6];
    var active = null;
    var pendingFadeCleanup = null;

    function isDashboardOn() {
        return document.body.classList.contains('cf-dashboard-on');
    }

    function normValue(v) {
        v = Number(v);
        if (!isFinite(v)) {
            return 1;
        }
        v = Math.round(v);
        return Math.max(1, Math.min(6, v));
    }

    function cubeTransform(v) {
        var a = TOP_ANGLE[normValue(v)];
        return 'rotateX(' + a[0] + 'deg) rotateY(' + a[1] + 'deg) rotateZ(' + a[2] + 'deg)';
    }

    function createCube(initialValue) {
        var cube = document.createElement('div');
        cube.className = 'cf3d-cube';
        Object.keys(FACE_ROTATE).forEach(function(key) {
            var val = Number(key);
            var face = document.createElement('div');
            face.className = 'cf3d-face cf3d-face-' + val;
            face.style.transform = FACE_ROTATE[val] + ' translateZ(calc(var(--cf3d-size, 36px) / 2 - 0.5px))';
            var pts = PIP_LAYOUT[val];
            for (var i = 0; i < pts.length; i++) {
                var pip = document.createElement('span');
                pip.className = 'cf3d-pip' + (val === 1 || val === 4 ? ' cf3d-pip-red' : '');
                pip.style.left = pts[i][0] + '%';
                pip.style.top = pts[i][1] + '%';
                face.appendChild(pip);
            }
            cube.appendChild(face);
        });

        var current = normValue(initialValue);
        var ctrl = {
            el: cube,
            getValue: function() {
                return current;
            },
            setValue: function(v) {
                v = normValue(v);
                if (current === v) {
                    return;
                }
                current = v;
                cube.style.transform = cubeTransform(v);
            }
        };
        cube.style.transform = cubeTransform(current);
        return ctrl;
    }

    function createTiltCube(v) {
        var tilt = document.createElement('div');
        tilt.className = 'cf3d-tilt';
        var ctrl = createCube(v);
        tilt.appendChild(ctrl.el);
        return { tilt: tilt, ctrl: ctrl };
    }

    // 拆骰算法：每颗 1~6，且所有骰子朝上的点数之和严格等于 total（走的步数）
    function decomposeTotal(total, count) {
        total = Math.max(1, Math.round(Number(total) || 1));
        count = Math.max(1, Math.min(6, parseInt(count, 10) || 1));
        // 手动输入超出当前骰数物理范围时（如 1 颗骰却指定走 7 步），自动调整骰子颗数以容纳点数和
        while (count < 6 && total > count * 6) {
            count++;
        }
        while (count > 1 && total < count) {
            count--;
        }
        var values = [];
        if (count === 1) {
            values.push(Math.max(1, Math.min(6, total)));
            return values;
        }
        var remaining = total;
        for (var k = 0; k < count - 1; k++) {
            var rest = count - 1 - k;
            var minVal = Math.max(1, remaining - rest * 6);
            var maxVal = Math.min(6, remaining - rest);
            var v = minVal <= maxVal
                ? Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal
                : Math.max(1, Math.min(6, remaining - rest * 3));
            values.push(v);
            remaining -= v;
        }
        values.push(Math.max(1, Math.min(6, remaining)));
        return values;
    }

    function ensureOverlayLayer() {
        var overlay = document.getElementById('dice-overlay');
        if (!overlay) {
            return null;
        }
        var layer = overlay.querySelector('.cf3d-layer');
        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'cf3d-layer';
            overlay.appendChild(layer);
        }
        return { overlay: overlay, layer: layer };
    }

    function clearOverlayDom(dom) {
        if (!dom) {
            return;
        }
        dom.layer.innerHTML = '';
        dom.layer.classList.remove('cf3d-layer-fade', 'cf3d-modal-layer');
        dom.overlay.classList.remove('show', 'rolling', 'settled', 'cf3d-on', 'cf3d-settled');
    }

    function cancelActive(fireCallback) {
        if (!active || active.done) {
            return;
        }
        active.done = true;
        clearTimeout(active.badgeTimer);
        clearTimeout(active.finishTimer);
        clearTimeout(active.fadeTimer);
        for (var i = 0; i < active.anims.length; i++) {
            try {
                active.anims[i].cancel();
            } catch (err) { /* 忽略已结束动画 */ }
        }
        clearOverlayDom(ensureOverlayLayer());
        var cb = active.callback;
        active = null;
        if (fireCallback && typeof cb === 'function') {
            cb();
        }
    }

    function roll(total, count, callback) {
        count = Math.max(1, parseInt(count, 10) || 1);
        total = Math.max(1, Math.round(Number(total) || 1));
        var dom = ensureOverlayLayer();
        if (!dom || !document.getElementById('dice-box')) {
            origAnimateDice.call(APP, total, count, callback);
            return;
        }

        cancelActive(true);
        if (pendingFadeCleanup) {
            pendingFadeCleanup();
            pendingFadeCleanup = null;
        }

        var values = decomposeTotal(total, count);
        count = values.length;
        var size = count === 1 ? 68 : count === 2 ? 62 : count <= 4 ? 52 : 44;
        var gap = count <= 2 ? 34 : 22;
        var cardW = Math.max(330, count * size + (count - 1) * gap + 104);
        var anims = [];
        var maxEnd = 0;

        // 清空旧骰字节点，避免任何旧 .die 样式混入（动画骰子全部建在独立 .cf3d-layer 内，不动原 #dice-box）
        var box = document.getElementById('dice-box');
        var totalEl = document.getElementById('dice-total');
        if (box) {
            box.innerHTML = '';
        }
        if (totalEl) {
            totalEl.textContent = '';
        }

        dom.layer.innerHTML = '';
        dom.layer.classList.add('cf3d-modal-layer');
        dom.layer.classList.remove('cf3d-layer-fade');
        dom.overlay.classList.remove('rolling', 'settled', 'cf3d-settled');

        // 背景柔和遮罩 + 白色圆角弹框
        var backdrop = document.createElement('div');
        backdrop.className = 'cf3d-backdrop';

        var card = document.createElement('div');
        card.className = 'cf3d-card';
        card.style.width = cardW + 'px';
        card.style.setProperty('--cf3d-size', size + 'px');

        var head = document.createElement('div');
        head.className = 'cf3d-card-head';
        var title = document.createElement('div');
        title.className = 'cf3d-card-title';
        title.textContent = T('dashboard.diceTitle');
        head.appendChild(title);

        var stage = document.createElement('div');
        stage.className = 'cf3d-stage';
        stage.style.height = (size + 66) + 'px';
        stage.style.gap = gap + 'px';

        var foot = document.createElement('div');
        foot.className = 'cf3d-card-foot';
        var totalBadge = document.createElement('div');
        totalBadge.className = 'cf3d-total cf3d-total-rolling';
        totalBadge.textContent = '…';
        foot.appendChild(totalBadge);

        card.appendChild(head);
        card.appendChild(stage);
        card.appendChild(foot);
        dom.layer.appendChild(backdrop);
        dom.layer.appendChild(card);

        dom.overlay.classList.add('show', 'cf3d-on');

        // 在白框内原地弹跳翻滚：位移始终限制在白框内部，逐颗略微错峰定格
        var baseDuration = 1060;
        var stepDelay = 115;

        for (var j = 0; j < count; j++) {
            (function(idx, val) {
                var item = document.createElement('div');
                item.className = 'cf3d-item';
                item.style.flex = '0 0 ' + size + 'px';
                item.style.width = size + 'px';
                item.style.height = size + 'px';

                var shadow = document.createElement('div');
                shadow.className = 'cf3d-shadow';
                item.appendChild(shadow);

                var mover = document.createElement('div');
                mover.className = 'cf3d-mover';
                var unit = createTiltCube(val);
                unit.ctrl.setValue(val);
                mover.appendChild(unit.tilt);
                item.appendChild(mover);
                stage.appendChild(item);

                var delay = idx * stepDelay;
                var dur = baseDuration + (idx % 2) * 50;
                maxEnd = Math.max(maxEnd, delay + dur);

                var dir = idx % 2 === 0 ? 1 : -1;
                var spread = idx - (count - 1) / 2;
                var dx0 = (-18 - spread * 10) * dir;
                var dx1 = (12 + spread * 6) * dir;
                var dx2 = (-9 - spread * 4) * dir;
                // 原地弹跳 + 落地微压缩回弹，最高点 -26px 不会超出白框
                var moverKf = [
                    { offset: 0, transform: 'translate3d(' + dx0 + 'px,-24px,0) scale(1.1) rotate(-9deg)', opacity: 1 },
                    { offset: 0.18, transform: 'translate3d(' + (dx0 * 0.6) + 'px,0px,0) scale(.96,1.04) rotate(6deg)', opacity: 1 },
                    { offset: 0.34, transform: 'translate3d(' + dx1 + 'px,-26px,0) scale(1.03) rotate(-6deg)', opacity: 1 },
                    { offset: 0.52, transform: 'translate3d(' + dx2 + 'px,0px,0) scale(.97,1.03) rotate(4deg)', opacity: 1 },
                    { offset: 0.68, transform: 'translate3d(' + (dx1 * 0.45) + 'px,-13px,0) scale(1) rotate(-3deg)', opacity: 1 },
                    { offset: 0.82, transform: 'translate3d(0px,0px,0) scale(1.01,.99) rotate(1.5deg)', opacity: 1 },
                    { offset: 0.92, transform: 'translate3d(0px,-3px,0) scale(1) rotate(-.5deg)', opacity: 1 },
                    { offset: 1, transform: 'translate3d(0px,0px,0) scale(1) rotate(0deg)', opacity: 1 }
                ];
                var shadowKf = [
                    { offset: 0, transform: 'translateX(-50%) scale(1.3)', opacity: 0.45 },
                    { offset: 0.18, transform: 'translateX(-50%) scale(.95)', opacity: 0.9 },
                    { offset: 0.34, transform: 'translateX(-50%) scale(1.28)', opacity: 0.48 },
                    { offset: 0.52, transform: 'translateX(-50%) scale(.96)', opacity: 0.88 },
                    { offset: 0.68, transform: 'translateX(-50%) scale(1.14)', opacity: 0.62 },
                    { offset: 0.82, transform: 'translateX(-50%) scale(1)', opacity: 0.86 },
                    { offset: 1, transform: 'translateX(-50%) scale(1)', opacity: 0.85 }
                ];

                // 终点角度 = 顶面欧拉角 TOP_ANGLE[val] + 720（360 的整数倍，确保顶面严格朝上）
                var base = TOP_ANGLE[val];
                var ex = base[0] + 720;
                var ey = base[1] + 720;
                var ez = base[2] + 720;
                function rk(ox, oy, oz) {
                    return 'rotateX(' + (ex + ox * dir) + 'deg) rotateY(' + (ey + oy) + 'deg) rotateZ(' + (ez + oz * dir) + 'deg)';
                }
                var cubeKf = [
                    { offset: 0, transform: rk(-640, -520, -460) },
                    { offset: 0.22, transform: rk(-450, -370, -320) },
                    { offset: 0.44, transform: rk(-260, -210, -180) },
                    { offset: 0.66, transform: rk(-95, -75, -60) },
                    { offset: 0.82, transform: rk(11, 9, 8) },
                    { offset: 0.92, transform: rk(-3, -2, -2) },
                    { offset: 1, transform: rk(0, 0, 0) }
                ];

                if (typeof mover.animate === 'function') {
                    anims.push(mover.animate(moverKf, { duration: dur, delay: delay, fill: 'forwards', easing: 'ease-in-out' }));
                    anims.push(shadow.animate(shadowKf, { duration: dur, delay: delay, fill: 'forwards', easing: 'ease-in-out' }));
                    anims.push(unit.ctrl.el.animate(cubeKf, { duration: dur, delay: delay, fill: 'forwards', easing: 'cubic-bezier(.2,.72,.28,1)' }));
                } else {
                    unit.ctrl.el.style.transform = cubeTransform(val);
                }
            })(j, values[j]);
        }

        var state = {
            done: false,
            callback: callback,
            anims: anims,
            badgeTimer: null,
            finishTimer: null,
            fadeTimer: null
        };
        active = state;

        // 全部骰子定格顶面后，点亮底部紫色总点数胶囊
        state.badgeTimer = setTimeout(function() {
            if (active !== state || state.done) {
                return;
            }
            totalBadge.classList.remove('cf3d-total-rolling');
            totalBadge.textContent = count > 1
                ? values.join(' + ') + ' = ' + total
                : '= ' + total;
            totalBadge.classList.add('cf3d-total-show');
            dom.overlay.classList.add('cf3d-settled');
        }, maxEnd + 30);

        // 定格停留约 0.85s 让玩家看清朝上的点数 -> 白框淡出 -> 棋盘常驻骰子同步同一结果 -> 棋子开始按相同步数移动
        state.finishTimer = setTimeout(function() {
            if (active !== state || state.done) {
                return;
            }
            state.done = true;
            active = null;
            lastValues = values.slice();

            var cleaned = false;
            var cleanupFade = function() {
                if (cleaned) {
                    return;
                }
                cleaned = true;
                for (var k = 0; k < anims.length; k++) {
                    try {
                        anims[k].cancel();
                    } catch (err) { /* ignore */ }
                }
                clearOverlayDom(dom);
            };
            pendingFadeCleanup = cleanupFade;

            document.dispatchEvent(new CustomEvent('cf:dice-result', {
                detail: { values: values.slice(), total: total, count: count }
            }));
            dom.layer.classList.add('cf3d-layer-fade');

            var cb = state.callback;
            state.fadeTimer = setTimeout(function() {
                if (pendingFadeCleanup === cleanupFade) {
                    pendingFadeCleanup = null;
                }
                cleanupFade();
                if (typeof cb === 'function') {
                    cb();
                }
            }, 210);
        }, maxEnd + 880);
    }

    APP.animateDice = function(total, count, callback) {
        if (!isDashboardOn()) {
            return origAnimateDice.apply(this, arguments);
        }
        return roll(total, count, callback);
    };

    // 切回经典界面时立即结束 3D 动画并执行回调，避免游戏流程卡住或与原 #dice-overlay 冲突
    if (typeof MutationObserver !== 'undefined') {
        var bodyObserver = new MutationObserver(function() {
            if (!isDashboardOn() && active) {
                cancelActive(true);
            }
        });
        bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    window.CF_DICE_3D = {
        createTiltCube: createTiltCube,
        getLastValues: function() {
            return lastValues.slice();
        },
        setLastValues: function(vals) {
            if (Array.isArray(vals) && vals.length) {
                lastValues = vals.map(normValue);
            }
        },
        cancel: function(fireCallback) {
            cancelActive(!!fireCallback);
        }
    };
})();
