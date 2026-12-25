// Game Phases
//   Phase 1 - Dream Phase 
//      Choose your path and destination (Occupation & Dream)
//		Each dream will have an interest perk that can earn and save money at times in the game
//   Phase 2 - Rat Race
//      Starting out - 0 assets, pay off liabilities, buy low sell high
//      Middle/the race - 1st big acquisition
//      End game - paid off liabilities and looking for a big deal
//   Phase 3 - Fast Track (Acquire dream)
//      Cash flow day - start with 100 times rat race passive income
//      New income = cashflow day income + 50k
//      New rules - roll 2 die * cannot borrow money from bank
 
var APP = APP || {
    players: [],
    pCount: 1,
    turnCount: 1,
    currentPlayer: 1,
    saveKey: '',
    currentPlayerArrPos: function() {
        return APP.currentPlayer - 1;
    },
    previousPlayer: function() {
        var prevPlayer;

        if (this.currentPlayer === 1) {
            prevPlayer = this.pCount;
        } else {
            prevPlayer = APP.currentPlayerArrPos();
        }

        return prevPlayer;
    },
    name: function(playerNumber) {
        var player = "player" + parseInt(playerNumber, 10) + "name";
        var name = document.getElementById(player).value;
        return name;
    },
    initGame: function() {
        $("#home-screen").click(function() {
            APP.display.hideHomeScreen();
            APP.display.showGameSelectionScreen();
            window.setTimeout(function() {
                if ($("#game-selection-screen").css('display') != 'none' && $("#turn-info").css('display') != 'inline-block') {
                    window.location.reload(false);
                }
            }, 120000);
        });
        $("#new-room-button").click(function() {
            APP.display.hideGameSelectionScreen();
            APP.display.showGameSetupScreen();
        });
        $("#start-game").click(function() {
            $("#window").css("background-image", "");
            $("#window").css("background-color", "white" /*"#4E342E"/*#010410*/ );
            APP.display.hideSetup();
            APP.display.renderBoard();
        });
        $("#continue-game").click(function() {
            $("#window").css("background-image", "");
            $("#window").css("background-color", "white" /*"#4E342E"/*#010410*/ );
            APP.display.hideSetup();
            APP.display.showFinanceBox();
            APP.display.renderBoard();
        });

        // 为每位玩家注入 AI 开关
        for (var ai = 1; ai <= 8; ai++) {
            var nameInput = document.getElementById("player" + ai + "name");
            if (nameInput && !document.getElementById("ai-player" + ai)) {
                var aiLabel = document.createElement("label");
                aiLabel.className = "player-options-checkbox";
                aiLabel.title = "让电脑自动操作该玩家（除 1 号玩家外默认勾选）";
                // 2 号及之后的玩家默认开启 AI，保证至少有一名 AI 陪玩
                aiLabel.innerHTML =
                    '<input id="ai-player' + ai + '" type="checkbox"' + (ai > 1 ? " checked" : "") + '><span class="player-input-checkmark">AI</span>';
                nameInput.parentNode.insertBefore(aiLabel, nameInput.nextSibling);
            }
        }

        //APP.saveKey = Math.random().toString(36).substring(7);
    },
    setup: function(gameState) {
        if (gameState == 'new game') {
            // Create players
            var pn = document.getElementById("player-number");
            APP.pCount = pn.options[pn.selectedIndex].value;
            APP.remainingPlayers = this.pCount;

            // Get colors for each player
            var newColorsArr = [];

            for (var a = 1; a <= APP.pCount; a++) {
                var colorId = document.getElementById(("color-input-player" + parseInt(a, 10)));
                
                if (colorId.options[colorId.selectedIndex].value !== 'Random Color'){
                    newColorsArr.push(colorId.options[colorId.selectedIndex].value);
                }
            }

            //console.log(newColorsArr)

            for (var i = 1; i <= APP.pCount; i++) {
                // Choose selected scenario
                var jobId = "job-input-player" + parseInt(i, 10);
                var pj = document.getElementById(jobId);
                var colorId = "color-input-player" + parseInt(i, 10);
                var pc = document.getElementById(colorId);
                var tableRow = "table-row-player" + parseInt(i, 10);
                var rowId = document.getElementById(tableRow);

                // Get selected job
                if (pj.options[pj.selectedIndex].value === 'Random Job') {
                    var playerScenario = Math.floor(
                        // Excludes ceo job from random job
                        Math.random() * (APP.scenarioChoices.length - 1)
                    );
                } else {
                    var playerScenario = pj.selectedIndex - 1;
                }

                // Set selected color
                var playerColor;
                
                if (pc.options[pc.selectedIndex].value === 'Random Color') {
                    function getRandomColor(){
                        return Math.floor(Math.random() * (APP.display.playerColors.length));
                    }

                    var randVal = getRandomColor();


                    /*newColorsArr.forEach((ele)=>{
                        playerColor = pc.options[randVal].value;

                        if (ele !== pc.options[randVal].value){
                            
                            newColorsArr.push(playerColor)
                        } 
                    })*/
                    
                    playerColor = pc.options[randVal].value;
                    
                } else {
                    playerColor = pc.options[pc.selectedIndex].value;
                }
                
                // Create object for each player with occupation scenario
                var playerObj = new APP.scenario(APP.scenarioChoices[playerScenario]);
    			
    			// Add player name to player objecti
                playerObj.name = APP.name(i);
                playerObj.color = playerColor;
    			
    			// AI 标识
                var aiCheckbox = document.getElementById("ai-player" + parseInt(i, 10));
                playerObj.isAI = aiCheckbox ? aiCheckbox.checked : false;

    			// Add player object to array of players
                APP.players.push(playerObj);

                // Send list of players to board
                var tableId = document.getElementById("player-list-table");
                tableId.insertAdjacentHTML(
                    "beforeend",
                    "<div class='table-row-player' id='table-row-player" +
                    parseInt(i, 10) +
                    "'> " +
                    playerObj.name +
                    " </div>"
                    );
                    APP.display.updatePlayerColor('table row', i)

            }

            // 规则：至少保留一名 AI 陪玩
            var hasAI = APP.players.some(function(pl) { return pl.isAI; });
            if (APP.players.length === 1) {
                // 单人局：自动加入一名 AI 对手
                var aiScenario = Math.floor(Math.random() * (APP.scenarioChoices.length - 1));
                var aiPlayer = new APP.scenario(APP.scenarioChoices[aiScenario]);
                aiPlayer.name = "AI 对手";
                aiPlayer.color = APP.players[0].color === "Red" ? "Blue" : "Red";
                aiPlayer.isAI = true;
                APP.players.push(aiPlayer);
                APP.pCount = 2;
                APP.remainingPlayers = 2;
                var listEl = document.getElementById("player-list-table");
                listEl.insertAdjacentHTML(
                    "beforeend",
                    "<div class='table-row-player' id='table-row-player2'>" + aiPlayer.name + " </div>"
                );
                APP.display.updatePlayerColor('table row', 2);
                APP.toast("已自动加入一名 AI 对手陪你玩", "info");
            } else if (!hasAI) {
                // 多人局：若玩家手动取消了所有 AI，则强制最后一位为 AI
                APP.players[APP.players.length - 1].isAI = true;
                var forcedCb = document.getElementById("ai-player" + APP.players.length);
                if (forcedCb) {
                    forcedCb.checked = true;
                }
            }

            // Highlight first player
            var curPlayerRowId = document.getElementById(
                "table-row-player" + parseInt(APP.currentPlayer, 10)
            );
            curPlayerRowId.style.border = "3pt groove #FDD835";

            // Set game variables
            // Included assets
            // Starting cash

            OPTIONS.setup();

            // Start dream phase (phase 1)
            APP.dreamPhase.openDreamPhase();
            APP.dreamPhase.dreamPhaseOn = true;

            // Show game menu
            $("#game-menu").show();

            APP.display.clearBtns();
            APP.display.clearCards();
            APP.clearAmounts();

            $("#end-turn-btn").hide();
            $("#ft-end-turn-btn").hide();

            $("#opp-card-btns").hide();
            $("#buy-opp-button").hide();
            $("#doodad-pay-button").hide();
            $("#ds-pay-button").hide();
            $("#pd-pay-button").hide();
            $("#charity-donate-btn").hide();
            $("#done-btn").hide();
            $("#pass-button").hide();
            $("#roll2-btn").hide();
            $("#ft-roll2-btn").hide();
            $("#confirm-pay-btn").hide();
            $("#exp-child-row").hide();
            $("#ft-turn-instructions").hide();
            $("#ft-roll-btn").hide();
            $("#ft-dream-roll-btn").hide();
            $("#ft-doodad-roll-btn").hide();
            $("#ft-enter-btn").hide();

            $("#finish-instructions").hide();

        } else if (gameState == 'continue game') {
            load();

            for(var i = 0; i < APP.players.length; i++){
                var tableId = document.getElementById("player-list-table");
                tableId.insertAdjacentHTML(
                    "beforeend",
                    "<div class='table-row-player' id='table-row-player" +
                    parseInt(i + 1, 10) +
                    "'> " +
                    APP.players[i]['name'] +
                    " </div>"
                );
            }

            $("#game-menu").show();

            APP.display.clearBtns();
            APP.display.clearCards();

            $("#end-turn-btn").hide();
            $("#ft-end-turn-btn").hide();

            $("#opp-card-btns").hide();
            $("#buy-opp-button").hide();
            $("#doodad-pay-button").hide();
            $("#ds-pay-button").hide();
            $("#pd-pay-button").hide();
            $("#charity-donate-btn").hide();
            $("#done-btn").hide();
            $("#pass-button").hide();
            $("#roll2-btn").hide();
            $("#ft-roll2-btn").hide();
            $("#confirm-pay-btn").hide();
            $("#exp-child-row").hide();
            $("#ft-turn-instructions").hide();
            $("#ft-roll-btn").hide();
            $("#ft-dream-roll-btn").hide();
            $("#ft-doodad-roll-btn").hide();
            $("#ft-enter-btn").hide();

            $("#finish-instructions").hide();

            APP.dreamPhase.endDreamPhase();
            APP.dreamPhase.dreamPhaseOn = false;

            APP.nextTurn('continued game');

            var curPlayerRowId = document.getElementById(
                "table-row-player" + parseInt(APP.currentPlayer, 10)
            );

            curPlayerRowId.style.border = "3pt groove #FDD835";
        }
    },
    rollDie: function(dieCount) {
        var dieTotal = 0;
		
		for (i = 1; i <= dieCount; i++) {
			var die = Math.floor(Math.random() * 6) + 1;		
			dieTotal += die;
		}

        return dieTotal;
    },
    // 中央骰子动画：翻滚约 0.9 秒后定格并显示点数，再执行 callback
    animateDice: function(total, count, callback) {
        var overlay = document.getElementById("dice-overlay");
        var box = document.getElementById("dice-box");
        var totalEl = document.getElementById("dice-total");
        var faces = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
        if (!overlay || !box) {
            callback();
            return;
        }
        count = Math.max(1, count || 1);
        box.innerHTML = "";
        for (var i = 0; i < count; i++) {
            var die = document.createElement("div");
            die.className = "die";
            die.textContent = faces[Math.floor(Math.random() * 6)];
            box.appendChild(die);
        }
        totalEl.textContent = "";
        overlay.classList.remove("settled");
        overlay.classList.add("show", "rolling");

        var rollTimer = setInterval(function() {
            var dice = box.children;
            for (var j = 0; j < dice.length; j++) {
                dice[j].textContent = faces[Math.floor(Math.random() * 6)];
            }
        }, 75);

        setTimeout(function() {
            clearInterval(rollTimer);

            // 计算每个骰子的最终点数，保证点数之和等于 total
            var values = [];
            if (count === 1) {
                values.push(total);
            } else {
                var remaining = total;
                for (var k = 0; k < count - 1; k++) {
                    var rest = count - 1 - k;
                    var minVal = Math.max(1, remaining - rest * 6);
                    var maxVal = Math.min(6, remaining - rest);
                    var v = Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal;
                    values.push(v);
                    remaining -= v;
                }
                values.push(remaining);
            }
            for (var m = 0; m < box.children.length; m++) {
                var val = values[m] || 1;
                box.children[m].textContent = faces[Math.max(0, Math.min(5, val - 1))];
            }

            overlay.classList.remove("rolling");
            overlay.classList.add("settled");
            totalEl.textContent = "= " + total;

            setTimeout(function() {
                overlay.classList.remove("show", "settled");
                callback();
            }, 650);
        }, 900);
    },
    movePlayer: function(dieCount) {
        // Move player piece the amount of rolledDie
        var player = APP.currentPlayerArrPos();
        var pObj = APP.players[player];
        var previousPosition = pObj.position;
        var dice;
		var manualDice = document.getElementById("manual-dice-input");
		
		if (OPTIONS.manualDice.checked == true){
			//show dice input
			dice = Number(manualDice.value) || 1;
		} else {
			
			dice = this.rollDie(dieCount);
		}
		
        // show rolled dice info and disable roll buttons during animation
        $("#roll-info-container").show();
        $("#roll-btn, #roll2-btn, #ft-roll-btn, #ft-roll2-btn").prop("disabled", true);

        var targetPosition = (previousPosition + dice) % 24;
        var self = this;
        var step = 0;

        // 逐格跳动棋子，动画结束后再结算落点
        var hop = function() {
            if (step < dice) {
                step++;
                var pos = (previousPosition + step) % 24;
                var tokenEl = document.getElementById("player" + parseInt(APP.currentPlayer, 10) + "-piece");
                var squareEl = document.getElementById("tokenSection" + parseInt(pos, 10));
                if (tokenEl && squareEl) {
                    $(tokenEl).appendTo(squareEl);
                    tokenEl.classList.remove("token-hopping");
                    void tokenEl.offsetWidth;
                    tokenEl.classList.add("token-hopping");
                }
                setTimeout(hop, 110);
            } else {
                $("#roll-info").removeClass("rolling").text("Dice: " + String(dice));
                $("#roll-btn, #roll2-btn, #ft-roll-btn, #ft-roll2-btn").prop("disabled", false);
                self.afterMove(previousPosition, targetPosition, dice);
            }
        };

        // 先播放中央骰子翻滚动画，再逐格移动棋子
        this.animateDice(dice, dieCount, function() {
            $("#roll-info").text("Dice: " + String(dice));
            APP.log("掷出 " + dice + " 点");
            hop();
        });
    },
    afterMove: function(previousPosition, currentPosition, dice) {
        var player = APP.currentPlayerArrPos();
        var pObj = APP.players[player];

        // 更新位置到落点
        pObj.position = currentPosition;

        // Color piece after move
        APP.display.colorGamePiece(APP.currentPlayer, pObj.color);

        // When player lands on square load card
        APP.loadCard(currentPosition);

        // 经过或停留在工资日（5 / 13 / 21 格）时领取月现金流
        var paydaySquares = [5, 13, 21];
        var paydaysPassed = 0;
        for (var p = 0; p < paydaySquares.length; p++) {
            var sq = paydaySquares[p];
            if (currentPosition >= previousPosition) {
                if (sq > previousPosition && sq <= currentPosition) {
                    paydaysPassed++;
                }
            } else {
                // 本回合绕过棋盘一圈：大于原来的格位或小于等于新的格位都算经过
                if (sq > previousPosition || sq <= currentPosition) {
                    paydaysPassed++;
                }
            }
        }
        if (paydaysPassed > 0) {
            var pay = pObj.payday * paydaysPassed;
            pObj.cash += pay;
            APP.toast(pObj.name + " 领取工资 +$" + APP.display.numWithCommas(pay), "info");
            APP.log("经过工资日，领取 $" + APP.display.numWithCommas(pay), "good");
        }

        APP.finance.statement();
    },
    updatePosition: function(dice) {
        var p = APP.players[APP.currentPlayerArrPos()];

        // 棋盘共 24 格（0-23），按 24 取模回绕
        p.position = (p.position + dice) % 24;
    },
    nextTurn: function(gameState) {
        var player = APP.players[this.currentPlayerArrPos()];

        $("#finish-instructions").hide();
        $("#finish-turn-container").hide();
        $("#ft-end-turn-btn").hide();
		$("#ft-dream-roll-btn").hide(); //--
        $("#fast-track-intro-card").hide();
        $("#fast-track-option-card").hide();
        $("#roll-info-container").hide();

        APP.display.clearBtns();
        APP.display.clearCards();
        APP.clearAmounts();

        //remove card highlight
        $("#turn-info").css("border", "2pt solid transparent");
        $("#turn-info").css("box-shadow", "0 0 2px #212121");
        $(".card-title").css("text-shadow", ".2px .2px .2px #7DCEA0");
        $(".card-title").css("color", "#4E342E");

        //hide prev assets and show current assets
        if (player.stockAssets.length >= 0) {
            var stockRowClass =
                ".stock-shares" + parseInt(APP.currentPlayerArrPos(), 10) + "-row";
            $(stockRowClass).hide();
        }
        if (player.realEstateAssets.length >= 0) {
            var rowClass =
                ".real-estate-asset" + parseInt(APP.currentPlayerArrPos(), 10) + "-row";
            $(rowClass).hide();
        }
        if (player.coinAssets.length >= 0) {
            var coinRowClass =
                ".coin-asset" + parseInt(APP.currentPlayerArrPos(), 10) + "-row";
            $(coinRowClass).hide();
        }
        
        if (player.fastTrack == false) {
            if (APP.dreamPhase.dreamPhaseOn == false) {
                $("#card-btns").show();
                $("#roll-btn").show();
                $("#menu-save-btn").show();				
            } else {
                $("#menu-save-btn").hide();
                $("#roll-btn").hide();
            }

            $("#turn-instructions").show();

            $("#roll2-btn").hide();
            $("#ftic-ok-btn").hide();

            $("#asset-table").show();
            $("#liability-table").show();
            $("#ft-statement").hide();

            if (player.fastTrackOption == true) {
                $("#ft-enter-btn").show();
            } else {
                $("#ft-enter-btn").hide();
            }
        } else {
            $("#ft-turn-instructions").show();
            $("#ft-roll-btn").show();
            $("#ft-roll2-btn").hide();
            $("#ft-enter-btn").hide();

            // fast track statement
            $("#asset-table").hide();
            $("#liability-table").hide();
            $("#ft-statement").show();
        }

        if (APP.dreamPhase.dreamPhaseOn == true) {
            $("#turn-info-box").hide();
        }

        if (APP.currentPlayer < APP.pCount) {
            APP.currentPlayer++;
        } else {
            APP.currentPlayer = 1;
        }
        player = APP.players[APP.currentPlayerArrPos()];

        if (player.stockAssets.length >= 0) {
            var stockRowId =
                ".stock-shares" + parseInt(APP.currentPlayerArrPos(), 10) + "-row";
            $(stockRowId).show();
        }
        if (player.stockAssets.length >= 0) {
            var realEstateRowClass =
                ".real-estate-asset" + parseInt(APP.currentPlayerArrPos(), 10) + "-row";
            $(realEstateRowClass).show();
        }
        if (player.coinAssets.length >= 0) {
            var coinRowClass =
                ".coin-asset" + parseInt(APP.currentPlayerArrPos(), 10) + "-row";
            $(coinRowClass).show();
        }

        document.getElementById("player-name").innerHTML = APP.players[APP.currentPlayerArrPos()]['name'];
        document.getElementById("ft-player-name").innerHTML = APP.players[APP.currentPlayerArrPos()]['name'];

        if (APP.dreamPhase.dreamPhaseOn == false && gameState !== 'continued game') {
            APP.showTurnBanner("轮到 " + player.name);
        }

        // 梦想阶段：AI 自动选梦想，并隐藏交易按钮
        if (APP.dreamPhase.dreamPhaseOn == true) {
            $("#trade-btn").hide();
            if (player.isAI) {
                setTimeout(function() {
                    if (APP.dreamPhase.dreamPhaseOn == true) {
                        $("#dream-choice-btn").click();
                    }
                }, 900);
            }
        } else {
            $("#trade-btn").show();
        }
        
        APP.turnCount++;

		$("#turn-info--").html("Turn: " + APP.turnCount);

        if (player.charityTurns === 0) {
            $("#roll2-btn").hide();
            $("#ft-roll2-btn").hide();
        } else {
            if (player.fastTrack == true) {
                $("#ft-roll2-btn").show();
            } else {
                $("#roll2-btn").show();
            }
            player.charityTurns--;
        }

        if (player.downsizedTurns != 0) {
            player.downsizedTurns--;
            // 单人模式同样跳过回合，不能因为只有一个人就免罚
            this.nextTurn();
        }
    
        if (gameState !== 'continued game'){
            if (APP.pCount == 1) {
                var player1RowId = document.getElementById("table-row-player1");
                player1RowId.style.border = "3pt grove #827717";
            } else {
                var curPlayerRowId = document.getElementById(
                    "table-row-player" + parseInt(APP.currentPlayer, 10)
                );
                var prevPlayerRowId = document.getElementById(
                    "table-row-player" + parseInt(APP.previousPlayer(), 10)
                );

                //highlight next player
                curPlayerRowId.style.border = "3pt groove #FDD835";
                prevPlayerRowId.style.border = "1pt double #F5F5F5";
            }
        }

        APP.finance.statement();
		
		APP.checkBankruptcy();
    },
    finishTurn: function() {
        // hide card
        $("#turn-instructions").hide();
        $("#cancel-btn").hide();
        $("#done-repay-btn").hide();
        $("#done-btn").hide();
        $("#offer-settlement").hide();
        $("#roll-info-container").hide();

        APP.display.clearCards();
        APP.display.clearBtns();

        // show instructions, bank options, and end turn btn
        $("#finish-turn-container").show();
        $("#finish-instructions").show();
        $("#end-turn-btn").show();
        $("#repay-borrow-btns").show();

        // remove card highlight
        $("#turn-info").css("border", "2pt solid transparent");
        $("#turn-info").css("box-shadow", "0 0 2px #212121");
        $(".card-title").css("text-shadow", ".2px .2px .2px #7DCEA0");
        $(".card-title").css("color", "#4E342E");

        var player = APP.players[APP.currentPlayerArrPos()];
        var realEstateAssets = player.realEstateAssets;
        var coinAssets = player.coinAssets;

        if (realEstateAssets.length > 0) {
            for (var i = 0; i < realEstateAssets.length; i++) {
                realEstateAssets[i].highlight = "off";
                
				var rowId = "#asset" + parseInt(i, 10) + "-row";
                
				$(rowId).click(function() {
                    return 0;
                });
            }
        }
        if (coinAssets.length > 0) {
            for (var i = 0; i < coinAssets.length; i++) {
                coinAssets[i].highlight = false;
                
				var rowId = "#asset-c" + parseInt(i, 10) + "-row";

                $(rowId).click(function() {
                    return 0;
                });
            }
        }		
		
		if (player.debt == false) {
			if (realEstateAssets.length > 0) {
				for (var i = 0; i < realEstateAssets.length; i++) {
					var rowId = "#asset" + parseInt(i, 10) + "-row";

					$(rowId).click(function() {
						return 0;
					});
				}
			}
		}

        APP.finance.statement();
    },
    getDoodad: function() {
        var player = APP.players[APP.currentPlayerArrPos()];

        //random doodad
        var obj = APP.cards.doodad;
        var keys = Object.keys(obj);
        var randDoodad = function(object) {
            return object[keys[Math.floor(keys.length * Math.random())]];
        };
        var currentDoodad = randDoodad(obj);

        //check if doodad requires children
        if (currentDoodad.child == true && player.children == 0) {
            //get new doodad if player has none
            this.getDoodad();
        } else {
            this.currentDoodad = currentDoodad;
        }
		
        //set doodad
        var doodadName = this.currentDoodad.name;		
        
		if (this.currentDoodad.amount) {
			this.currentDoodad.cost = player.cash * this.currentDoodad.amount;
		} 
		var doodadCost = this.currentDoodad.cost;
        var text = this.currentDoodad.text;

        //if boat
        if (doodadName == "New Boat!" && player.boatLoan == 0) {
            player.boatLoan = 17000;
            player.boatPayment = 340;
        } else if (doodadName == "New Boat!") {
            text = "You already own one.";
        }

        //display doodad
        document.getElementById("doodad-title").innerHTML = doodadName;
        document.getElementById("doodad-text").innerHTML = text;
    },
    getOffer: function() {
        var player = APP.players[APP.currentPlayerArrPos()];

        var obj = APP.cards.offer;
        var keys = Object.keys(obj);
        var randOffer = function(object) {
            return object[keys[Math.floor(keys.length * Math.random())]];
        };
        var currentOffer = randOffer(obj);

        this.currentOffer = currentOffer;
        this.currentOfferOffered = currentOffer.offer;

        document.getElementById("offer-title").innerHTML = currentOffer.name;
        document.getElementById("offer-description").innerHTML =
            currentOffer.description;
        document.getElementById("offer-rule1").innerHTML = currentOffer.rule1;
        document.getElementById("offer-rule2").innerHTML = currentOffer.rule2;

        //if player has the type of property in their assets show sell/appropriate button
        var offerType = APP.currentOffer.type;

        var assetArr = player.realEstateAssets;
        var coinArr = player.coinAssets;

        APP.display.renderAssetTable();

        switch (offerType) {
            case "4-plex":
            case "8-plex":
            case "duplex":
                for (var i = 0; i < assetArr.length; i++) {
                    if (assetArr[i].landType == offerType) {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "plex":
                for (var i = 0; i < assetArr.length; i++) {
                    if (assetArr[i].landType == offerType || assetArr[i].landType == "duplex" || assetArr[i].landType == "4-plex" || assetArr[i].landType == "8-plex") {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "apartment":
                for (var i = 0; i < assetArr.length; i++) {
                    if (
                        assetArr[i].landType == offerType &&
                        assetArr[i].units > APP.currentOffer.lowestUnit
                    ) {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "bed breakfast":
            case "6Br/6Ba":
            case "5Br/4Ba":
            case "10 acres":
            case "20 acres":
            case "3Br/2Ba":
            case "2Br/1Ba":
                for (var i = 0; i < assetArr.length; i++) {
                    if (assetArr[i].landType == offerType) {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "3Br/2Ba+":
                // 利率下降：持有的 3Br/2Ba 可按 原价+$50,000 卖出，先高亮供玩家选择
                for (var i = 0; i < assetArr.length; i++) {
                    if (assetArr[i].landType == "3Br/2Ba") {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "3Br/2Ba-":
                // 利率飙升：所有 3Br/2Ba 房产被银行法拍，失去对应现金流
                for (var i = assetArr.length - 1; i >= 0; i--) {
                    if (assetArr[i].landType == "3Br/2Ba") {
                        assetArr.splice(i, 1);
                    }
                }
                break;
            case "limited":
                for (var i = assetArr.length - 1; i >= 0; i--) {
                    if (assetArr[i].landType == offerType) {
                        var settlement = assetArr[i].cost * 2;
                        //highlight 						
                        $("#turn-info").css("box-shadow", ".2px .2px 3px 3px #0277BD");

                        $("#offer-settlement").show();
                        document.getElementById("offer-settlement").innerHTML =
                            "Your Settlement: $" +
                            parseInt(settlement, 10) +
                            " per partnership";
                        APP.currentSettlement = settlement;
                        APP.currentSettlementCashFlow = assetArr[i].cashFlow;
                        APP.currentSettlementId = assetArr[i].id;

                        player.cash += settlement;

                        //remove from array
                        assetArr.splice(i, 1);
                    }
                }
                break;
            case "franchise":
                //unused
                break;
            case "business":
                var businessAssetArr = player.businessAssets;
                for (var i = 0; i < businessAssetArr.length; i++) {
                    if (businessAssetArr[i].landType == offerType) {
                        var cashFlow = APP.currentOffer.cashFlow;
                        businessAssetArr[i].cashFlow += cashFlow;
                        player.assetIncome += cashFlow;
                    }
                }
                break;
            case "car wash":
                for (var i = 0; i < assetArr.length; i++) {
                    if (assetArr[i].landType == offerType) {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "widget":
                break;
            case "mall":
                for (var i = 0; i < assetArr.length; i++) {
                    if (assetArr[i].landType == offerType) {
                        assetArr[i].highlight = "on";
                    }
                }
                break;
            case "Krugerrands":
                for (var i = 0; i < coinArr.length; i++) {
                    if (coinArr[i].name == "Krugerrands") {
                        coinArr[i].highlight = true;
                    }
                }
                break;
            case "1500's Spanish":
                for (var i = 0; i < coinArr.length; i++) {
                    if (coinArr[i].name == "1500's Spanish") {
                        coinArr[i].highlight = true;
                    }
                }
                break;
            default:

                break;
        }
    },
    getSettlement: function(row, debt) {
        var player = APP.players[APP.currentPlayerArrPos()];
        var currentId = row;

        // 从行 id（如 asset12-row）中提取资产下标
        var index = Number(String(currentId).replace(/\D/g, ""));

        this.currentSettlementIndex = index;

        if (debt === true) {
            var bankruptcySettlement = player.realEstateAssets[index].downPayment / 2;
			
            APP.currentSettlement = bankruptcySettlement;
            APP.currentSettlementCashFlow = player.realEstateAssets[index].cashFlow;
            APP.currentSettlementId = player.realEstateAssets[index].id;
			
			$("#roll-btn").hide();
			
            $("#confirm-settlement-btn").show();
            $("#br-settlement-text").show();
            $("#br-settlement-offer").html(parseInt(bankruptcySettlement, 10));
			
        } else {
            switch (APP.currentOffer.type) {
                case "4-plex":
                case "8-plex":
                case "duplex":
                case "plex":
                    APP.currentSettlement =
                        player.realEstateAssets[index].units * APP.currentOffer.offerPerUnit -
                        player.realEstateAssets[index].mortgage;
                    APP.currentSettlementCashFlow = player.realEstateAssets[index].cashFlow;
                    break;
                case "apartment":
                    APP.currentSettlement =
                        player.realEstateAssets[index].units * APP.currentOffer.offerPerUnit -
                        player.realEstateAssets[index].mortgage;
                    APP.currentSettlementCashFlow = player.realEstateAssets[index].cashFlow;
                    break;
                case "3Br/2Ba+":
                    APP.currentSettlement =
                        player.realEstateAssets[index].cost +
                        APP.currentOffer.valueIncrease -
                        player.realEstateAssets[index].mortgage;
                    APP.currentSettlementCashFlow = player.realEstateAssets[index].cashFlow;
                    break;
                default:
                    APP.currentSettlement = APP.currentOfferOffered - player.realEstateAssets[index].mortgage;
                    APP.currentSettlementCashFlow = player.realEstateAssets[index].cashFlow;
                    break;
            }

            $("#offer-card").hide();
            $("#done-btn").hide();

            $("#settlement-card").show();
            $("#confirm-settlement-btn").show();
            $("#show-offer-btn").show();
            $("#settlement-offer").html(APP.display.numWithCommas(APP.currentSettlement));
        }
    },
    smallDeal: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        
		//get random deal
        var obj = APP.cards.smallDeal;
        var keys = Object.keys(obj);
        var randDeal = function(object) {
            return object[keys[Math.floor(keys.length * Math.random())]];
        };
        const currentDeal = randDeal(obj);
        var dealType;

		if (!currentDeal) {
            dealType = "none";
        } else {
			this.currentDeal = currentDeal;
			dealType = currentDeal.type;
		}
		
        $("#opp-card").hide();
        $("#small-deal-btn").hide();
        $("#big-deal-btn").hide();
        $("#sell-shares-form").hide();
		
		APP.display.showCurrentDeal();
    },
    bigDeal: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var obj = APP.cards.bigDeal;
        var keys = Object.keys(obj);
        var randDeal = function(object) {
            return object[keys[Math.floor(keys.length * Math.random())]];
        };
        var currentDeal = randDeal(obj);
        var dealType;

        if (!currentDeal) {
            dealType = "none";
        } else {
            dealType = currentDeal.type;
            this.currentDeal = currentDeal;
        }

        $("#opp-card").hide();
        $("#small-deal-btn").hide();
        $("#big-deal-btn").hide();
		
		APP.display.showCurrentDeal();
    },
    clearAmounts: function() {
        APP.finance.loanAmount = 1000;
        APP.finance.mortgagePrepay = false;

        delete APP.currentDeal;
        delete APP.currentDoodad;

        delete APP.currentOffer;
        delete APP.currentSettlement;
        delete APP.currentSettlementId;
        delete APP.currentOfferOffered;

        document.getElementById("loan-amt-input").value = 1000;
        document.getElementById("loan-amt-input2").value = 1000;
        document.getElementById("share-amt-input").value = 1;
        document.getElementById("share-amt-input-sell").value = 1;
    },
    ownedShares: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var arr = player.stockAssets;
        //var stockId = APP.currentDeal.id;
        var stockSymbol = APP.currentDeal.symbol;
        var shares = 0;

        if (arr.length > 0) {
            for (var i = 0; i < arr.length; i++) {
                if (arr[i].symbol == stockSymbol) {
                    shares += Number(arr[i].shares);
                }
            }
            return shares;
        } else {
            return 0;
        }
    },
    checkBankruptcy: function(amountOwed) {
        var player = APP.players[APP.currentPlayerArrPos()];
        var propertyAssets = player.realEstateAssets;
        var businessAssets = player.businessAssets;
        var coinAssets = player.coinAssets;
        var stockAssets = player.stockAssets;

        if (player.payday < 0) {
            player.loanApproval = false;
        } else {
			player.loanApproval = true;
		}
		
		/*	triggered by
			- finance statement
			
			triggered when
			- when player owes money
				- pay for doodad 
				- pay day
			
			what happens
			- bankruptcy card
			- sell assets
		*/
				
        if (player.payday < 0 && player.cash < 0) {
			// payday 与 cash 同时为负才算资不抵债
			player.debt = true;
			
            //clear cards
            APP.display.clearCards();
            APP.display.clearBtns();

            // if the player has no assets to sell they lose the game, else allow selling assets at half the downpayment
            
		/*if ((player.realEstateAssets.length && 
					player.businessAssets.length && 
					player.coinAssets.length && 
					player.stockAssets.length
				) ^ includes selling all assets for bankruptcy*/ 
				
			if (player.realEstateAssets.length < 1) {
				player.debtSale = false;
				
                $("#bankrupt-game-over-card").show();
                $("#bankrupt-card").hide();
				$("#roll-btn").hide();
				$("#roll2-btn").hide();
                // continue button
				
				APP.finance.statement();
            } else if(player.realEstateAssets.length > 0){
				//if player has assets	
				player.debtSale = true;
				
                $("#bankrupt-card").show();
                $("#br-cash-flow").html(String(APP.display.numWithCommas(player.cash)));
                $("#br-settlement-text").hide();
				$("#roll-btn").hide();
				$("#roll2-btn").hide();
				
				APP.finance.statement();				
            }
        } else if (player.payday >= 0 || player.cash >= 0) {
			player.debt = false;
			
			if(APP.currentDeal == true) {
				$("#return-to-card-btn").show();
			}
		} else {
			player.debt = false;
		}
	}
};

APP.finance = {
    statement: function() {
        // get current player
        var player = APP.players[APP.currentPlayerArrPos()];

        // Income
        document.getElementById("player-job-income").innerHTML = APP.display.numWithCommas(player.jobTitle[0]);
        document.getElementById("player-salary-income").innerHTML = APP.display.numWithCommas(player.jobTitle[1]);

        // Expenses
        APP.finance.getTaxes();
        document.getElementById("expenses-taxes").innerHTML = APP.display.numWithCommas(player.jobTitle[3]);
        document.getElementById("expenses-mortgage").innerHTML = APP.display.numWithCommas(player.jobTitle[4]);
        document.getElementById("expenses-car").innerHTML = APP.display.numWithCommas(player.jobTitle[5]);
        document.getElementById("expenses-credit").innerHTML = APP.display.numWithCommas(player.jobTitle[6]);
        document.getElementById("expenses-retail").innerHTML = APP.display.numWithCommas(player.jobTitle[7]);
        document.getElementById("expenses-other").innerHTML = APP.display.numWithCommas(player.jobTitle[8]);
        this.loanPayment(APP.currentPlayerArrPos());
        document.getElementById("child-count").innerHTML = player.children;
        document.getElementById("expenses-loans").innerHTML = APP.display.numWithCommas(player.loanPayment);

        if (player.boatLoan > 0) {
            $("#exp-boat-row").show();
            document.getElementById("expenses-boatloan").innerHTML = APP.display.numWithCommas(player.boatPayment);
        } else {
            $("#exp-boat-row").hide();
        }
        if (player.insurance > 0) {
            $("#exp-insurance-row").show();
            document.getElementById("expenses-insurance").innerHTML = APP.display.numWithCommas(player.insurance);
        } else {
            $("#exp-insurance-row").hide();
        }

        // Summary
        if (APP.players[APP.currentPlayerArrPos()].hasInsurance == true) {
            this.getInsurance(APP.currentPlayerArrPos());
        }
        this.getExpenses(APP.currentPlayerArrPos());
        this.getIncome(APP.currentPlayerArrPos());
        this.getPayday(APP.currentPlayerArrPos());

        // Show amount needed to win if player is in the fast track
        if (player.fastTrack == true) {
            //hide total expenses and show winpay amount
            $("#total-expenses-header").hide();
            $("#win-pay-header").show();
            document.getElementById("summary-win-bar").innerHTML = APP.display.numWithCommas(player.winPay);
            document.getElementById("bar-passive-income").innerHTML = APP.display.numWithCommas(player.cashFlowDay);
        } else {
            $("#total-expenses-header").show();
            $("#win-pay-header").hide();
            //show total expenses
            document.getElementById("summary-total-expenses").innerHTML = APP.display.numWithCommas(player.totalExpenses);
            document.getElementById("summary-total-expenses-bar").innerHTML = APP.display.numWithCommas(player.totalExpenses);
            document.getElementById("bar-passive-income").innerHTML = APP.display.numWithCommas(player.passiveIncome);
        }

        // summary totals
        document.getElementById("summary-cash").innerHTML = APP.display.numWithCommas(Math.round(player.cash));
        document.getElementById("summary-total-income").innerHTML = APP.display.numWithCommas(player.totalIncome);
        document.getElementById("summary-payday").innerHTML = APP.display.numWithCommas(player.payday);

        // get asset table
        APP.display.renderStockTable();
        APP.display.renderAssetTable();

        // get liabilities table
        APP.display.renderLiabilitiesTable();

        // amount needed for fast track progress bar 
        this.progressBar();

        // 被动收入 >= 总支出时获得进入快车道的资格（用数据判断，不依赖进度条 DOM）
        var canEnterFastTrack =
            player.fastTrack == false &&
            player.totalExpenses > 0 &&
            player.passiveIncome >= player.totalExpenses;

        if (canEnterFastTrack) {
            if (player.fastTrackOption == false) {
                player.fastTrackOption = true;

                APP.display.clearCards();
                APP.display.clearBtns();

                $("#fast-track-intro-card").show();

                $("#turn-instructions").hide();
                $("#finish-instructions").hide();
                $("#ft-turn-instructions").hide();
                $("#roll-btn").hide();
                $("#end-turn-btn").hide();
                $("#fast-track-option-card").hide();

                document.getElementById("ftic-player-name").innerHTML = APP.name(APP.currentPlayer);
                document.getElementById("ftic-player-name-intro").innerHTML = APP.name(APP.currentPlayer);
                $("#ftic-ok-btn").show();
                $("#ft-enter-btn").show();
            }
        }

        //Check for Fast Track
        if (player.fastTrack == true) {
            APP.display.renderFtAssets();
            $("#income-table").hide();
            $("#liability-table").hide();
            $("#sum-total-expense-row").hide();
            $("#sum-total-income-row").hide();
            $("#asset-statement").css("width", "90%");

            console.log("cashflow day: " + player.cashFlowDay + ", winpay: " + player.winPay);

            if (player.cashFlowDay >= player.winPay) {
				FASTTRACK.winGame();
            }
        } else {
            $("#sum-total-expense-row").show();
            $("#sum-total-income-row").show();
            $("#income-table").show();
            $("#liability-table").show();

            if (player.realEstateAssets.length >= 5) {
                $("#income-table").css("height", "14%");
                $("#asset-stock-body").css("height", "300px");
            } else {
                $("#income-table").css("height", "10%");
                $("#asset-stock-body").css("height", "16%");
            }

            $("#asset-statement").css("width", "98%");
        }		
    },
    progressBar: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var expenseBarEle = document.getElementById("income-expense-bar");
        var expenses = this.getExpenses(APP.currentPlayerArrPos());
        var width;

        if (player.fastTrack == true) {
            width = 100 * (player.cashFlowDay / player.winPay);

            if (width > 100) {
                expenseBarEle.style.width = "100%";
            } else {
                expenseBarEle.style.width = Math.round(width) + "%";
            }
        } else {
            width = 100 * (player.passiveIncome / expenses);

            if (width > 100) {
                expenseBarEle.style.width = "100%";
            } else {
                expenseBarEle.style.width = Math.round(width) + "%";
            }
        }

        if (width > 100) {
            expenseBarEle.style.width = "100%";
        } else {
            expenseBarEle.style.width = Math.round(width) + "%";
        }
    },
    getIncome: function(currentPlayer) {
        var player = APP.players[currentPlayer];
        var salary = player.jobTitle[1];
        var dividends = 0;
        var assetIncome = 0;
        var fastTrackIncome = 0;

        var stockArr = player.stockAssets;
        var realEstateArr = player.realEstateAssets;
        var businessArr = player.businessAssets;
        var ftArr = player.fastTrackAssets;

        // get income from stocks, assets and businesses
        for (var i = 0; i < stockArr.length; i++) {
            if (stockArr[i].type == "Preferred Stock" || stockArr[i].type == "Certificate of Deposit") {
                var stockReturn = stockArr[i].shares * stockArr[i].dividend;

                dividends += stockReturn;
            }
        }
        for (var i = 0; i < realEstateArr.length; i++) {
            if (realEstateArr[i].cashFlow) {
                assetIncome += realEstateArr[i].cashFlow;
            }
        }
        for (var i = 0; i < businessArr.length; i++) {
            if (businessArr[i].cashFlow) {
                assetIncome += businessArr[i].cashFlow;
            }
        }
        for (var i = 0; i < ftArr.length; i++) {
            if (ftArr[i].cashFlow) {
                fastTrackIncome += ftArr[i].cashFlow;
            }
        }

        // get total income
        if (player.fastTrack == false) {
            player.totalIncome = salary + /*player.assetIncome +*/ assetIncome + dividends;
            player.passiveIncome = assetIncome + dividends;
        } else {
            // 快车道：cashFlowDay 已包含全部资产现金流，不再重复叠加
            player.totalIncome = player.cashFlowDay;
            player.fastTrackIncome = player.cashFlowDay;
        }

        return player.totalIncome;
    },
    getExpenses: function(currentPlayer) {
        //total expenses = liabilities + bills
        var player = APP.players[currentPlayer];

        var taxes = APP.players[currentPlayer].jobTitle[3];
        var mortgage = APP.players[currentPlayer].jobTitle[4];
        var car = APP.players[currentPlayer].jobTitle[5];
        var credit = APP.players[currentPlayer].jobTitle[6];
        var retail = APP.players[currentPlayer].jobTitle[7];
        var other = APP.players[currentPlayer].jobTitle[8];
        var children = player.childExpense;
        var loanPayment = player.loanPayment;
        var boatPayment = player.boatPayment;
        var insurance = player.insurance;

        if (player.hasInsurance == true) {
            this.getInsurance(currentPlayer);
        }

        if (player.fastTrack == false) {
            player.totalExpenses =
                taxes +
                mortgage +
                car +
                credit +
                retail +
                other +
                children +
                loanPayment +
                boatPayment +
                insurance;
        } else {
            player.totalExpenses = 0; 
        }

        return player.totalExpenses;
    },
    getPayday: function(currentPlayer) {
        var player = APP.players[currentPlayer];
        var income = this.getIncome(currentPlayer);
        var expenses = this.getExpenses(currentPlayer);
        var pay = income - expenses;
        if (player.fastTrack == false) {
            player.payday = pay;
        } else {
            // 快车道月现金流 = 当前现金流日（income 已是 cashFlowDay）
            player.payday = player.cashFlowDay;
        }
    },
    getTaxes: function() {
        // 与桌游一致：税额是职业卡上的固定支出，不随额外收入浮动
        var player = APP.players[APP.currentPlayerArrPos()];
        return player.jobTitle[3];
    },
    getInsurance: function(player) {
        //player income 
        var curPlayer = APP.players[player];
        var income = this.getIncome(player);

        //pay a base 8% and 1% for every dependent
        if (curPlayer.children > 0){
            curPlayer.insurance = Math.round(income * (0.08 + (0.01 * APP.players[player].children)));

        } else {
            curPlayer.insurance = Math.round(income * (0.08));

        }
        
        return curPlayer.insurance;
    },
	payDoodad: function() {
        var player = APP.players[APP.currentPlayerArrPos()];

        if (APP.currentDoodad.cost <= player.cash) {
            player.cash -= APP.currentDoodad.cost;
            APP.toast("支出：" + APP.currentDoodad.name + " -$" + APP.display.numWithCommas(APP.currentDoodad.cost), "warn");
            APP.log("支出 " + APP.currentDoodad.name + " $" + APP.display.numWithCommas(APP.currentDoodad.cost), "bad");
            APP.finishTurn();
        } else {
            this.loanOffer(APP.currentDoodad.cost);
        }
    },
    payDownsize: function() {
        //show liability card
        var player = APP.players[APP.currentPlayerArrPos()];
        var boardPosition = player.position;
        var downsizedAmount = player.totalExpenses;

        if (player.hasInsurance == true) {
            APP.finishTurn();
        } else {
            if (player.cash < downsizedAmount) {
                this.loanOffer(downsizedAmount);
            } else {
                player.cash -= downsizedAmount;
                player.downsizedTurns += 3;
                APP.toast("失业！支付一个月总支出 $" + APP.display.numWithCommas(downsizedAmount) + "，停 3 回合", "warn");
                APP.log("失业，支付 $" + APP.display.numWithCommas(downsizedAmount) + "，停 3 回合", "bad");
                APP.finishTurn();
            }
        }
    },
    payPropertyDamage: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var cost = APP.currentDeal.cost;

        if (player.cash < cost) {
            this.loanOffer(cost);
        } else {
            player.cash -= cost;
            APP.finishTurn();
        }
    },
    donate: function() {
        var dPlayer = APP.players[APP.currentPlayerArrPos()];
        var donation = dPlayer.totalIncome * 0.1;

        if (dPlayer.cash >= donation) {
            dPlayer.cash = dPlayer.cash - donation;
            dPlayer.charityTurns += 3;
            APP.toast("慈善捐款 $" + APP.display.numWithCommas(donation) + "，接下来 3 回合可掷 2 颗骰子", "info");
            APP.log("慈善捐款 $" + APP.display.numWithCommas(donation), "good");
            if (dPlayer.fastTrack == true) {
                FASTTRACK.finishTurn();
            } else {
                APP.finishTurn();
            }
        } else {
            $("#charity-donate-btn").hide();
            $("#charity-card").hide();
            $("#pass-btn").hide();
            $("#cannot-afford-card").show();
            $("#done-repay-btn").show();
        }
    },
    increaseLoan: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var value1 = parseInt(document.getElementById("loan-amt-input").value, 10);
        var value2 = parseInt(document.getElementById("loan-amt-input2").value, 10);
		var loan = parseInt(document.getElementById("loan-amt-input2").value, 10);
		
        //value1 = isNaN(value1) ? 0 : value1;
        value1 += 1000;
        document.getElementById("loan-amt-input").value = value1;
		
		if (loan < player.loans){
			
			//value2 = isNaN(value2) ? 0 : value2;
			
			if (value2 + 1000 > player.cash) {				
				value2 += 0;
			} else {
				value2 += 1000;
			}
			document.getElementById("loan-amt-input2").value = value2;	
		}
    },
    decreaseLoan: function() {
        var value = parseInt(document.getElementById("loan-amt-input").value, 10);

        value = isNaN(value) ? 0 : value;
        if (value > 1000) {
            value -= 1000;
        } else {
            value = 1000;
        }
        document.getElementById("loan-amt-input").value = value;

        var value2 = parseInt(document.getElementById("loan-amt-input2").value, 10);
        value2 = isNaN(value2) ? 0 : value2;
        if (value2 > 1000) {
            value2 -= 1000;
        } else {
            value2 = 0;
        }
        document.getElementById("loan-amt-input2").value = value2;
    },
    takeOutLoan: function() {
        var loan = parseInt(document.getElementById("loan-amt-input").value, 10);
        var player = APP.players[APP.currentPlayerArrPos()];
        loan = isNaN(loan) ? 0 : loan;

        player.loans += loan;
        player.cash += loan;

        APP.toast("向银行借款 $" + APP.display.numWithCommas(loan) + "（月供 $" + APP.display.numWithCommas(loan * 0.1) + "）", "info");
        APP.log("借款 $" + APP.display.numWithCommas(loan), "");

        APP.finishTurn();
    },
    repayLoan: function() {
        var loan = parseInt(document.getElementById("loan-amt-input2").value, 10);
        var player = APP.players[APP.currentPlayerArrPos()];
        loan = isNaN(loan) ? 0 : loan;
		
		//if player can afford load
        if (player.loanId == "liability-mortgage") {
            player.cash -= loan;
            player.jobTitle[9] -= loan;

            if (player.jobTitle[9] <= 0) {
                player.jobTitle[4] = 0;
                player.jobTitle[9] = 0;
            }
        } else if (player.loanId == "liability-boat") {
            player.cash -= loan;
            player.boatLoan -= loan;

            if (player.boatLoan <= 0) {
                player.boatLoan = 0;
                player.boatPayment = 0;
            }
        } else {
            player.loans -= loan;
            player.cash -= loan;
        }

        $("#confirm-pay-btn").hide();
        APP.display.highlightLiabilities(2);
    },
    loanPayment: function(currentPlayer) {
        var player = APP.players[currentPlayer];
        var loanPayment = player.loans * 0.1;		
        player.loanPayment = loanPayment;
        return loanPayment;
    },
    pay: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var loanId = player.loanId;
		
        switch (loanId) {
            case "liability-mortgage":
                if (this.mortgagePrepay == true) {
                    $("#cancel-btn").hide();
                    $("#pay-confirm-card").hide();
                    $("#confirm-pay-btn").hide();

                    $("#done-repay-btn").show();
                    $("#repay-card").show();

                    this.repayLoan();
                    APP.finishTurn();

                    document.getElementById("loan-amt-input2").value = 1000;
                } else if (player.cash < player.jobTitle[9]) {
                    $("#confirm-pay-btn").hide();
					$("#pay-loan-confirmation").html("Not enough funds");
                } else {
                    player.cash -= player.jobTitle[9];
                    player.jobTitle[4] = 0;
                    player.jobTitle[9] = 0;

                    $("#cancel-btn").hide();
                    $("#pay-confirm-card").hide();
                    $("#confirm-pay-btn").hide();

                    $("#done-repay-btn").show();
                    $("#repay-card").show();
                }
                break;
            case "liability-car":
                if (player.cash < player.jobTitle[10]) {
                    $("#confirm-pay-btn").hide();
					$("#pay-loan-confirmation").html("Not enough funds");
                } else {
                    player.cash -= player.jobTitle[10];
                    player.jobTitle[5] = 0;
                    player.jobTitle[10] = 0;

                    $("#pay-confirm-card").hide();
                    $("#confirm-pay-btn").hide();
                    $("#cancel-btn").hide();

                    $("#done-repay-btn").show();
                    $("#repay-card").show();
                }
                break;
            case "liability-credit":
                if (player.cash < player.jobTitle[11]) {
                    $("#confirm-pay-btn").hide();
					$("#pay-loan-confirmation").html("Not enough funds");
                } else {
                    player.cash -= player.jobTitle[11];
                    player.jobTitle[6] = 0;
                    player.jobTitle[11] = 0;

                    $("#repay-card").show();
                    $("#done-repay-btn").show();

                    $("#confirm-pay-btn").hide();
                    $("#cancel-btn").hide();
                    $("#pay-confirm-card").hide();
                }
                break;
            case "liability-retail":
                if (player.cash < player.jobTitle[12]) {
                    $("#confirm-pay-btn").hide();
					$("#pay-loan-confirmation").html("Not enough funds");
                } else {
                    player.cash -= 1000;
                    player.jobTitle[7] = 0;
                    player.jobTitle[12] = 0;

                    $("#repay-card").show();
                    $("#done-repay-btn").show();

                    $("#cancel-btn").hide();
                    $("#pay-confirm-card").hide();
                    $("#repay-loan-card").hide();
                    $("#confirm-pay-btn").hide();
                }
                break;
            case "liability-loans":
                var loanAmt = document.getElementById("loan-amt-input2").value;
                if (player.cash < loanAmt) {
                    $("#confirm-pay-btn").hide();
					$("#pay-loan-confirmation").html("Not enough funds");
                } else if (loanAmt == 0) {
					$("#repay-card").hide();
                    $("#pay-confirm-card").hide();
                    $("#confirm-pay-btn").hide();
					
					$("#done-repay-btn").show();
					$("#repay-card").show();
				
				} else {
                    this.repayLoan();
                    APP.finishTurn();
                }
                document.getElementById("loan-amt-input2").value = 1000;
                break;
            case "liability-boat":
                $("#cancel-btn").hide();
                $("#pay-confirm-card").hide();
                $("#confirm-pay-btn").hide();

                $("#done-repay-btn").show();
                $("#repay-card").show();

                this.repayLoan();
                APP.finishTurn();

                document.getElementById("loan-amt-input2").value = 1000;
                break;
            default:
                APP.finishTurn();
                break;
        }
        APP.finance.statement();
    },
    buyStock: function() {
        var player = APP.players[APP.currentPlayerArrPos()];

        APP.currentDeal.shares = 0;
        APP.currentDeal.shares += Number(
            document.getElementById("share-amt-input").value
        );

        const stockObj = JSON.parse(JSON.stringify(APP.currentDeal));

        stockObj.selected = false;

        var shares = Number(stockObj.shares);
        var price = Number(stockObj.price);
        var cost = price * shares;
        var stockId = stockObj.id;
        var arr = player.stockAssets;
        var index = arr.findIndex(x => x.id == stockId);

        if (cost <= player.cash) {
            player.cash -= cost;

            if (index == -1) {
                arr.push(stockObj);
            } else {
                arr[index].shares += shares;
            }

            $("#show-stock-form-btn").show();
            $("#show-stock-sell-form-btn").show();
            $("#buy-shares-form").hide();
            $("#buy-stock-btn").hide();
            $("#done-buy-sell-btn").hide();
            $("#done-btn").show();

            APP.toast("买入 " + shares + " 股 " + stockObj.symbol + "，花费 $" + APP.display.numWithCommas(cost), "info");
            APP.log("买入 " + shares + " 股 " + stockObj.symbol + "，花费 $" + APP.display.numWithCommas(cost), "good");
        } else {
            $("#show-stock-form-btn").hide();
            $("#show-stock-sell-form-btn").hide();
            $("#buy-stock-btn").hide();
            $("#done-btn").hide();
            $("#done-buy-sell-btn").hide();

            this.loanOffer(cost);
        }

        if (APP.currentDeal ==true && APP.ownedShares() > 0) {
            $("#show-stock-sell-form-btn").show();
        }
        document.getElementById(
            "deal-stock-shares-owned"
        ).innerHTML = APP.ownedShares();

        APP.finance.statement();
    },
    sellStock: function() {
        //--
        var player = APP.players[APP.currentPlayerArrPos()];
        var arr = player.stockAssets;

        APP.currentDeal.shares = 0;
        APP.currentDeal.shares += Number(
            document.getElementById("share-amt-input-sell").value
        );

        let sellStockObj = JSON.parse(JSON.stringify(APP.currentDeal));

        var shares = Number(sellStockObj.shares);
        var price = Number(sellStockObj.price);
        var index;

        for (var i = 0; i < arr.length; i++) {
            if (arr[i].selected === true) {
                index = i;
            }
        }

        // 没有选中可卖股票时直接返回，避免崩溃
        if (index === undefined) {
            return;
        }

        // 不能卖出超过持仓的股数
        if (isNaN(shares) || shares < 1) {
            shares = 1;
        }
        if (shares > arr[index].shares) {
            shares = arr[index].shares;
        }
        document.getElementById("share-amt-input-sell").value = shares;

        var re = price * shares;

        player.cash += re;
        arr[index].shares -= shares;

        APP.toast("卖出 " + shares + " 股，入账 $" + APP.display.numWithCommas(re), "info");
        APP.log("卖出 " + shares + " 股，入账 $" + APP.display.numWithCommas(re), "good");

        document.getElementById(
            "deal-stock-shares-owned"
        ).innerHTML = APP.ownedShares();

        $("#show-stock-form-btn").show();
        $("#show-stock-sell-form-btn").show();
        $("#sell-shares-form").hide();
        $("#sell-stock-btn").hide();
        $("#done-buy-sell-btn").hide();
        $("#done-btn").show();

        if (arr[index].shares === 0) {
            arr.splice(index, 1);
            if (arr.length === 0) {
                $("#show-stock-sell-form-btn").hide();
            }
        }
        for (var j = 0; j < arr.length; j++) {
            if (arr[j].highlight === "on") {
                arr[j].highlight = "off";
            }
            if (arr[j].selected === true) {
                arr[j].selected = false;
            }
        }
        APP.finance.statement();
    },
    stockSplit: function(type) {
        var player = APP.players[APP.currentPlayerArrPos()];
        var arr = player.stockAssets;
        var stockSymbol = APP.currentDeal.symbol;

        for (var i = 0; i < arr.length; i++) {
            var shares = arr[i].shares;
            if (arr[i].symbol == stockSymbol) {
                if (type == "split") {
                    arr[i].shares = shares * 2;
                    $("#turn-info").css("box-shadow", ".2px .2px 3px 3px #43A047");
                } else if (type == "reverse") {
                    arr[i].shares = shares / 2;
                    $("#turn-info").css("box-shadow", ".2px .2px 3px 3px#D32F2F");
                }
            }
        }
    },
    buyRealEstate: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var downPayment = APP.currentDeal.downPayment;
        var arr = player.realEstateAssets;

        if (downPayment <= player.cash) {
            player.cash -= downPayment;

            APP.currentDeal.id = this.newId();

            arr.push(JSON.parse(JSON.stringify(APP.currentDeal)));

            APP.toast("买入房产：" + (APP.currentDeal.tag || APP.currentDeal.name) + "，月现金流 +$" + APP.display.numWithCommas(APP.currentDeal.cashFlow || 0), "info");
            APP.log("买入 " + (APP.currentDeal.name || APP.currentDeal.tag) + "，首付 $" + APP.display.numWithCommas(downPayment), "good");

            APP.finishTurn();
        } else if (downPayment > player.cash) {
            this.loanOffer(downPayment);
        }
    },
    buyCoin: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var cost = APP.currentDeal.cost;
        var name = APP.currentDeal.name;
        var arr = player.coinAssets;
        var index = arr.findIndex(x => x.name == name);

        // if player can afford coin, buy. if not offer loan
        if (cost <= player.cash) {
            player.cash -= cost;
            //check if player already owns coins
            if (index in arr) {
                if (cost == 500) {
                    arr[index].amount += 1;
                } else if (cost == 3000) {
                    arr[index].amount += 10;
                }
            } else {
                arr.push(JSON.parse(JSON.stringify(APP.currentDeal)));
            }

            APP.toast("买入金币：" + name, "info");
            APP.log("买入 " + name + "，花费 $" + APP.display.numWithCommas(cost), "good");

            APP.finishTurn();
        } else {
            this.loanOffer(cost);
        }
    },
    buyBusiness: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var downPayment = APP.currentDeal.downPayment;
        var arr = player.businessAssets;
        var businessAsset = JSON.parse(JSON.stringify(APP.currentDeal));

        if (downPayment <= player.cash) {
            player.cash -= downPayment;

            var type = businessAsset.businessType;
            var tag = APP.currentDeal.landType;
            var idNum = Math.random() * (9999999 - 1000000) + 1000000;
            var newId = tag + idNum;
            businessAsset.id = newId;

            arr.push(businessAsset);

            APP.toast("买入企业：" + (businessAsset.tag || businessAsset.name), "info");
            APP.log("买入企业 " + (businessAsset.name || businessAsset.tag) + "，首付 $" + APP.display.numWithCommas(downPayment), "good");

            APP.finishTurn();
        } else {
            this.loanOffer(downPayment);
        }
    },
    sellAsset: function() {
        //Settlement = Sales Price – RE Mortgage
        var player = APP.players[APP.currentPlayerArrPos()];
        var assetArr = player.realEstateAssets;
        var coinArr = player.coinAssets;

        if (player.debt == true) {
            player.cash += APP.currentSettlement;
            player.assetIncome -= APP.currentSettlementCashFlow;
			
            assetArr.splice(APP.currentSettlementIndex, 1);

            APP.toast("变卖资产，入账 $" + APP.display.numWithCommas(APP.currentSettlement), "info");
            APP.log("变卖资产抵债，入账 $" + APP.display.numWithCommas(APP.currentSettlement), "good");

            $("#confirm-settlement-btn").hide();
			
			//if player cash is high enough to pay for doodad 
			if (APP.currentDoodad) {
				if (APP.currentDoodad.cost < player.cash) {
					$("#return-to-card-btn").show();
				}
			}
			
			//if downsize
			if (player.position == 19){
				if (APP.finance.getIncome(APP.currentPlayerArrPos()) < player.cash) {
					$("#return-to-card-btn").show();
				}
			} else {	
			//if payday or any spot not an opp space
				if (0 < player.cash){
					$("#return-to-card-btn").show();	
				}
			}
        } else {
            $("#confirm-settlement-btn").hide();
            $("#settlement-card").hide();
            $("#show-offer-btn").hide();

            if (APP.currentOffer.type && (APP.currentOffer.type == "Krugerrands" || APP.currentOffer.type == "1500's Spanish")) {
                var index = APP.currentSettlementIndex;

                player.cash += APP.settlementOffer;

                if (index !== undefined && coinArr[index]) {
                    coinArr.splice(index, 1);
                }

                APP.toast("卖出金币，入账 $" + APP.display.numWithCommas(APP.settlementOffer), "info");
                APP.log("卖出金币，入账 $" + APP.display.numWithCommas(APP.settlementOffer), "good");
            } else

            /*if (APP.currentOffer.type == ("4-plex" || "8-plex"
            || "duplex" || "plex" || "apartment" || "bed breakfast" || "10 acres" || "20 acres" || "3Br/2Ba" || "2Br/1Ba"))*/
            {
                player.cash += APP.currentSettlement;
                player.assetIncome -= APP.currentSettlementCashFlow;

                assetArr.splice(APP.currentSettlementIndex, 1);

                APP.toast("卖出房产，入账 $" + APP.display.numWithCommas(APP.currentSettlement), "info");
                APP.log("卖出房产，入账 $" + APP.display.numWithCommas(APP.currentSettlement), "good");
            }
			
			if (APP.currentOffer) {
                $("#offer-card").show();
            }   
        }
	
        if (player.debt == false) {
		   $("#done-btn").show();
		}   

        APP.finance.statement();
    },
	loanAmount: 1000,
    loanOffer: function(cost) {
        var player = APP.players[APP.currentPlayerArrPos()];
        const amountToCover = cost;
        this.roundLoan(amountToCover);
        const loan = this.loanAmount;

        APP.display.clearCards();
        APP.display.clearBtns();

        $("#ft-enter-btn").hide();
		
		//update to check if player has income for loan 

		player.loanApproval = true;

		$("#cannot-afford-loan-card").show();
		$("#borrow-offer-loan-btn").show();
		$("#loan-offered-text").show();

		//remove card title color
		if (player.position === 0) {
			$(".card-title").css("color", "#4E342E");
		}

		document.getElementById("loan-offer").innerHTML = loan;
		document.getElementById("loan-offer-monthly-payment").innerHTML =
			loan * 0.1;

		if ([1, 9, 17].indexOf(player.position) > -1) {
			$("#no-loan-btn").hide();
		} else {
			$("#no-loan-btn").show();
		}

		if (player.position === 19) {
			$("#no-loan-btn").hide();
		}
		
		//--temp
		if (APP.currentDeal == true && APP.ownedShares() == 0) {
			$("#show-stock-sell-form-btn").hide();
			$("#done-btn").show();
		}
		
		APP.finance.statement();
    },
    roundLoan: function(cost) {
        var player = APP.players[APP.currentPlayerArrPos()];
        var val = cost - player.cash;
		
        if (val < 1000) {
            this.loanAmount = 1000;
        } else {
			this.loanAmount = Math.ceil(val/1000)*1000;
        }
    },
    getLoan: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var boardPosition = player.position;
        var downsizedAmount = player.totalExpenses;

        player.loans += this.loanAmount;
        player.cash += this.loanAmount;

        $("#cannot-afford-loan-card").hide();
        $("#borrow-offer-loan-btn").hide();
        $("#no-loan-btn").hide();
		
		APP.display.returnToCard();
    },
    noLoan: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        var boardPosition = player.position;
        var downsizedAmount = player.totalExpenses;

        $("#cannot-afford-loan-card").hide();
        $("#borrow-offer-loan-btn").hide();
        $("#no-loan-btn").hide();
		
        //return to card
		APP.display.returnToCard();
	},
	mortgagePrepay: false,
	newId: function() {
        return Math.round(Math.random() * (9999999 - 1000000) + 1000000);
    }
};

