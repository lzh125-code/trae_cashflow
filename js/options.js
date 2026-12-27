function cloneCardGroup(group) {
    var copy = {};
    if (!group) {
        return copy;
    }
    for (var key in group) {
        if (Object.prototype.hasOwnProperty.call(group, key)) {
            copy[key] = group[key];
        }
    }
    return copy;
}

var CARD_DECK_BASE = null;

function getCardDeckBase() {
    if (CARD_DECK_BASE === null) {
        CARD_DECK_BASE = {};
        if (typeof APP !== "undefined" && APP.cards) {
            for (var group in APP.cards) {
                if (Object.prototype.hasOwnProperty.call(APP.cards, group)) {
                    CARD_DECK_BASE[group] = cloneCardGroup(APP.cards[group]);
                }
            }
        }
    }
    return CARD_DECK_BASE;
}

function optionChecked(element, fallback) {
    return element ? element.checked === true : fallback === true;
}

function optionValue(element, fallback) {
    return element && element.value !== undefined ? element.value : fallback;
}

function setOptionChecked(element, value) {
    if (element) {
        element.checked = value;
    }
}

function setOptionValue(element, value) {
    if (element) {
        element.value = value;
    }
}

var OPTIONS = {
    playerNumber: document.getElementById("player-number"),
    slider: document.getElementById("start-savings-slide"),
    output: document.getElementById("start-savings-option-value"),
    checkbox: document.querySelectorAll("input[type=checkbox]"),
    smallRE: document.getElementById("ao-small-real-estate"),
    bigRE: document.getElementById("ao-big-real-estate"),
    stocks: document.getElementById("ao-stocks"),
	preferredStocks: document.getElementById("ao-preferred-stocks"),
    mutuals: document.getElementById("ao-mutuals"),
    cds: document.getElementById("ao-cds"),
    coins: document.getElementById("ao-coins"),
    limitedPartnership: document.getElementById("ao-limited-partnership"),
    companies: document.getElementById("ao-companies"),
    startingSavings: document.getElementById("start-savings-slide"),
    kids: document.getElementById("oo-kids"),
    paycheckDoodads: document.getElementById("oo-paycheck-doodads"),
    chooseJob: document.getElementById("oo-choose-job"),
    mortgagePrepay: document.getElementById("oo-mortgage-prepay"),
	instantFastTrack: document.getElementById("oo-instant-ft"),
	oneCentAway: document.getElementById("oo-one-cent-away"),
	noLoans: document.getElementById("oo-no-loans"),
	manualDice: document.getElementById("oo-manual-dice"),
    checkState: function() {
        var smallRE = optionChecked(this.smallRE, true);
        var bigRE = optionChecked(this.bigRE, true);
        var stocks = optionChecked(this.stocks, true);
        var mutuals = optionChecked(this.mutuals, true);
        var preferredStocks = optionChecked(this.preferredStocks, true);
        var cds = optionChecked(this.cds, true);
        var coins = optionChecked(this.coins, true);
        var limitedPartnership = optionChecked(this.limitedPartnership, true);
        var companies = optionChecked(this.companies, true);
        var savings = optionValue(this.startingSavings, "1");
        var kids = optionChecked(this.kids);
        var paycheckDoodads = optionChecked(this.paycheckDoodads);
        var mortgagePrepay = optionChecked(this.mortgagePrepay);
        var instantFastTrack = optionChecked(this.instantFastTrack);
        var oneCentAway = optionChecked(this.oneCentAway);
        var noLoans = optionChecked(this.noLoans);
        var manualDice = optionChecked(this.manualDice);

        var isDefault = smallRE && bigRE && stocks && mutuals && preferredStocks &&
            cds && coins && limitedPartnership && companies && savings == 1 &&
            !kids && !paycheckDoodads && !mortgagePrepay && !instantFastTrack &&
            !oneCentAway && !noLoans && !manualDice;
        var defaultIndicator = document.getElementById("default-game-indicator");
        var customIndicator = document.getElementById("custom-game-indicator");
        if (defaultIndicator && defaultIndicator.style) {
            defaultIndicator.style.color = isDefault ? "#FDD835" : "#4E342E";
        }
        if (customIndicator && customIndicator.style) {
            customIndicator.style.color = isDefault ? "#4E342E" : "#FDD835";
        }

        var isHard = smallRE && bigRE && !stocks && mutuals && !preferredStocks &&
            cds && coins && limitedPartnership && companies && savings == 0 &&
            kids && paycheckDoodads && !mortgagePrepay && !instantFastTrack &&
            !oneCentAway && !noLoans && !manualDice;
        var isFast = smallRE && bigRE && stocks && mutuals && !preferredStocks &&
            !cds && !coins && limitedPartnership && companies && savings == 3 &&
            !kids && !paycheckDoodads && mortgagePrepay && !instantFastTrack &&
            !oneCentAway && noLoans && !manualDice;
        var mode = isHard ? "Hard" : (isFast ? "Fast" : "Custom");
        if (customIndicator) {
            customIndicator.innerText = mode;
            if (customIndicator.dataset) {
                customIndicator.dataset.mode = mode;
            }
        }

        var sliderValue = optionValue(this.slider, savings);
        var outputText = sliderValue == 0 ? "None" :
            sliderValue == 1 ? "Normal" :
            sliderValue == 2 ? "Salary" :
            sliderValue == 3 ? "2x Salary" : "";
        if (this.output) {
            this.output.innerHTML = outputText;
        }
    },
    defaultOptions: function() {
        setOptionChecked(this.smallRE, true);
        setOptionChecked(this.bigRE, true);
        setOptionChecked(this.stocks, true);
        setOptionChecked(this.mutuals, true);
        setOptionChecked(this.preferredStocks, true);
        setOptionChecked(this.cds, true);
        setOptionChecked(this.coins, true);
        setOptionChecked(this.limitedPartnership, true);
        setOptionChecked(this.companies, true);
        setOptionValue(this.startingSavings, 1);
        setOptionChecked(this.kids, false);
        setOptionChecked(this.paycheckDoodads, false);
        setOptionChecked(this.mortgagePrepay, false);
        setOptionChecked(this.instantFastTrack, false);
        setOptionChecked(this.oneCentAway, false);
        setOptionChecked(this.noLoans, false);
        setOptionChecked(this.manualDice, false);

        OPTIONS.checkState();
    },
    setup: function() {
        // 每次配置都从原始牌库重建本局工作副本，避免 delete 永久破坏 APP.cards
        // 过滤逻辑由 js/core/cards.js 的 createDeck 承担（零 DOM 纯函数，可单测）
        var deckBase = getCardDeckBase();
        var deck = CASHFLOW_CORE.cards.createDeck({
            smallRE: optionChecked(this.smallRE, true),
            bigRE: optionChecked(this.bigRE, true),
            stocks: optionChecked(this.stocks, true),
            mutuals: optionChecked(this.mutuals, true),
            preferredStocks: optionChecked(this.preferredStocks, true),
            cds: optionChecked(this.cds, true),
            coins: optionChecked(this.coins, true),
            limitedPartnership: optionChecked(this.limitedPartnership, true),
            companies: optionChecked(this.companies, true)
        }, deckBase);
        APP.cards.smallDeal = deck.smallDeal;
        APP.cards.bigDeal = deck.bigDeal;
        APP.cards.offer = deck.offer;
        APP.cards.doodad = deck.doodad;

        var manualDiceInput = document.getElementById("manual-dice-input");
        if (manualDiceInput && manualDiceInput.style) {
            manualDiceInput.style.display = optionChecked(this.manualDice) ? 'block' : 'none';
        }
		//loop through all players to apply game settings
        for (var j = 0; j < APP.players.length; j++) {
            var player = APP.players[j];
            if (!player || !player.jobTitle) {
                continue;
            }

            var startingSavings = optionValue(this.startingSavings, "1");
            //set starting savings
            if (startingSavings == 0) {
                player.cash = 0;
            } else if (startingSavings == 1) {
                player.cash = player.jobTitle[2];
            } else if (startingSavings == 2) {
                player.cash = player.jobTitle[1];
            } else if (startingSavings == 3) {
                player.cash = player.jobTitle[1] * 2;
            }

            //set kid limit on or off
            player.kidLimit = !optionChecked(this.kids);

			// mortgage prepay
			player.mortgagePrepay = optionChecked(this.mortgagePrepay);
		
			// instant fast track		
			if (optionChecked(this.instantFastTrack)) {
				player.fastTrackOption = true;

				$("#roll-btn").hide();
			}
			
			// one cent away
			if (optionChecked(this.oneCentAway)) {
				player.cash = 999999;
			}
			
			//start with no loans
			if (optionChecked(this.noLoans)) {
				//set loans to 0
				player.jobTitle[9] = 0;
				player.jobTitle[10] = 0;
				player.jobTitle[11] = 0;
				player.jobTitle[12] = 0;
				
				//set payments to 0
				player.jobTitle[4] = 0;
				player.jobTitle[5] = 0;
				player.jobTitle[6] = 0;
				player.jobTitle[7] = 0;
			}
        }

        // Insurance option
        for (var k = 1; k <= APP.pCount; k++) {
            var playerArrPos = k - 1;
            var player = APP.players[playerArrPos];
            var playerCheck = String("po-insurance-p" + k);
            var check = document.getElementById(playerCheck);

            if (player && check && check.checked === true) {
                player.hasInsurance = true;

                APP.finance.getInsurance(playerArrPos);
            }
        }
	},
	selectGameMode: function() {
		var title = document.getElementById("custom-game-indicator");
		if (!title) {
			return;
		}
		var currentMode = title.dataset && title.dataset.mode ? title.dataset.mode : title.innerText;

		if (currentMode == "Custom"){
			//fast track mode
			$(title).text("Fast");

			setOptionChecked(this.smallRE, true);
			setOptionChecked(this.bigRE, true);
			setOptionChecked(this.stocks, true);
			setOptionChecked(this.mutuals, true);
			setOptionChecked(this.preferredStocks, false);
			setOptionChecked(this.cds, false);
			setOptionChecked(this.coins, false);
			setOptionChecked(this.limitedPartnership, true);
			setOptionChecked(this.companies, true);
			setOptionValue(this.startingSavings, 3);
			setOptionChecked(this.kids, false);
			setOptionChecked(this.paycheckDoodads, false);
			setOptionChecked(this.mortgagePrepay, true);
			setOptionChecked(this.instantFastTrack, false);
			setOptionChecked(this.oneCentAway, false);
			setOptionChecked(this.noLoans, true);
			setOptionChecked(this.manualDice, false);

			this.checkState();
		} else if (currentMode == "Fast"){
			//hard mode
			$(title).text("Hard");

			setOptionChecked(this.smallRE, true);
			setOptionChecked(this.bigRE, true);
			setOptionChecked(this.stocks, false);
			setOptionChecked(this.mutuals, true);
			setOptionChecked(this.preferredStocks, false);
			setOptionChecked(this.cds, true);
			setOptionChecked(this.coins, true);
			setOptionChecked(this.limitedPartnership, true);
			setOptionChecked(this.companies, true);
			setOptionValue(this.startingSavings, 0);
			setOptionChecked(this.kids, true);
			setOptionChecked(this.paycheckDoodads, true);
			setOptionChecked(this.mortgagePrepay, false);
			setOptionChecked(this.instantFastTrack, false);
			setOptionChecked(this.oneCentAway, false);
			setOptionChecked(this.noLoans, false);
			setOptionChecked(this.manualDice, false);

			this.checkState();
		} else if (currentMode == "Hard"){
			$(title).text("Custom");
			this.defaultOptions();
		}
	}
};