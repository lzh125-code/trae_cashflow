var APP = window.APP || {};

APP.i18n = (function() {
    var STORAGE_KEY = 'cashflowjs-language';
    var dictionary = Object.create(null);
    var patterns = [];
    var textRecords = new WeakMap();
    var attributeRecords = new WeakMap();
    var refreshTimer = null;
    var initialized = false;

    function normalize(value) {
        return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    }

    function format(template, vars) {
        if (!vars) {
            return template;
        }

        return String(template).replace(/\{(\w+)\}/g, function(match, key) {
            return vars[key] === undefined ? match : vars[key];
        });
    }

    function readSavedLocale() {
        try {
            var saved = window.localStorage.getItem(STORAGE_KEY);
            if (saved === 'zh' || saved === 'en') {
                return saved;
            }
        } catch (error) {
            // Storage can be unavailable for local files or restricted sessions.
        }

        var browserLanguage = navigator.language || navigator.userLanguage || 'en';
        return /^zh(?:-|_|$)/i.test(browserLanguage) ? 'zh' : 'en';
    }

    var locale = readSavedLocale();

    function translateSource(source, vars) {
        var original = String(source == null ? '' : source);
        var key = normalize(original);

        if (locale !== 'zh' || !key) {
            return format(original, vars);
        }

        if (Object.prototype.hasOwnProperty.call(dictionary, key)) {
            return format(dictionary[key], vars);
        }

        for (var i = 0; i < patterns.length; i++) {
            var match = key.match(patterns[i].regex);
            if (match) {
                var values = {};
                for (var p = 1; p < match.length; p++) {
                    values[p] = match[p];
                }
                return format(patterns[i].zh, values);
            }
        }

        return format(original, vars);
    }

    function translatePreservingWhitespace(source) {
        var original = String(source == null ? '' : source);
        if (!normalize(original)) {
            return original;
        }

        var leading = original.match(/^\s*/)[0];
        var trailing = original.match(/\s*$/)[0];
        return leading + translateSource(original) + trailing;
    }

    function isExcluded(element) {
        if (!element || element.nodeType !== 1) {
            return false;
        }

        return element.closest(
            '[data-no-i18n], script, style, noscript, ' +
            '#player-name, #dream-player-name, #ftic-player-name, #ftic-player-name-intro, ' +
            '#ft-player-name, .table-row-player'
        ) !== null;
    }

    function translateTextNode(node) {
        var parent = node.parentNode;
        if (!parent || isExcluded(parent)) {
            return;
        }

        var current = node.nodeValue;
        var record = textRecords.get(node);

        if (!record || current !== record.output) {
            record = { original: current, output: current };
        }

        record.output = locale === 'en'
            ? record.original
            : translatePreservingWhitespace(record.original);

        if (node.nodeValue !== record.output) {
            node.nodeValue = record.output;
        }
        textRecords.set(node, record);
    }

    function getTranslatableAttributes(element) {
        var attributes = ['title', 'placeholder', 'alt', 'aria-label'];
        if (element.tagName === 'INPUT' && /^(?:button|submit|reset)$/i.test(element.type)) {
            attributes.push('value');
        }
        return attributes;
    }

    function translateElementAttributes(element) {
        if (isExcluded(element)) {
            return;
        }

        // Option values are game data even when the visible label is localized.
        if (element.tagName === 'OPTION' && !element.hasAttribute('value')) {
            element.setAttribute('value', element.value);
        }

        var records = attributeRecords.get(element);
        if (!records) {
            records = Object.create(null);
            attributeRecords.set(element, records);
        }

        var attributes = getTranslatableAttributes(element);
        for (var i = 0; i < attributes.length; i++) {
            var name = attributes[i];
            if (!element.hasAttribute(name)) {
                continue;
            }

            var current = element.getAttribute(name);
            var record = records[name];
            if (!record || current !== record.output) {
                record = { original: current, output: current };
            }

            record.output = locale === 'en'
                ? record.original
                : translatePreservingWhitespace(record.original);

            if (current !== record.output) {
                element.setAttribute(name, record.output);
            }
            records[name] = record;
        }
    }

    function apply(root) {
        root = root || document.body;
        if (!root) {
            return;
        }

        if (root.nodeType === 1) {
            translateElementAttributes(root);
            var elements = root.querySelectorAll('*');
            for (var i = 0; i < elements.length; i++) {
                translateElementAttributes(elements[i]);
            }
        }

        if (root.nodeType === 3) {
            translateTextNode(root);
            return;
        }

        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: function(node) {
                var parent = node.parentNode;
                if (!parent || isExcluded(parent) || /^(?:SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName)) {
                    return NodeFilter.FILTER_REJECT;
                }
                return normalize(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            }
        });

        var node;
        while ((node = walker.nextNode())) {
            translateTextNode(node);
        }
    }

    function updateToggle() {
        var button = document.getElementById('language-toggle');
        if (!button) {
            return;
        }

        button.textContent = locale === 'zh' ? 'English' : '中文';
        button.title = locale === 'zh' ? 'Switch to English' : '切换为中文';
        button.setAttribute('aria-label', button.title);
    }

    function setLocale(nextLocale, persist) {
        if (nextLocale !== 'zh' && nextLocale !== 'en') {
            return;
        }

        locale = nextLocale;
        document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
        updateToggle();
        apply(document.body);

        if (persist !== false) {
            try {
                window.localStorage.setItem(STORAGE_KEY, locale);
            } catch (error) {
                // The language still works for this session when storage is blocked.
            }
        }

        window.dispatchEvent(new CustomEvent('cashflow:languagechange', {
            detail: { locale: locale }
        }));
    }

    function scheduleRefresh() {
        if (locale !== 'zh' || refreshTimer !== null) {
            return;
        }

        refreshTimer = window.setTimeout(function() {
            refreshTimer = null;
            apply(document.body);
        }, 0);
    }

    function installDialogTranslation() {
        var nativeAlert = window.alert;
        var nativeConfirm = window.confirm;
        var nativePrompt = window.prompt;

        window.alert = function(message) {
            return nativeAlert.call(window, translateSource(message));
        };
        window.confirm = function(message) {
            return nativeConfirm.call(window, translateSource(message));
        };
        window.prompt = function(message, defaultValue) {
            return nativePrompt.call(window, translateSource(message), defaultValue);
        };
    }

    function init() {
        if (initialized) {
            return;
        }
        initialized = true;

        document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
        updateToggle();

        var button = document.getElementById('language-toggle');
        if (button) {
            button.addEventListener('click', function() {
                setLocale(locale === 'zh' ? 'en' : 'zh');
            });
        }

        document.addEventListener('click', scheduleRefresh);
        document.addEventListener('change', scheduleRefresh);
        document.addEventListener('input', scheduleRefresh);
        installDialogTranslation();
        apply(document.body);
        window.setTimeout(function() {
            apply(document.body);
        }, 0);
        window.addEventListener('load', function() {
            apply(document.body);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    return {
        t: translateSource,
        // 显式词条表驱动：按语义键渲染中/英文展示文本（委托 js/core/i18n.js 纯函数）
        // 例如 msg('log.buyStock', { shares: 10, symbol: 'MYT4U', cost: 400 })
        msg: function(key, params) {
            return CASHFLOW_CORE.i18n.t(key, params, locale);
        },
        // 注册语义键词条（en/zh 双向），供跨端复用
        addKeyed: function(enMap, zhMap) {
            CASHFLOW_CORE.i18n.addEntries('en', enMap || {});
            CASHFLOW_CORE.i18n.addEntries('zh', zhMap || {});
        },
        add: function(translations) {
            Object.assign(dictionary, translations);
        },
        addPatterns: function(definitions) {
            definitions.forEach(function(definition) {
                patterns.push({
                    regex: definition.regex,
                    zh: definition.zh
                });
            });
        },
        apply: apply,
        refresh: scheduleRefresh,
        setLocale: setLocale,
        getLocale: function() {
            return locale;
        }
    };
})();