APP.loadCard = function(boardPosition) {
    var playerObj = APP.players[APP.currentPlayerArrPos()];
    //hide turn instructions
    $("#turn-instructions").hide();
    $("#ft-turn-instructions").hide();
    $("#repay-borrow-btns").hide();
    $("#roll-btn").hide();
    $("#roll2-btn").hide();
    $("#ft-roll-btn").hide();
    $("#ft-roll2-btn").hide();
    $("#end-turn-btn").hide();
    $("#ft-end-turn-btn").hide();
    $("#confirm-pay-btn").hide();
    $("#ft-enter-btn").hide();
    $("#fast-track-intro-card").hide();

    if (playerObj.fastTrack == true) {
        var currentSquare = "square" + String(boardPosition);
        var doodadTitle = document.getElementById("ft-doodad-title");
        var doodadText = document.getElementById("ft-doodad-text");
		
        // show fast track finance statement
        switch (boardPosition) {
            // Doodad spaces
            case 1:
                $("#ft-doodad-card").show();
                $("#ft-doodad-roll-btn").show();

                $(".card-title").css("color", "#D32F2F");
				
                doodadTitle.innerHTML = FASTTRACK.square.doodad1.title;
				
				FASTTRACK.doodad(boardPosition);
                break;
            case 7:
                $("#ft-doodad-card").show();
                $("#ft-end-turn-btn").show();
                $(".card-title").css("color", "#D32F2F");

                doodadTitle.innerHTML = FASTTRACK.square.doodad2.title;
                doodadText.innerHTML = FASTTRACK.square.doodad2.text;

                FASTTRACK.doodad(boardPosition);
                break;
            case 14:
                $("#ft-doodad-card").show();
                $("#ft-end-turn-btn").show();
                $(".card-title").css("color", "#D32F2F");

                FASTTRACK.doodad(boardPosition);

                doodadTitle.innerHTML = FASTTRACK.square.doodad3.title;
                doodadText.innerHTML = FASTTRACK.square.doodad3.text;
                break;
            case 21:
                $("#ft-doodad-card").show();
                $("#ft-end-turn-btn").show();
                $(".card-title").css("color", "#D32F2F");

                FASTTRACK.doodad(boardPosition);

                doodadTitle.innerHTML = FASTTRACK.square.doodad4.title;
                doodadText.innerHTML = FASTTRACK.square.doodad4.text + " - " + FASTTRACK.square.doodad4.lowestAsset;
                break;
            case 27:
                $("#ft-doodad-card").show();
                $("#ft-end-turn-btn").show();
                $(".card-title").css("color", "#D32F2F");

                FASTTRACK.doodad(boardPosition);

                doodadTitle.innerHTML = FASTTRACK.square.doodad5.title;
                doodadText.innerHTML = FASTTRACK.square.doodad5.text;
                break;
            case 34:
                $("#ft-doodad-card").show();
                $("#ft-end-turn-btn").show();
                $(".card-title").css("color", "#D32F2F");

                FASTTRACK.doodad(boardPosition);

                doodadTitle.innerHTML = FASTTRACK.square.doodad6.title;
                doodadText.innerHTML = FASTTRACK.square.doodad6.text;
                break;
            // CashFlow Day
            case 10:
            case 18:
            case 30:
            case 38:
                $("#ft-cashflow-day").show();
                $("#ft-end-turn-btn").show();
				
				$("#ft-cashflow-day-income").text(APP.display.numWithCommas(playerObj.payday));
                break;
				
            // Charity space
            case 2:
                $("#charity-card").show();
                $("#charity-donate-btn").show();
                $("#ft-end-turn-btn").show();
				
                $(".card-title").css("color", "#00BCD4");
                break;
				
            //Opportunity spaces
            case 17:
                $("#ft-deal-retun-row").hide();
                $("#ft-opp-buy-btn").hide();
				$("#ft-opp-prompt").hide();
				
				$("#ft-opp-card").show();
                $("#ft-deal-cash-flow-row").show();
                $("#ft-opp-roll").show();
                $("#ft-pass-btn").show();
				$("#ft-deal-cost-table").show();
				
                $(".card-title").css("color", "#43A047");
				
				if (playerObj.cash < FASTTRACK.square[currentSquare].cost) {
					$("#ft-opp-buy-btn").hide();
				} else {
					$("#ft-opp-buy-btn").show();
				}
				
                $("#ft-opp-title").html(FASTTRACK.square[currentSquare].title);
                $("#ft-card-text").html(FASTTRACK.square[currentSquare].text);
                $("#ft-deal-return").html(FASTTRACK.square[currentSquare].returnText);
                $("#ft-deal-cash-flow").html(FASTTRACK.square[currentSquare].cashFlowText);
				$("#ft-deal-cost").html(FASTTRACK.square[currentSquare].costText);
                break;
            case 23:
                $("#ft-deal-cash-flow-row").hide();
				
				$("#ft-opp-card").show();
                $("#ft-deal-retun-row").show();
				$("#ft-deal-cost-table").show();
                $("#ft-opp-roll").show();
                $("#ft-pass-btn").show();

                $(".card-title").css("color", "#43A047");

				if (playerObj.cash < FASTTRACK.square[currentSquare].cost) {
					$("#ft-opp-buy-btn").hide();
				} else {
					$("#ft-opp-buy-btn").show();
				}
				
                $("#ft-opp-title").html(FASTTRACK.square[currentSquare].title);
                $("#ft-card-text").html(FASTTRACK.square[currentSquare].text);
                $("#ft-deal-return").html(FASTTRACK.square[currentSquare].returnText);
                $("#ft-deal-cost").html(FASTTRACK.square[currentSquare].costText);
                break;
            case 33:
                $("#ft-deal-cash-flow-row").hide();
				
				$("#ft-opp-card").show();
				$("#ft-deal-retun-row").show();
                $("#ft-opp-roll").show();
                $("#ft-pass-btn").show();
				$("#ft-deal-cost-table").show();
				
                $(".card-title").css("color", "#43A047");		

				if (playerObj.cash < FASTTRACK.square[currentSquare].cost) {
					$("#ft-opp-buy-btn").hide();
				} else {
					$("#ft-opp-buy-btn").show();
				}

                $("#ft-opp-title").html(FASTTRACK.square[currentSquare].title);
                $("#ft-card-text").html(FASTTRACK.square[currentSquare].text);
                $("#ft-deal-return").html(FASTTRACK.square[currentSquare].returnText);
                $("#ft-deal-cost").html(FASTTRACK.square[currentSquare].costText);
                break;
				
			// Dream space
            case 24:
				$("#ft-deal-cash-flow-row").hide();
                $("#ft-deal-return-row").hide();
				$("#ft-deal-cost-table").hide();
				
                $("#ft-opp-card").show();
                $("#ft-dream-roll-btn").show();
                $(".card-title").css("color", "#FDD835");

                $("#ft-opp-title").html(FASTTRACK.square[currentSquare].title);
                $("#ft-card-text").html(FASTTRACK.square[currentSquare].text);
                $("#ft-deal-cost").html(FASTTRACK.square[currentSquare].costText);
                break;
            default:
				$("#ft-deal-return-row").hide();
				$("#ft-opp-prompt").hide();
			
                $("#ft-opp-card").show();
                $("#ft-deal-cash-flow-row").show();
                $("#ft-deal-cost-table").show();
                
                $("#ft-pass-btn").show();
				
				if (playerObj.cash < FASTTRACK.square[currentSquare].cost) {
					$("#ft-opp-buy-btn").hide();
				} else {
					$("#ft-opp-buy-btn").show();
				}
				
                $(".card-title").css("color", "#43A047");
				
                $("#ft-opp-title").html(FASTTRACK.square[currentSquare].title);
                $("#ft-card-text").html(FASTTRACK.square[currentSquare].text);
                $("#ft-deal-cash-flow").html(FASTTRACK.square[currentSquare].cashFlowText);
                $("#ft-deal-cost").html(FASTTRACK.square[currentSquare].costText);
                break;
        }
    } else if (playerObj.fastTrack == false) {
        //opportunity
        if (boardPosition % 2 === 0 || boardPosition === 0) {
            // if mixed deal option is on 
            $("#opp-card").show();

            $("#card-btns").show();
            $("#small-deal-btn").show();
            $("#big-deal-btn").show();

            //highlight title
            $(".card-title").css("color", "#43A047");
        }

        // doodad aka expense
        if (boardPosition === 1 || boardPosition === 9 || boardPosition === 17) {
            $("#doodad-card").show();
            $("#doodad-pay-button").show();
            APP.getDoodad();

            //highlight title
            $(".card-title").css("color", "#D32F2F");
        }

        //offer
        if (boardPosition === 7 || boardPosition === 15 || boardPosition === 23) {
            $("#offer-card").show();
            $("#done-btn").show();
            APP.getOffer();

            //highlight title
            $(".card-title").css("color", "#0277BD");
        }

        //paycheck
        if (boardPosition === 5 || boardPosition === 13 || boardPosition === 21) {
            if (OPTIONS.paycheckDoodads.checked == true) {
                $("#doodad-card").show();
                $("#doodad-pay-button").show();
                APP.getDoodad();

                //highlight title
                $(".card-title").css("color", "#D32F2F");
            } else {
                this.finishTurn();
            }
        }

        //charity
        if (boardPosition === 3) {
            $("#charity-card").show();
            $("#charity-donate-btn").show();
            $("#pass-btn").show();

            //highlight title
            $(".card-title").css("color", "#00BCD4");
        }

        //kid
        if (boardPosition === 11) {
            $("#kid-card").show();
            $("#done-btn").show();
            var expense = Math.round(parseInt(playerObj.totalIncome) * 0.056);
            var eTable = document.getElementById("expense-table");

            //highlight card
            //$("#turn-info").css("border", "2pt solid #FFB74D");
            //$("#turn-info").css("box-shadow", "2px 2px 4px 4px #FFB74D");
            $(".card-title").css("color", "#FFB74D");

            if (playerObj.children == 0) {
                //add row to expenses table
                $("#exp-child-row").show();
                document.getElementById("child-cost").innerHTML = expense;
                //children count ++
                playerObj.children += 1;
            } else if (playerObj.children == 3 && playerObj.kidLimit == true) {
                //keep same kid count
            } else {
                playerObj.children += 1;
            }
            var children = playerObj.children;
            var childCost = children * expense;
            playerObj.childExpense = childCost;
            document.getElementById("expenses-child").innerHTML = APP.display.numWithCommas(playerObj.childExpense);

            APP.toast("家庭添丁！新增月支出 +$" + APP.display.numWithCommas(expense), "warn");
            APP.log("生了孩子，月支出增加 $" + APP.display.numWithCommas(expense), "bad");

            APP.finance.statement(APP.currentPlayerArrPos());
        }

        //downsize
        if (boardPosition === 19) {
            var downsizedAmount = playerObj.totalExpenses;
            //show downsize card
            $("#downsize-card").show();

            //highlight card
            $(".card-title").css("color", "#D32F2F");

            if (playerObj.hasInsurance == false) {
                //show pay button
                $("#insured-ds").hide();
                $("#default-ds").show();
                $("#ds-pay-button").show();

                $("#turn-info").css("box-shadow", ".2px .2px 3px 3px #D32F2F");

                document.getElementById("downsized-amt").innerHTML = APP.display.numWithCommas(downsizedAmount);
            } else {
                $("#default-ds").hide();
                $("#insured-ds").show();
                $("#done-btn").show();

                document.getElementById("downsized-amt2").innerHTML = APP.display.numWithCommas(downsizedAmount);

                playerObj.downsizedTurns += 3;
            }
        }

        // 卡片弹出动画
        var turnInfoEl = document.getElementById("turn-info");
        if (turnInfoEl) {
            turnInfoEl.classList.remove("card-pop");
            void turnInfoEl.offsetWidth;
            turnInfoEl.classList.add("card-pop");
        }
    }
};

