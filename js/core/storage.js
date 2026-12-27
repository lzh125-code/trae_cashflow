/*
 * js/core/storage.js — 存档序列化/反序列化/迁移（零 DOM / 零 localStorage 读写）
 *
 * UMD：浏览器挂载 CASHFLOW_CORE.storage，Node 下 module.exports。
 * 只做数据转换，读写 localStorage 由适配层负责。存档键与字段兼容红线：
 * saveState（players/pCount/turnCount/currentPlayer/dreamPhaseOn）与旧 'player array' 键结构不变；
 * jobTitle 13 元组不重命名/重排；缺失字段补默认值。
 */
(function(root, factory) {
    if (typeof module === 'object' && typeof module.exports === 'object') {
        module.exports = factory(require('./constants'));
    } else {
        root.CASHFLOW_CORE = root.CASHFLOW_CORE || {};
        root.CASHFLOW_CORE.storage = factory(root.CASHFLOW_CORE.constants);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function(C) {
    'use strict';

    /** 序列化游戏状态（字段顺序与旧版 save() 完全一致）。 */
    function serializeState(state) {
        return {
            players: state.players,
            pCount: state.pCount,
            turnCount: state.turnCount,
            currentPlayer: state.currentPlayer,
            dreamPhaseOn: !!state.dreamPhaseOn
        };
    }

    /** 旧档缺字段补默认值；不重命名/重排既有字段与 13 元组 jobTitle。返回规范化 player。 */
    function normalizePlayer(player) {
        if (!player || typeof player !== 'object') {
            return player;
        }
        var defaults = C.PLAYER_DEFAULTS;
        for (var key in defaults) {
            if (Object.prototype.hasOwnProperty.call(defaults, key) && typeof player[key] === 'undefined') {
                player[key] = defaults[key];
            }
        }
        var assetFields = C.PLAYER_ASSET_FIELDS;
        for (var i = 0; i < assetFields.length; i++) {
            if (!Array.isArray(player[assetFields[i]])) {
                player[assetFields[i]] = [];
            }
        }
        if (typeof player.remainingPlayers === 'undefined' && Array.isArray(player.players)) {
            // 兼容嵌套结构（极少见），不修改顶层
        }
        return player;
    }

    /**
     * 反序列化并迁移存档。
     * rawSaveState：localStorage['saveState'] 原始字符串（或 null）；
     * rawPlayerArray：localStorage['player array'] 原始字符串（或 null）。
     * 返回 { players, pCount, turnCount, currentPlayer, dreamPhaseOn }；
     * 优先读取 saveState.players，缺失回退 'player array'。
     */
    function deserializeState(rawSaveState, rawPlayerArray) {
        var gameState = {};
        if (rawSaveState) {
            try {
                gameState = JSON.parse(rawSaveState);
            } catch (e) {
                gameState = {};
            }
        }
        if (!gameState || typeof gameState !== 'object') {
            gameState = {};
        }

        var players = gameState['players'];
        if (!Array.isArray(players)) {
            var parsed = null;
            if (rawPlayerArray) {
                try {
                    parsed = JSON.parse(rawPlayerArray);
                } catch (e) {
                    parsed = null;
                }
            }
            players = Array.isArray(parsed) ? parsed : [];
        }
        if (!Array.isArray(players)) {
            players = [];
        }
        for (var i = 0; i < players.length; i++) {
            players[i] = normalizePlayer(players[i]);
        }

        var currentPlayer = gameState['currentPlayer'] != null ? gameState['currentPlayer'] : 1;
        if (!isFinite(currentPlayer) || currentPlayer < 1 || currentPlayer > players.length) {
            currentPlayer = 1;
        }

        return {
            players: players,
            pCount: gameState['pCount'] != null ? gameState['pCount'] : players.length,
            turnCount: gameState['turnCount'] != null ? gameState['turnCount'] : 1,
            currentPlayer: currentPlayer,
            dreamPhaseOn: !!gameState['dreamPhaseOn'],
            remainingPlayers: players.filter(function(p) { return p && !p.finished; }).length
        };
    }

    /** 快照存档数据（供适配层写入 localStorage 时复用，保证两键一致）。 */
    function buildSnapshot(state) {
        return {
            saveState: JSON.stringify(serializeState(state)),
            playerArray: JSON.stringify(state.players)
        };
    }

    return {
        serializeState: serializeState,
        normalizePlayer: normalizePlayer,
        deserializeState: deserializeState,
        buildSnapshot: buildSnapshot
    };
});
