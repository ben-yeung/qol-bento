// Feature: shop counter badges.
// Some items disable enemy movement abilities or interrupt flying ones. The game
// lists the affected enemies in the item's tooltip; this puts their number on the
// item itself, in the build view and in every category.
//
// The game's own list wins whenever we have seen it: hovering an item fills its
// tooltip, and the number of enemies listed there is used from then on.
//
// Custom reminders (reminders.js) add the player's own items and heroes to that. A
// hero counts once per item, however many reasons there are.
//
// Fair play: it uses the enemy heroes shown on the top bar and the same item and
// ability tags as the game's own tooltip (counter_data.js).
features.push((function () {
    var BADGE_ID = "QoLBentoCounter";
    var SCAN_TICKS = 4;            // about twice a second, only while the shop is open
    var OVERHANG = 3;              // px past the card; its margin is 3px, so lists never cut the badge
    var MAX_LOG_LINES = 20;
    var CARD_SHADOW = "2px 2px 12px 0px #00000077";
    var GROUPS = [
        { title: "Badge", accent: "salmon", settings: [
            { key: "color", type: "color", label: "Badge color", value: "#FF4545" },
            { key: "text", type: "color", label: "Number color", value: "#FFFFFF" },
            { key: "size", type: "range", label: "Size", value: 24, min: 16, max: 36, step: 2, unit: " px" },
            { key: "corner", type: "choice", label: "Corner", value: "right", options: [
                { value: "left", label: "Top left" }, { value: "right", label: "Top right" }] }
        ] },
        { title: "Custom Reminders", accent: "egg", wide: true, settings: [
            { key: "reminders", type: "reminders", value: "counterspell.31" }   // against Lash
        ] }
    ];

    var names = null;              // item name in the player's language -> item id
    var reminders = {};            // item id -> hero ids the player added
    var badges = [];
    var labels = new Map();        // shop card -> its name label
    var shop = null, revision = -1;
    var ticks = 0, logLines = 0, logged = {}, hovered = "";
    var listed = {}, listedFor = "";   // enemies per tooltip list, and the enemy team it belongs to

    function get(key) { return settings.get("ctr." + key); }

    function log(text) {
        if (logged[text] || logLines >= MAX_LOG_LINES) return;
        logged[text] = true;
        logLines++;
        $.Msg("[QoLBento] shop: " + text + "\n");
    }

    function plain(text) { return String(text || "").replace(/\s+/g, " ").trim().toLowerCase(); }

    function readNames() {
        names = {};
        reminders = {};
        Object.keys(COUNTER_DATA.items).forEach(function (item) { names[plain($.Localize("#" + item))] = item; });
        readReminders(get("reminders")).forEach(function (entry) {
            if (!entry.heroes.length) return;
            names[plain(gameName(entry.item.id, entry.item.name))] = entry.item.id;
            reminders[entry.item.id] = entry.heroes.map(function (hero) { return hero.id; });
        });
    }

    // Hero ids of the other team, or none while our own side is unknown. The "Empty"
    // class is no reason to skip a slot: the game can set it on slots with a player.
    function enemyHeroes(roster) {
        var own = roster.own || roster.friendly, ids = [];
        if (!own) return ids;
        roster.players.forEach(function (player) {
            if (player.group === own || !alive(player.slot)) return;
            var badge = child(childByClass(child(player.hero, "HeroImageArea"), "HeroIconContainer"), "HeroBadge");
            var id = alive(badge) ? Number(badge.heroid) : 0;
            if (id > 0) ids.push(id);
        });
        return ids;
    }

    function countFor(item, enemies) {
        var lists = COUNTER_DATA.items[item] || [], added = reminders[item] || [];
        var fromGame = enemies.filter(function (id) {
            return lists.some(function (list) { return COUNTER_DATA.heroes[list].indexOf(id) >= 0; });
        });
        var fromPlayer = enemies.filter(function (id) { return added.indexOf(id) >= 0 && fromGame.indexOf(id) < 0; });
        return (lists.length === 1 && listed[lists[0]] || fromGame.length) + fromPlayer.length;
    }

    function styleBadge(panel, number, count) {
        var size = get("size"), side = get("corner");
        css(panel, { width: size + "px", height: size + "px", borderRadius: size / 2 + "px", backgroundColor: get("color"),
            border: "2px solid #15100E", horizontalAlign: side, verticalAlign: "top", marginTop: -OVERHANG + "px",
            marginLeft: side === "left" ? -OVERHANG + "px" : "0px", marginRight: side === "right" ? -OVERHANG + "px" : "0px" });
        css(number, { color: get("text"), fontSize: Math.round(size * 0.62) + "px", fontWeight: "bold", horizontalAlign: "center", verticalAlign: "center" });
        number.text = String(count);
    }

    // The game rounds the card itself, which also cuts off anything on top of its
    // corners. Move that rounding and the shadow to the card's contents: the card
    // looks the same and the badge stays whole. Shapes are from citadel_shop_mod_view.css.
    function cardShape(card) {
        var active = card.BHasClass("isActiveItem"), radius = "2px";
        if (active) {
            var quick = card.BHasClass("quickbuy");
            var compact = !!ancestor(card, function (panel) { return panel.BHasClass("showingSearch") || panel.BHasClass("showingFavorites"); });
            if (compact) radius = quick ? "2px" : "40px 2px 2px 2px";
            else radius = quick ? "2px 40px 2px 2px" : "50px 50px 2px 2px";
        }
        return { radius: radius, shadow: card.BHasClass("owned") || card.BHasClass("usedAsComponent") ? "none" : CARD_SHADOW };
    }

    function moveRounding(badge) {
        var contents = child(badge.card, "background");
        if (!alive(contents)) return;
        var shape = cardShape(badge.card), key = shape.radius + "|" + shape.shadow;
        if (badge.shape === key) return;
        badge.shape = key;
        css(badge.card, { borderRadius: "0px", boxShadow: "none" });
        css(contents, { borderRadius: shape.radius, boxShadow: shape.shadow });
    }

    function restoreRounding(badge) {
        if (!badge.shape) return;
        [badge.card, child(badge.card, "background")].forEach(function (panel) {
            if (!alive(panel)) return;
            panel.ClearPropertyFromCode("border-radius");
            panel.ClearPropertyFromCode("box-shadow");
        });
        badge.shape = "";
    }

    function badgeOn(card, count) {
        var badge = badges.filter(function (entry) { return entry.card === card && alive(entry.panel); })[0];
        if (!badge) {
            var old = child(card, BADGE_ID);
            if (alive(old)) old.DeleteAsync(0);
            var panel = css($.CreatePanel("Panel", card, BADGE_ID, { hittest: "false", hittestchildren: "false" }), { ignoreParentFlow: "true", zIndex: "20" });
            badge = { card: card, panel: panel, number: $.CreatePanel("Label", panel, "", { text: "" }), key: "", shape: "" };
            badges.push(badge);
        }
        moveRounding(badge);
        var key = count + "|" + settings.revision;
        if (badge.key !== key) {
            styleBadge(badge.panel, badge.number, count);
            badge.key = key;
        }
    }

    function removeBadges(keep) {
        badges = badges.filter(function (badge) {
            if (alive(badge.panel) && alive(badge.card) && keep.indexOf(badge.card) >= 0) return true;
            if (alive(badge.panel)) {
                badge.panel.visible = false;
                badge.panel.DeleteAsync(0);
            }
            restoreRounding(badge);
            return false;
        });
    }

    // Finding the label inside a card is the slow part, so remember it.
    function itemOn(card) {
        var name = labels.get(card);
        if (!alive(name)) {
            name = (card.FindChildrenWithClassTraverse("modName") || [])[0];
            if (!alive(name)) return undefined;
            labels.set(card, name);
        }
        return names[plain(name.text)];
    }

    // Read the game's own tooltip while the player hovers a counter item.
    function readTooltip(item, card, expected) {
        if (!COUNTER_DATA.items[item]) return;
        if (typeof card.BHasHoverStyle !== "function" || !card.BHasHoverStyle()) return;
        if (hovered !== item) {
            hovered = item;            // give the tooltip one more pass to fill in
            return;
        }
        var list = COUNTER_DATA.items[item][0];
        var panel = topPanel().FindChildTraverse(list === "flying" ? "DisabledEnemyFlyingAbilitiesList" : "DisabledEnemyAbilitiesList");
        var count = alive(panel) ? panel.Children().length : 0;
        log(item + " counted " + expected + ", tooltip " + (alive(panel) ? count : "not found"));
        if (count) listed[list] = count;
    }

    // Costs one check per tick while the shop is closed.
    function update() {
        if (!alive(shop)) {
            if (ticks++ % SCAN_TICKS !== 0) return;
            shop = child(hudCore(), "CitadelHudHeroShop");
            ticks = 0;
        }
        if (!get("on")) {
            if (badges.length) removeBadges([]);
            ticks = 0;
            return;
        }
        // The window can restyle badges while the shop is closed; they update on opening.
        if (!alive(shop) || !shop.BHasClass("gShopOpen")) {
            if (labels.size) labels.clear();
            ticks = 0;
            return;
        }
        if (revision !== settings.revision) {
            ticks = 0;
            names = null;              // the reminders may have changed
        }
        revision = settings.revision;
        if (ticks++ % SCAN_TICKS === 0) scan();
    }

    function scan() {
        var roster = readRoster(child(hudCore(), "TopBar")), enemies = enemyHeroes(roster), keep = [], counters = 0;
        var team = roster.players.length + ":" + enemies.slice().sort().join();
        if (team !== listedFor) {
            listed = {};
            listedFor = team;
        }
        if (!names) readNames();
        var cards = shop.FindChildrenWithClassTraverse("mod_view") || [];
        cards.forEach(function (card) {
            var item = alive(card) ? itemOn(card) : undefined;
            if (!item) return;
            counters++;
            readTooltip(item, card, countFor(item, enemies));
            var count = countFor(item, enemies);
            if (!count) return;
            keep.push(card);
            badgeOn(card, count);
        });
        if (cards.length) {
            log(cards.length + " items, " + counters + " counter items, " + keep.length + " badges, " + enemies.length + " enemies, " +
                roster.players.length + " players (" + roster.players.filter(function (player) { return player.group === (roster.own || roster.friendly); }).length + " on our side, " +
                roster.players.filter(function (player) { return alive(player.slot) && player.slot.BHasClass("Empty"); }).length + " marked empty), side " + (roster.own ? "known" : roster.friendly ? "from team" : "unknown"));
        }
        removeBadges(keep);
    }

    function stop() {
        ticks = 0;
        removeBadges([]);
    }

    // Real cards, laid out like the shop's own.
    function previewCard(parent, sample) {
        var round = sample.active ? "38px 38px 2px 2px" : "2px";
        var card = css($.CreatePanel("Panel", parent, ""), { width: "76px", height: "114px", horizontalAlign: "center", verticalAlign: "center", overflow: "noclip" });
        gameImage(card, sample.back, { width: "100%", height: "100%", borderRadius: round });
        gameImage(card, sample.art, { width: "70px", height: "70px", marginTop: "3px", horizontalAlign: "center", borderRadius: sample.active ? "50%" : "2px" });
        var area = css($.CreatePanel("Panel", card, ""), { width: "100%", height: "40px", verticalAlign: "bottom" });
        css($.CreatePanel("Label", area, "", { text: sample.name }), { width: "100%", horizontalAlign: "center", verticalAlign: "center", textAlign: "center",
            fontFamily: "oracle", fontSize: "15px", lineHeight: "92%", fontWeight: "bold", color: sample.color });
        return card;
    }

    function preview(parent) {
        var painters = [
            { name: "Slowing Hex", count: 3, active: true, color: "#1A1512", back: "shop/catalog/cards/card_backer_spirit_t2", art: "items/spirit/slowing_hex" },
            { name: "Phantom Strike", count: 1, active: true, color: "#C2E7CD", back: "shop/catalog/cards/card_backer_vitality_t4", art: "items/vitality/phantom_strike" },
            { name: "Extra Health", count: 0, active: false, color: "#1A1512", back: "shop/catalog/cards/card_backer_vitality_t1", art: "items/vitality/extra_health" }
        ].map(function (sample) {
            var cell = css($.CreatePanel("Panel", parent, ""), { width: "33.3%", height: "100%" });
            var card = previewCard(cell, sample);
            if (!sample.count) return function () { };
            var badge = $.CreatePanel("Panel", card, ""), number = $.CreatePanel("Label", badge, "", { text: "" });
            return function () {
                styleBadge(badge, number, sample.count);
                badge.style.opacity = get("on") ? "1" : "0";
            };
        }), revision = -1;
        return function () {
            if (revision === settings.revision) return;
            revision = settings.revision;
            painters.forEach(function (paint) { paint(); });
        };
    }

    return { id: "ctr", title: "Shop Counter Badges", summary: "How many enemies an item counters, on the item itself",
        toggle: { key: "on", type: "toggle", value: true }, groups: GROUPS, tick: update, stop: stop, preview: preview };
})());