APP.dreamPhase = {
    dreamPhaseOn: true,
    dreamArrPos: 0,
    openDreamPhase: function() {
        this.dreamPhaseOn = true;

        // show dream title and info
        var dream = document.getElementById("dream-text");
        var dreamDescription = document.getElementById("dream-des");

        dream.innerHTML = APP.dreamPhase.dreams[APP.dreamPhase.dreamArrPos];
        dreamDescription.innerHTML =
            APP.dreamPhase.dreamDescriptions[APP.dreamPhase.dreamArrPos];

        // show player job, income and savings
        $("#job-text").show();

        this.showStartScenario(0);

        // 第一位玩家若为 AI，自动选择梦想
        var firstPlayer = APP.players ? APP.players[APP.currentPlayerArrPos()] : null;
        if (firstPlayer && firstPlayer.isAI) {
            setTimeout(function() {
                if (APP.dreamPhase.dreamPhaseOn == true) {
                    $("#dream-choice-btn").click();
                }
            }, 900);
        }
    },
    showStartScenario: function(player) {
        var player = APP.players[APP.currentPlayerArrPos()];
        var playerJob = player.jobTitle[0];
        var vowelRegex = "^[aieouAIEOU].*";
        var matched = playerJob.match(vowelRegex);
        if (matched) {
            //add an n and a space before job title if job begins with vowel
            var job = "n " + playerJob;
        } else {
            //add space before jobtitle
            var job = " " + playerJob;
        }

        document.getElementById("dream-job").innerHTML = job;
        document.getElementById("dream-starting-salary").innerHTML = APP.display.numWithCommas(player.jobTitle[1]);
        document.getElementById("dream-starting-savings").innerHTML = APP.display.numWithCommas(player.cash);
        document.getElementById("dream-starting-cash").innerHTML = APP.display.numWithCommas(player.cash);
    },
    leftDream: function() {
        var id = document.getElementById("dream-text");
        var desId = document.getElementById("dream-des");

        if (this.dreamArrPos === 0) {
            this.dreamArrPos = APP.dreamPhase.dreams.length - 1;
        } else {
            this.dreamArrPos--;
        }

        id.innerHTML = APP.dreamPhase.dreams[APP.dreamPhase.dreamArrPos];
        desId.innerHTML = APP.dreamPhase.dreamDescriptions[this.dreamArrPos];
    },
    rightDream: function() {
        var id = document.getElementById("dream-text");
        var desId = document.getElementById("dream-des");

        if (this.dreamArrPos === APP.dreamPhase.dreams.length - 1) {
            this.dreamArrPos = 0;
        } else {
            this.dreamArrPos++;
        }

        id.innerHTML = APP.dreamPhase.dreams[this.dreamArrPos];
        desId.innerHTML = APP.dreamPhase.dreamDescriptions[this.dreamArrPos];
    },
    dreamChoiceBtn: function() {
        //save dream
        var chosenDream = this.dreams[this.dreamArrPos];
        APP.players[APP.currentPlayerArrPos()].dream = chosenDream;
        APP.players[APP.currentPlayerArrPos()].dreamCost = this.dreamCosts[this.dreamArrPos];
        //start race phase once last player has dream
        if (APP.currentPlayer == APP.pCount) {
            this.endDreamPhase();
            $("#card-btns").show();
        }
        //show first dream
        var restartDream = document.getElementById("dream-text");
        restartDream.innerHTML = APP.dreamPhase.dreams[0];

        APP.nextTurn();
        //show job and savings info
        APP.dreamPhase.showStartScenario(APP.currentPlayerArrPos()); //+ 1
    },
    endDreamPhase: function() {
        APP.display.hideDreamPhase();
        APP.display.showRacePhase();
        APP.dreamPhase.dreamPhaseOn = false;
        $("#job-text").show();
        $("#finance-box").show();

        // 首次游戏自动弹出玩法教程
        if (!localStorage.getItem("cf_tutorial_seen")) {
            localStorage.setItem("cf_tutorial_seen", "1");
            APP.tutorial.open();
        }
    },
    dreams: [
        "STOCK MARKET FOR KIDS",
        "YACHT RACING",
        "CANNES FILM FESTIVAL",
        "PRIVATE FISHING CABIN ON A MONTANA LAKE",
        "PARK NAMED AFTER YOU",
        "RUN FOR MAYOR",
        "GIFT OF FAITH",
        "HELI SKI THE SWISS ALPS",
        "DINNER WITH THE PRESIDENT",
        "RESEARCH CENTER FOR CANCER AND AIDS",
        "7 WONDERS OF THE WORLD",
        "SAVE THE OCEAN MAMMALS",
        "BE A JET SETTER",
        "GOLF AROUND THE WORLD",
        "A KIDS LIBRARY",
        "SOUTH SEA ISLAND FANTASY",
        "CAPITALISTS PEACE CORPS",
        "CRUISE THE MEDITERRANEAN",
        "MINI FARM IN THE CITY",
        "AFRICAN PHOTO SAFARI",
        "BUY A FOREST",
        "PRO TEAM BOX SEATS",
        "ANCIENT ASIAN CITIES"
    ],
    // 每个梦想对应的固定花费（与 dreams 数组顺序一一对应）
    dreamCosts: [
        75000,
        150000,
        125000,
        100000,
        175000,
        100000,
        100000,
        75000,
        50000,
        150000,
        125000,
        100000,
        175000,
        150000,
        75000,
        125000,
        100000,
        100000,
        75000,
        75000,
        125000,
        75000,
        150000
    ],
    dreamDescriptions: [
        "Fund a business and investment school for young capitalists, teaching the the basics of business. School includes a mini stock exchange run by the students.",
        "You and your crew fly to Perth, Australia. Spend one week racing a 12-meter against the fastest boats in the world.",
        "Party with the stars! Tour France, plus one week in Cannes rubbing elbows with celebrities. You even land a starring role!",
        "Fish from the dock of the remote cabin. Enjoy 6 months of solitude. Use of float plane included.",
        "Tear down an abandoned warehouse and build a new recreational park. Donate police sub-station for park safety.",
        "Your financial expertise spurs masses of people to beg you to lead the city. You run and, of course, win. This is the start of your Presidential race.",
        "Your religious organization is growing by leaps and bounds. New buildings are needed.",
        "A winter of helicopter skiing by day and playing at the glamorous hot spots at night. A medieval castle is your accomodation.",
        "Buy a table for 10 friends to dine with te President at a gala ball for visiting dignitaries from around the world.",
        "Your money brings together top researchers & doctors in one place, dedication to eliminating these two diseases.",
        "Go by plane, boat, bicycle, camel, canoe & limo to the 7 Wonders of the World. First class luxury all the way",
        "Fund and be a crew member on a month-long research expedition to protect endangered sea animals.",
        "Have your own personal jet available for one year to whisk you away whenever and wherever your heart desires.",
        "You take 3 friends on a first-class, 5-star resort tour to play the 50 best golf courses in the world.",
        "Add a wing to your city's library devoted to young writers and artists. Art celebrities visit often to support your work.",
        "Pampered in luxury for two full months. Relax, unwind in warm waters, deserted beaches, and romantic nights.",
        "Set up entrepreneurial business schools in 3rd world nations. Instructors are business people donating their knowledge & time.",
        "Visit small harbors in Italy, France, and Greece for a month with 12 friends on your private yacht.",
        "Create a hands-on farm eco-system for city kids to learn and care for animals and plants.",
        "Take 6 friends on a wild safari photographing the most exotic animals in the world. Enjoy 5-star luxury in your tent.",
        "Stop the loss of ancient trees. Donate 1,000 acres of forest and create a nature walk for all to enjoy.",
        "License a 12 person private skybox booth with food and beverage service at your favorite team's stadium.",
        "A private plane and guide take you and 5 friends to the most remote spots of Asia... where no tourists have gone before."
    ]
};

