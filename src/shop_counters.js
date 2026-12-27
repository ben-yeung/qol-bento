// Feature: shop counter badges.
// Some items disable enemy movement abilities or interrupt flying ones. The game
// lists the affected enemies in the item's tooltip; this puts their number on the
// item itself, in the build view and in every category.
//
// Fair play: it uses the enemy heroes shown on the top bar and the same item and
// ability tags as the game's own tooltip (counter_data.js).
features.push((function () {
    var BADGE_ID = "QoLBentoCounter";
    var SCAN_TICKS = 4;            // about twice a second, only while the shop is open
    var MAX_LOG_LINES = 12;
    var GROUPS = [
        { title: "Badge", accent: "salmon", settings: [
            { key: "color", type: "color", label: "Badge color", value: "#FF4545" },
            { key: "text", type: "color", label: "Number color", value: "#FFFFFF" },
            { key: "size", type: "range", label: "Size", value: 24, min: 16, max: 36, step: 2, unit: " px" },
            { key: "corner", type: "choice", label: "Corner", value: "right", options: [
                { value: "left", label: "Top left" }, { value: "right", label: "Top right" }] }
        ] }
    ];

    var names = null;              // item name in the player's language -> item id
    var badges = [];
    var labels = new Map();        // shop card -> its name label
    var shop = null, revision = -1;
    var ticks = 0, logLines = 0, lastLog = "", hovered = "", checked = {};

    function get(key) { return settings.get("ctr." + key); }

    function log(text) {
        if (text === lastLog || logLines >= MAX_LOG_LINES) return;
        lastLog = text;
        logLines++;
        $.Msg("[QoLBento] shop: " + text + "\n");
    }

    function plain(text) { return String(text || "").replace(/\s+/g, " ").trim().toLowerCase(); }

    function readNames() {
        names = {};
        Object.keys(COUNTER_DATA.items).forEach(function (item) { names[plain($.Localize("#" + item))] = item; });
    }

    // Hero ids of the other team, or none while our own side is unknown.
    function enemyHeroes(core) {
        var roster = readRoster(child(core, "TopBar")), ids = [];
        if (!roster.own) return ids;
        roster.players.forEach(function (player) {
            if (player.group === roster.own || !alive(player.slot) || player.slot.BHasClass("Empty")) return;
            var badge = child(childByClass(child(player.hero, "HeroImageArea"), "HeroIconContainer"), "HeroBadge");
            var id = alive(badge) ? Number(badge.heroid) : 0;
            if (id > 0) ids.push(id);
        });
        return ids;
    }

    function countFor(item, enemies) {
        var lists = COUNTER_DATA.items[item];
        return enemies.filter(function (id) {
            return lists.some(function (list) { return COUNTER_DATA.heroes[list].indexOf(id) >= 0; });
        }).length;
    }

    function styleBadge(panel, number, count) {
        var size = get("size"), side = get("corner");
        css(panel, { width: size + "px", height: size + "px", borderRadius: size / 2 + "px", backgroundColor: get("color"),
            border: "2px solid #15100E", horizontalAlign: side, verticalAlign: "top", marginTop: "-5px",
            marginLeft: side === "left" ? "-5px" : "0px", marginRight: side === "right" ? "-5px" : "0px" });
        css(number, { color: get("text"), fontSize: Math.round(size * 0.62) + "px", fontWeight: "bold", horizontalAlign: "center", verticalAlign: "center" });
        number.text = String(count);
    }

    function badgeOn(card, count) {
        var badge = badges.filter(function (entry) { return entry.card === card && alive(entry.panel); })[0];
        if (!badge) {
            var old = child(card, BADGE_ID);
            if (alive(old)) old.DeleteAsync(0);
            var panel = css($.CreatePanel("Panel", card, BADGE_ID, { hittest: "false", hittestchildren: "false" }), { ignoreParentFlow: "true", zIndex: "20" });
            badge = { card: card, panel: panel, number: $.CreatePanel("Label", panel, "", { text: "" }), key: "" };
            badges.push(badge);
        }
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

    // Compare with the game's tooltip once per item, so the log shows any difference.
    function checkTooltip(item, card, count) {
        if (checked[item + count] || typeof card.BHasHoverStyle !== "function" || !card.BHasHoverStyle()) return;
        if (hovered !== item) {
            hovered = item;            // give the tooltip one more pass to fill in
            return;
        }
        checked[item + count] = true;
        var list = topPanel().FindChildTraverse(COUNTER_DATA.items[item][0] === "flying" ? "DisabledEnemyFlyingAbilitiesList" : "DisabledEnemyAbilitiesList");
        log(item + " badge " + count + ", tooltip " + (alive(list) ? list.Children().length : "not found"));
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
        if (revision !== settings.revision) ticks = 0;
        revision = settings.revision;
        if (ticks++ % SCAN_TICKS === 0) scan();
    }

    function scan() {
        var enemies = enemyHeroes(hudCore()), keep = [];
        if (enemies.length) {
            if (!names) readNames();
            var cards = shop.FindChildrenWithClassTraverse("mod_view") || [];
            cards.forEach(function (card) {
                var item = alive(card) ? itemOn(card) : undefined, count = item ? countFor(item, enemies) : 0;
                if (!count) return;
                keep.push(card);
                badgeOn(card, count);
                checkTooltip(item, card, count);
            });
            if (cards.length) log(cards.length + " items, " + keep.length + " badges, " + enemies.length + " enemies");
        }
        removeBadges(keep);
    }

    function stop() {
        ticks = 0;
        removeBadges([]);
    }

    function preview(parent) {
        var painters = [["Slowing Hex", 3], ["Vortex Web", 1], ["Other items", 0]].map(function (sample) {
            var cell = css($.CreatePanel("Panel", parent, ""), { width: "33.3%", height: "100%" });
            var card = css($.CreatePanel("Panel", cell, ""), { width: "76px", height: "112px", horizontalAlign: "center", verticalAlign: "center",
                backgroundColor: "#C9B8DC", borderRadius: "3px", overflow: "noclip" });
            css($.CreatePanel("Panel", card, ""), { width: "100%", height: "72px", backgroundColor: "#7A55A8", borderRadius: "3px 3px 0px 0px" });
            css($.CreatePanel("Label", card, "", { text: sample[0] }), { width: "100%", height: "36px", verticalAlign: "bottom", textAlign: "center",
                fontSize: "14px", fontWeight: "bold", color: "#1D1613" });
            if (!sample[1]) return function () { };
            var badge = $.CreatePanel("Panel", card, ""), number = $.CreatePanel("Label", badge, "", { text: "" });
            return function () {
                styleBadge(badge, number, sample[1]);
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