APP.scenario = function(
    jobTitle,
    startingSalary,
    startingSavings,
    taxes,
    mortgagePayment,
    carPayment,
    creditCardPayment,
    retailPayment,
    otherExpenses,
    mortgage,
    carLoan,
    creditDebt,
    retailDebt
) {
    this.jobTitle = jobTitle;
    this.startingSalary = startingSalary;
    this.startingSavings = startingSavings;
    this.taxes = taxes;
    this.mortgagePayment = mortgagePayment;

    this.carPayment = carPayment;
    this.creditCardPayment = creditCardPayment;
    this.retailPayment = retailPayment;
    this.otherExpenses = otherExpenses;
    this.cash = 0;

    this.mortgage = mortgage;
    this.carLoan = carLoan;
    this.creditDebt = creditDebt;
    this.retailDebt = retailDebt;
    this.position = 0;

    this.charityTurns = 0;
    this.childExpense = 0;
    this.children = 0;
    this.name = APP.name(APP.currentPlayer);
    this.totalIncome = 0;

    this.totalExpenses = 0;
    this.payday = 0;
    this.assetIncome = 0;
    this.passiveIncome = 0;
    this.loans = 0;

    this.loanPayment = 0;
    this.boatLoan = 0;
    this.boatPayment = 0;
    this.downsizedTurns = 0;
    this.stockAssets = [];

    this.realEstateAssets = [];
    this.businessAssets = [];
    this.coinAssets = [];
    this.personalAssets = [];
    this.fastTrack = false;

    this.fastTrackOption = false;
    this.cashFlowDay = 0;
    this.insurance = 0;
    this.hasInsurance = false;
    this.fastTrackAssets = [];

    this.loanApproval = true;
    this.mortgagePrepay = false;
};

APP.scenarioChoices = [
    ["Airline Pilot", 9500, 400, 2350, 1300, 300, 660, 50, 2210, 143000, 15000, 22000, 1000],
    ["Business Manager", 4600, 400, 910, 700, 120, 90, 50, 1000, 75000, 6000, 3000, 1000],
    ["Doctor (MD)", 13200, 400, 3420, 1900, 380, 270, 50, 2880, 202000, 19000, 9000, 1000],
    ["Engineer", 4900, 400, 1050, 700, 140, 120, 50, 1090, 75000, 7000, 4000, 1000],
    ["Janitor", 1600, 560, 280, 200, 60, 60, 50, 300, 20000, 4000, 2000, 1000],
    ["Lawyer", 7500, 400, 1830, 1100, 220, 180, 50, 1650, 115000, 11000, 6000, 1000],
    ["Mechanic", 2000, 670, 360, 300, 60, 60, 50, 450, 31000, 3000, 2000, 1000],
    ["Nurse", 3100, 480, 600, 400, 100, 90, 50, 710, 47000, 5000, 3000, 1000],
    ["Police Officer", 3000, 520, 580, 400, 100, 60, 50, 690, 46000, 5000, 2000, 1000],
    ["Secretary", 2500, 710, 460, 400, 80, 60, 50, 570, 38000, 4000, 2000, 1000],
    ["Teacher (K-12)", 3300, 400, 630, 500, 100, 90, 50, 760, 50000, 5000, 3000, 1000],
    ["Truck Driver", 2500, 750, 460, 400, 80, 60, 50, 570, 38000, 4000, 2000, 1000],
    ["CEO", 24000, 60000, 7200, 1900, 800, 250, 50, 4200, 750000, 30000, 11000, 1000]
];

$(document).ready(function() {
    

    // init game
    APP.initGame();

    // 响应式布局
    APP.applyResponsiveLayout();
    window.addEventListener("resize", APP.applyResponsiveLayout);

    // 启动 AI 调度（仅当当前玩家被标记为 AI 时才会行动）
    APP.ai.start();

    $("#menu-new-game-btn").on("click", function() {
		//new game
        window.scrollTo(0, 0)
        window.location.reload(false);
		//APP.display.newGame();
    });
    $("#menu-save-btn").on("click", function() {
        save(APP.saveKey);
    });
	$("#show-done-btn").on("click", function() {
		var doneBtn = document.getElementById("done-btn");
		if ($(doneBtn).css('display') === 'none'){
			$(doneBtn).show();
		} else {
			$(doneBtn).hide();
		}
	});
	$("#custom-game-indicator").text("Custom");
	
	/*var h, w, f;
	$(".hoverText").hover(function(){
		//get element id of hovered space
		console.log("id: " + this.id);
		
		h = document.getElementById(this.id).style.height;
		w = document.getElementById(this.id).style.width;
		f = document.getElementById(this.id).style.fontSize;
		
		document.getElementById(this.id).style.height = "200px";
		document.getElementById(this.id).style.width = "200px";
		document.getElementById(this.id).style.fontSize = "1.9em";
		
	},function(){
		document.getElementById(this.id).style.height = h;
		document.getElementById(this.id).style.width = w;
		document.getElementById(this.id).style.fontSize = f;
	});*/
	
	//stock form
	/*$("#share-amt-input-sell", "#decrease-shares-sell", "#increase-shares-sell").on("change", function(){
		var price = APP.currentDeal.price;
		var shares = this.value;
		
		document.getElementById("share-sell-total").innerHTML = price * shares;
	});*/

    // Options
    OPTIONS.output.innerHTML = "Normal";
    $("#default-game-indicator").css("color", "#FDD835");
    $("#custom-game-indicator").css("color", "#4E342E");
    $(".off-options").hide(); //-- hides unnused option menu checkboxes
	
	// listen for default settings on each change
    for (var i = 0; i < OPTIONS.checkbox.length; i++) {
        OPTIONS.checkbox[i].addEventListener('change', function() {
            OPTIONS.checkState();
        });
    }

    OPTIONS.slider.oninput = function() {
        if (this.value == 0) {
            OPTIONS.output.innerHTML = "None";
        } else if (this.value == 1) {
            OPTIONS.output.innerHTML = "Normal";
        } else if (this.value == 2) {
            OPTIONS.output.innerHTML = "Salary";
        } else if (this.value == 3) {
            OPTIONS.output.innerHTML = "2x Salary";
        }
        OPTIONS.checkState();
    };

    // Show player options for selected amount of players, updates each input
    var playerInputs = document.querySelectorAll("div.player-input");

    function showPlayerInputs() {
        var val = OPTIONS.playerNumber.value;
        var options = document.querySelectorAll("option.player-number-option");

        for (var i = 1; i <= options.length; i++) {
            var playerInputBox = "#player" + i + "input";
            if (i <= val) {
                $(playerInputBox).show();
            } else {
                $(playerInputBox).hide();
            }
        }
    }
	
    OPTIONS.playerNumber.oninput = function() {
        var val = OPTIONS.playerNumber.value;
        var options = document.querySelectorAll("option.player-number-option");

        for (var i = 1; i <= options.length; i++) {
            var playerInputBox = "#player" + i + "input";
            if (i <= val) {
                $(playerInputBox).show();
            } else {
                $(playerInputBox).hide();
            }
        }
    }
    showPlayerInputs();
});

// Save Function
function save() {
    var saveState = {
        players: APP.players,
        pCount: APP.pCount,
        turnCount: APP.turnCount,
        currentPlayer: APP.currentPlayer,
        dreamPhaseOn: APP.dreamPhase.dreamPhaseOn
    };

    localStorage.setItem('saveState', JSON.stringify(saveState));
    localStorage.setItem('player array', JSON.stringify(APP.players));

    //alert
    document.getElementById("alert").innerHTML = 'Game Saved!';
    //remove alert
    setTimeout(function(){document.getElementById("alert").innerHTML = ''; }, 4000);
}

function load(saveKey) {
    var gameState = JSON.parse(localStorage.getItem('saveState'));
    var players = JSON.parse(localStorage.getItem('player array'));

    APP.dreamPhase.dreamPhaseOn = gameState['dreamPhaseOn'];
    APP.players = players;
    APP.pCount = gameState['pCount'];
    APP.turnCount = gameState['turnCount'];
    APP.currentPlayer = gameState['currentPlayer'];
}

function deleteSave(saveKey) {
    localStorage.removeItem('saveState');
    localStorage.removeItem('player array');
    $("#continue-game").css("display", "none");
    $("#start-game").css("padding", "6% 33.5%");
}

if (localStorage.getItem("saveState")) {
    $("#continue-game").css("display", "inline-block");
    $("#start-game").css("padding", "6% 8%");
    $("#start-game").css("margin", "auto");
    $("#delete-save").css("display", "block");
} else {
    $("#continue-game").css("display", "none");
    $("#delete-save").css("display", "none");
    $("#start-game").css("padding", "6% 33.5%");
}

// ===== 轻量 UI 反馈工具：toast 提示、回合横幅、游戏日志 =====
APP.toast = function(message, type) {
    var container = document.getElementById("toast-container");
    if (!container) {
        return;
    }
    var el = document.createElement("div");
    el.className = "toast" + (type ? " toast-" + type : "");
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function() {
        el.classList.add("fade-out");
        setTimeout(function() {
            if (el.parentNode) {
                el.parentNode.removeChild(el);
            }
        }, 400);
    }, 2400);
};

APP.showTurnBanner = function(text) {
    var banner = document.getElementById("turn-banner");
    if (!banner) {
        return;
    }
    banner.textContent = text;
    banner.classList.add("show");
    clearTimeout(APP._bannerTimer);
    APP._bannerTimer = setTimeout(function() {
        banner.classList.remove("show");
    }, 1400);
};

APP.log = function(message, type) {
    var logEl = document.getElementById("game-log");
    if (!logEl) {
        return;
    }
    var current = APP.players ? APP.players[APP.currentPlayerArrPos()] : null;
    var who = current && current.name ? current.name : "";
    var entry = document.createElement("div");
    entry.className = "game-log-entry" + (type ? " log-" + type : "");
    var label = document.createElement("span");
    label.className = "game-log-turn";
    label.textContent = "[" + (APP.turnCount || 0) + "] " + who;
    entry.appendChild(label);
    entry.appendChild(document.createTextNode(message));
    logEl.appendChild(entry);
    logEl.scrollTop = logEl.scrollHeight;
    // 只保留最近 60 条
    while (logEl.children.length > 60) {
        logEl.removeChild(logEl.firstChild);
    }
};

// ===== 响应式：窄屏时按比例缩放棋盘，并把报表堆叠到下方 =====
APP.applyResponsiveLayout = function() {
    var container = document.getElementById("game-container");
    var finance = document.getElementById("finance-box");
    if (!container || !finance) {
        return;
    }
    var w = window.innerWidth || document.documentElement.clientWidth;
    if (w < 1340) {
        var scale = Math.max(0.32, Math.min(1, (w - 12) / 1105));
        container.style.zoom = scale;
        finance.style.zoom = 1;
        finance.style.width = Math.max(280, Math.round(1085 * scale)) + "px";
        finance.style.maxWidth = "96vw";
        finance.style.height = "auto";
        finance.style.maxHeight = "none";
        finance.style.float = "none";
    } else {
        container.style.zoom = 1;
        finance.style.zoom = 1;
        finance.style.width = "";
        finance.style.maxWidth = "";
        finance.style.height = "";
        finance.style.maxHeight = "";
        finance.style.float = "";
    }
};

// ===== 玩法教程 =====
APP.tutorial = {
    open: function() {
        $("#tutorial-modal").show();
    },
    close: function() {
        $("#tutorial-modal").hide();
    }
};

// ===== 玩家间交易（热座 / AI 均可参与） =====
APP.trade = {
    pending: null,
    open: function() {
        var player = APP.players[APP.currentPlayerArrPos()];
        if (!player || APP.dreamPhase.dreamPhaseOn) {
            return;
        }
        if (player.fastTrack) {
            APP.toast("快车道不支持玩家间交易", "warn");
            return;
        }
        var others = [];
        for (var i = 0; i < APP.players.length; i++) {
            if (i !== APP.currentPlayerArrPos() && !APP.players[i].fastTrack) {
                others.push({ index: i, player: APP.players[i] });
            }
        }
        if (others.length === 0) {
            APP.toast("没有其他玩家可以交易", "warn");
            return;
        }

        var assets = [];
        var re = player.realEstateAssets;
        for (var j = 0; j < re.length; j++) {
            assets.push({
                key: "realEstateAssets",
                idx: j,
                label: (re[j].name || re[j].tag || "房产") + "（CF $" + APP.display.numWithCommas(re[j].cashFlow || 0) + "）"
            });
        }
        var bu = player.businessAssets;
        for (var k = 0; k < bu.length; k++) {
            assets.push({
                key: "businessAssets",
                idx: k,
                label: (bu[k].name || bu[k].tag || "企业") + "（CF $" + APP.display.numWithCommas(bu[k].cashFlow || 0) + "）"
            });
        }
        if (assets.length === 0) {
            APP.toast("你没有可交易的房产或企业", "warn");
            return;
        }
        this._assets = assets;

        var assetSel = document.getElementById("trade-asset-select");
        assetSel.innerHTML = "";
        assets.forEach(function(a, idx) {
            var opt = document.createElement("option");
            opt.value = idx;
            opt.textContent = a.label;
            assetSel.appendChild(opt);
        });

        var targetSel = document.getElementById("trade-target-select");
        targetSel.innerHTML = "";
        others.forEach(function(o) {
            var opt = document.createElement("option");
            opt.value = o.index;
            opt.textContent = o.player.name + (o.player.isAI ? " (AI)" : "");
            targetSel.appendChild(opt);
        });

        document.getElementById("trade-from-name").textContent = player.name;
        document.getElementById("trade-step-offer").style.display = "";
        document.getElementById("trade-step-respond").style.display = "none";
        $("#trade-modal").show();
    },
    send: function() {
        var playerIdx = APP.currentPlayerArrPos();
        var player = APP.players[playerIdx];
        var assetIdx = Number(document.getElementById("trade-asset-select").value);
        var targetIdx = Number(document.getElementById("trade-target-select").value);
        var price = Number(document.getElementById("trade-price-input").value) || 0;
        var info = this._assets[assetIdx];
        var asset = info ? player[info.key][info.idx] : null;
        if (!asset) {
            return;
        }
        this.pending = {
            from: playerIdx,
            to: targetIdx,
            assetKey: info.key,
            assetIdx: info.idx,
            price: price,
            label: info.label
        };

        document.getElementById("trade-step-offer").style.display = "none";
        document.getElementById("trade-step-respond").style.display = "";
        document.getElementById("trade-respond-text").innerHTML =
            "<b>" + APP.players[targetIdx].name + "</b>，是否接受 <b>" + player.name +
            "</b> 的报价：以 <b>$" + APP.display.numWithCommas(price) + "</b> 购买 <b>" + info.label + "</b>？";

        var target = APP.players[targetIdx];
        if (target.isAI) {
            var accept = APP.ai.evaluateTrade(target, asset, price);
            setTimeout(function() {
                APP.trade.respond(accept);
            }, 800);
        }
    },
    respond: function(accept) {
        var p = this.pending;
        if (!p) {
            this.close();
            return;
        }
        var from = APP.players[p.from];
        var to = APP.players[p.to];
        if (accept) {
            if (to.cash < p.price) {
                APP.toast(to.name + " 现金不足，交易取消", "warn");
                this.close();
                return;
            }
            var asset = from[p.assetKey].splice(p.assetIdx, 1)[0];
            to.cash -= p.price;
            from.cash += p.price;
            to[p.assetKey].push(asset);
            APP.toast("交易成交：" + from.name + " 以 $" + APP.display.numWithCommas(p.price) + " 把 " + p.label + " 卖给 " + to.name, "info");
            APP.log("与 " + to.name + " 交易：" + p.label + " 成交价 $" + APP.display.numWithCommas(p.price), "good");
        } else {
            APP.toast(to.name + " 拒绝了交易", "warn");
            APP.log("交易被 " + to.name + " 拒绝", "");
        }
        APP.finance.statement();
        this.close();
    },
    close: function() {
        this.pending = null;
        $("#trade-modal").hide();
    }
};

// ===== 简易 AI 玩家：复用同一套界面按钮自动操作 =====
APP.ai = {
    pendingShares: 0,
    lastAction: 0,
    tickTimer: null,
    start: function() {
        if (this.tickTimer) {
            return;
        }
        var self = this;
        this.tickTimer = setInterval(function() {
            self.tick();
        }, 500);
    },
    currentIsAI: function() {
        if (!APP.players || !APP.players.length) {
            return false;
        }
        var p = APP.players[APP.currentPlayerArrPos()];
        return !!(p && p.isAI);
    },
    click: function(selector) {
        var el = $(selector);
        if (el.length && el.is(":visible") && !el.prop("disabled")) {
            el.click();
            this.lastAction = Date.now();
            return true;
        }
        return false;
    },
    tick: function() {
        if (APP.dreamPhase && APP.dreamPhase.dreamPhaseOn) {
            return;
        }
        if ($("#trade-modal").is(":visible") || $("#tutorial-modal").is(":visible")) {
            return;
        }
        if (!this.currentIsAI()) {
            return;
        }
        if (Date.now() - this.lastAction < 700) {
            return;
        }
        var p = APP.players[APP.currentPlayerArrPos()];

        // 1. 缺钱被要求借款：支出/失业类强制借款，其余放弃
        if (this.click("#borrow-doodad-loan-btn")) {
            return;
        }
        if ($("#borrow-offer-loan-btn").is(":visible")) {
            if ($("#no-loan-btn").is(":visible")) {
                if ([1, 9, 17, 19].indexOf(p.position) > -1) {
                    if (this.click("#borrow-offer-loan-btn")) {
                        return;
                    }
                }
                if (this.click("#no-loan-btn")) {
                    return;
                }
            } else {
                // 必须支付（失业/支出），只能借款
                if (this.click("#borrow-offer-loan-btn")) {
                    return;
                }
            }
        }

        // 2. 股票买入表单已打开：填入计划股数并买入
        if ($("#buy-stock-btn").is(":visible")) {
            var input = document.getElementById("share-amt-input");
            if (input && this.pendingShares > 0) {
                input.value = this.pendingShares;
                this.pendingShares = 0;
                if (this.click("#buy-stock-btn")) {
                    return;
                }
            } else {
                this.pendingShares = 0;
                if (this.click("#done-btn")) {
                    return;
                }
            }
        }

        // 3. 机会卡选择：现金充裕时才选大买卖
        if ($("#small-deal-btn").is(":visible") || $("#big-deal-btn").is(":visible")) {
            if (p.cash >= 20000 && this.click("#big-deal-btn")) {
                return;
            }
            if (this.click("#small-deal-btn")) {
                return;
            }
        }

        // 4. 买入决策：只买正现金流且首付回报率 >= 12% 的资产
        if ($("#buy-real-estate-btn").is(":visible") || $("#buy-business-btn").is(":visible") || $("#buy-coin-btn").is(":visible")) {
            var deal = APP.currentDeal || {};
            var ok = false;
            if ($("#buy-coin-btn").is(":visible")) {
                ok = (Number(deal.cost) || Infinity) <= p.cash * 0.5;
            } else {
                var down = Number(deal.downPayment) || 0;
                var cf = Number(deal.cashFlow) || 0;
                ok = down > 0 && down <= p.cash - 300 && cf > 0 && (cf * 12 / down) >= 0.12;
            }
            if (ok) {
                if (this.click("#buy-real-estate-btn") || this.click("#buy-business-btn") || this.click("#buy-coin-btn")) {
                    return;
                }
            }
            if (this.click("#pass-btn")) {
                return;
            }
        }

        // 5. 股票 / 基金 / 存单：低价才买
        if ($("#show-stock-form-btn").is(":visible")) {
            var sd = APP.currentDeal || {};
            var price = Number(sd.price) || 0;
            var maxPrice = 0;
            if (sd.range) {
                var parts = String(sd.range).replace(/[^0-9\-]/g, "").split("-");
                maxPrice = Number(parts[1] || parts[0]) || 0;
            }
            var wantShares = 0;
            if (price > 0) {
                if (sd.type === "Certificate of Deposit") {
                    wantShares = price <= p.cash * 0.6 ? 1 : 0;
                } else if (maxPrice === 0 || price <= maxPrice * 0.55) {
                    wantShares = Math.floor((p.cash * 0.35) / price);
                }
            }
            if (wantShares > 0) {
                this.pendingShares = wantShares;
                this.click("#show-stock-form-btn");
                return;
            }
            if (this.click("#done-btn")) {
                return;
            }
        }

        // 6. 支出 / 失业 / 财产损失
        if (this.click("#doodad-pay-button")) {
            return;
        }
        if (this.click("#ds-pay-button")) {
            return;
        }
        if (this.click("#pd-pay-button")) {
            return;
        }

        // 7. 慈善：不捐
        if ($("#charity-donate-btn").is(":visible")) {
            if (this.click("#pass-btn")) {
                return;
            }
        }

        // 8. 快车道
        if (this.click("#ft-enter-btn")) {
            return;
        }
        if ($("#ft-opp-buy-btn").is(":visible")) {
            var sq = FASTTRACK.square["square" + p.position];
            if (sq && sq.cost <= p.cash - 1000 && sq.cashFlow > 0) {
                if (this.click("#ft-opp-buy-btn")) {
                    return;
                }
            }
            if (this.click("#ft-pass-btn")) {
                return;
            }
        }
        if (this.click("#ft-opp-roll-btn")) {
            return;
        }
        if (this.click("#ft-doodad-roll-btn")) {
            return;
        }
        if (this.click("#ft-dream-roll-btn")) {
            return;
        }
        if (this.click("#ft-win-continue-btn")) {
            return;
        }
        if (this.click("#ft-end-turn-btn")) {
            return;
        }

        // 9. 其余卡片直接结束 / 结束回合
        if (this.click("#end-turn-btn")) {
            return;
        }
        if (this.click("#done-btn")) {
            return;
        }

        // 10. 回合开始：掷骰子
        if ($("#turn-instructions").is(":visible")) {
            if (this.click("#roll-btn")) {
                return;
            }
        }
        if ($("#ft-turn-instructions").is(":visible")) {
            if (this.click("#ft-roll-btn")) {
                return;
            }
        }
    },
    evaluateTrade: function(target, asset, price) {
        if (price > target.cash - 200) {
            return false;
        }
        var cf = Number(asset.cashFlow) || 0;
        if (cf <= 0) {
            return false;
        }
        var fair = cf * 12 * 8;
        return price <= fair;
    }
};
