// Feature: minimap health bars.
// Draws a small health bar above each ally / revealed enemy icon on the minimap.
//
// Pairing and top-bar reading adapted, with changes, from QoL Lock's "Minimap Hero
// Health" module (https://github.com/civo7/QOLLOCK, Apache License 2.0), which
// credits GameBanana mod 725445 for the pairing idea. See NOTICE. Does not need QoL Lock.
//
// Fair play: this only repeats health the game is already drawing in the top bar.
// A bar needs the game's own "HealthVisible" flag on the top-bar card AND an
// "active" (currently shown) minimap icon. If either is missing, nothing is drawn
// and that player's health and position are not even read. This rule is not a
// setting on purpose, and nothing is logged about players.
features.push((function () {
    var MIN_FILL_PX = 2;           // keeps the health visible on a small map
    var RESCAN_TICKS = 4;          // about twice a second
    var LAYER_ID = "MHBLayer";
    var BAR_ID = "MHBBar";
    var FILL_ID = "MHBFill";
    // Classes the game puts on the HUD before a match is live.
    var PRE_MATCH = ["GameStateInit", "GameStateWaitingForPlayersToJoin", "GameStateHeroSelection", "GameStateMatchIntro",
        "GameStateWaitForMapToLoad", "GameStatePreGame", "GameStatePreGameWait"];
    var CLIP = /rect\(\s*(\d+(?:\.\d+)?)%\s*,\s*100(?:\.0+)?%\s*,\s*100(?:\.0+)?%\s*,\s*0(?:\.0+)?%?\s*\)/i;

    var SHOW = [{ value: "always", label: "Always" }, { value: "critical", label: "Critical only" }, { value: "off", label: "Off" }];
    // Two compartments per row, after the preview.
    var GROUPS = [
        { title: "Size & Shape", accent: "nori", settings: [
            { key: "width", type: "range", label: "Width", value: 110, min: 50, max: 200, step: 10, unit: "%" },
            { key: "height", type: "range", label: "Thickness", value: 20, min: 10, max: 60, step: 5, unit: "%" },
            { key: "round", type: "range", label: "Corner radius", value: 100, min: 0, max: 100, step: 10, unit: "%" },
            { key: "gap", type: "range", label: "Gap above icon", value: 4, min: 0, max: 40, step: 2, unit: "%" }
        ] },
        { title: "Allies", accent: "rice", settings: [
            { key: "allyShow", type: "choice", label: "Show bars", value: "always", options: SHOW },
            { key: "allyColor", type: "color", label: "Color", value: "#FFFFFF" }
        ] },
        { title: "Enemies", accent: "salmon", settings: [
            { key: "enemyShow", type: "choice", label: "Show bars", value: "always", options: SHOW },
            { key: "enemyColor", type: "color", label: "Color", value: "#FF4545" }
        ] },
        { title: "Critical Health", accent: "egg", settings: [
            { key: "flash", type: "choice", label: "Flashing border", value: "both", options: [
                { value: "both", label: "Both" }, { value: "enemy", label: "Enemies" },
                { value: "ally", label: "Allies" }, { value: "off", label: "Off" }] },
            { key: "flashColor", type: "color", label: "Flash color", value: "#FFC400" },
            { key: "flashMs", type: "range", label: "Time per flash", value: 350, min: 200, max: 1000, step: 50, unit: " ms" },
            { key: "critical", type: "range", label: "Health threshold", value: 25, min: 5, max: 50, step: 5, unit: "%" }
        ] },
        { title: "Background & Border", accent: "plum", settings: [
            { key: "backColor", type: "color", label: "Background", value: "#000000" },
            { key: "backOpacity", type: "range", label: "Opacity", value: 90, min: 0, max: 100, step: 10, unit: "%" },
            { key: "borderColor", type: "color", label: "Border", value: "#000000" },
            { key: "border", type: "range", label: "Border thickness", value: 1, min: 0, max: 3, step: 1, unit: " px" }
        ] }
    ];

    var ICON_COLORS = { ally: "#FFEFD7", enemy: "#FF410D" };   // the game's own icon colors
    var minimap = context;
    var topBar = null;
    // Bars live in their own layer: QoL Lock rounds and clips player icons, which
    // would cut off anything drawn inside an icon but outside its circle.
    var layer = null;
    var pairs = [];
    var bars = [];                 // every bar we currently own
    var ticks = 0;
    var preMatch = false, zoomed = false;
    var map = null;                // map size and scale, read once per tick
    var live = [];                 // bars on screen, moved on every frame
    var look = null;               // settings in the units the bars need
    var lookRevision = -1;

    function entityOf(panel) {
        if (!alive(panel)) return -1;
        var id = panel.GetAttributeInt("PingableEntity", -1);
        return id >= 0 ? id : -1;
    }

    // allied: true / false once the local player's group is known, else undefined.
    function readCards() {
        var roster = readRoster(topBar), cards = [];
        roster.players.forEach(function (player) {
            if (player.local) return;
            var health = child(childByClass(player.hero, "HeroInnerContent"), "HealthBar");
            var fill = child(child(health, "HealthBar_Contents"), "HealthBar_Fill");
            if (!alive(fill)) return;
            cards.push({ slot: player.slot, hero: player.hero, fill: fill, group: player.group,
                allied: roster.own ? player.group === roster.own : undefined, entity: entityOf(player.hero) });
        });
        return cards;
    }

    function readMarkers() {
        var markers = [];
        minimap.Children().forEach(function (panel) {
            if (!alive(panel) || !panel.BHasClass("player") || !panel.BHasClass("map_button") || panel.BHasClass("localplayer")) return;
            var hover = child(panel, "HoverPanel");
            markers.push({ panel: panel, hover: hover, entity: entityOf(hover) });
        });
        return markers;
    }

    // An entity seen twice is ambiguous: show nothing rather than guess.
    function byEntity(entries) {
        var index = {};
        entries.forEach(function (entry) {
            if (entry.entity < 0) return;
            index[entry.entity] = index.hasOwnProperty(entry.entity) ? null : entry;
        });
        return index;
    }

    // The game drains its bar by clipping the top; the value is sometimes only
    // readable through the raw style attribute.
    function clipText(fill) {
        return String(fill.style.clip || "") || String(fill.GetAttributeString("style", "") || "");
    }

    function isPreMatch() {
        return hudAncestors().some(function (panel) {
            return PRE_MATCH.some(function (name) { return panel.BHasClass(name); });
        });
    }

    function isEnemy(pair) {
        if (pair.card.allied !== undefined) return !pair.card.allied;
        var sources = [pair.marker.panel, pair.card.slot];
        for (var i = 0; i < sources.length; i++) {
            var enemy = sources[i].BHasClass("enemy"), friend = sources[i].BHasClass("friend");
            if (enemy !== friend) return enemy;
        }
        return pair.card.group === "TeamEnemy";
    }

    function readLook() {
        if (lookRevision === settings.revision) return;
        var get = function (key) { return settings.get("mhb." + key); };
        var alpha = Math.round(get("backOpacity") * 2.55).toString(16).toUpperCase();
        look = {
            on: get("on"), critical: get("critical"), flash: get("flash"), flashMs: get("flashMs"), flashColor: get("flashColor"),
            ally: { show: get("allyShow"), color: get("allyColor") }, enemy: { show: get("enemyShow"), color: get("enemyColor") },
            width: get("width") / 100, height: get("height") / 100, gap: get("gap") / 100, round: get("round") / 100,
            border: get("border"), borderColor: get("borderColor"),
            back: get("backColor") + (alpha.length < 2 ? "0" : "") + alpha
        };
        lookRevision = settings.revision;
        // Repaint every bar we already have.
        bars.forEach(function (bar) { bar.color = bar.border = bar.place = bar.size = ""; });
        live = [];
    }

    // How one bar looks right now. Used by the minimap and the settings preview.
    function appearance(side, health) {
        var critical = health <= look.critical;
        var flashes = critical && (look.flash === "both" || look.flash === side);
        var lit = flashes && Math.floor(Date.now() / look.flashMs) % 2 === 0;
        return {
            shown: look.on && health > 0 && (look[side].show === "always" || (look[side].show === "critical" && critical)),
            color: look[side].color,
            // One pixel thicker while flashing, so it stands out.
            border: look.border + (flashes ? 1 : 0),
            borderColor: lit ? look.flashColor : look.borderColor
        };
    }

    // True only while the game itself is showing both the icon and the health.
    function isRevealed(pair) {
        var slot = pair.card.slot, marker = pair.marker.panel;
        return slot.BHasClass("HealthVisible") && !slot.BHasClass("Dead") &&
            marker.BHasClass("active") && !marker.BHasClass("PlayerDead") && marker.visible !== false;
    }

    // Remaining health 0-100, or 0 whenever it must not (or cannot) be shown.
    function visibleHealth(pair) {
        if (!isRevealed(pair)) return 0;
        var text = clipText(pair.card.fill);
        if (text === pair.clip) return pair.health;
        pair.clip = text;
        pair.health = parseHealth(text);
        return pair.health;
    }

    function parseHealth(text) {
        var match = CLIP.exec(text);
        if (!match) return 0;
        var health = 100 - Number(match[1]);
        if (!(health > 0)) return 0;
        return Math.min(100, Math.max(1, Math.round(health)));
    }

    // The map is turned upside down for one team, and QoL Lock's Flip turns it again.
    function isUpsideDown() {
        return minimap.BHasClass("invert_map") !== minimap.BHasClass("qol_minimap_flip_active");
    }

    // Mirrors the scale rules in the game's hud_minimap stylesheet.
    function defaultIconScale() {
        if (minimap.BHasClass("gScoreboardOpen")) return 1.3;
        if (zoomed) {
            return ["zoomLevel9", "zoomLevel10", "zoomLevel11"].some(function (name) { return minimap.BHasClass(name); }) ? 0.2 : 0.3;
        }
        return 1;
    }

    function iconScale(marker) {
        var inline = parseFloat(String(marker.style.preTransformScale2d || ""));
        return inline > 0 ? inline : map.iconScale;
    }

    function readMap() {
        map = { width: minimap.actuallayoutwidth, height: minimap.actuallayoutheight, uiScale: minimap.actualuiscale_y || 1,
            upsideDown: isUpsideDown(), iconScale: defaultIconScale() };
    }

    // Icon box as fractions of the map, or null if the game has not laid it out yet.
    function iconBox(marker) {
        var width = marker.actuallayoutwidth, height = marker.actuallayoutheight;
        if (!(map.width > 0 && map.height > 0 && width > 0 && height > 0)) return null;
        var left = marker.actualxoffset, top = marker.actualyoffset, x = left / map.width, y = top / map.height;
        if (!isFinite(x) || !isFinite(y) || (x === 0 && y === 0)) {
            var text = String(marker.style.position || "") || String(marker.GetAttributeString("style", "") || "");
            var match = /(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%/.exec(text);
            if (!match) return null;
            x = Number(match[1]) / 100;
            y = Number(match[2]) / 100;
        }
        return { x: x, y: y, width: width / map.width, height: height / map.height, left: left, top: top, scale: iconScale(marker) };
    }

    function percent(value) {
        return (value * 100).toFixed(2) + "%";
    }

    function ensureLayer() {
        if (alive(layer)) return;
        bars = [];
        layer = $.CreatePanel("Panel", minimap, LAYER_ID, { hittest: "false", hittestchildren: "false" });
        layer.style.width = "100%";
        layer.style.height = "100%";
        layer.style.ignoreParentFlow = "true";
        layer.style.overflow = "noclip";
        layer.style.zIndex = "101";
    }

    function createBar(marker) {
        var back = $.CreatePanel("Panel", layer, BAR_ID, { hittest: "false" });
        var fill = $.CreatePanel("Panel", back, FILL_ID, { hittest: "false" });
        back.style.horizontalAlign = "left";
        back.style.verticalAlign = "top";
        fill.style.height = "100%";
        back.visible = false;
        var bar = { marker: marker, back: back, fill: fill, health: 0, color: "", side: "", place: "", size: "", border: "" };
        bars.push(bar);
        return bar;
    }

    function barFor(marker) {
        for (var i = 0; i < bars.length; i++) {
            if (bars[i].marker === marker && alive(bars[i].back)) return bars[i];
        }
        return null;
    }

    function paint(bar, health, color) {
        if (bar.color !== color) {
            bar.fill.style.backgroundColor = color;
            bar.back.style.backgroundColor = look.back;
            bar.color = color;
        }
        if (bar.health === health) return;
        if (health > 0) bar.fill.style.width = health + "%";
        if ((bar.health > 0) !== (health > 0)) bar.back.visible = health > 0;
        bar.health = health;
    }

    function paintBorder(bar, style) {
        var border = style.border + "px solid " + style.borderColor;
        if (bar.border === border) return;
        bar.back.style.border = border;
        bar.border = border;
    }

    function place(bar, box, style) {
        var upsideDown = map.upsideDown, scale = box.scale;
        var width = box.width * scale * look.width, height = box.height * scale * look.height;
        var centerX = box.x + box.width / 2, centerY = box.y + box.height / 2;
        var reach = box.height * scale * (0.5 + look.gap);
        // The border is drawn inside the panel: grow it so the fill keeps its size.
        var uiScale = map.uiScale, grow = 2 * (style.border - 1) * uiScale;
        width += grow / map.width;
        height += grow / map.height;
        var top = upsideDown ? centerY + reach : centerY - reach - height;
        var position = percent(centerX - width / 2) + " " + percent(top) + " 0px";
        if (bar.place !== position) {
            bar.back.style.position = position;
            bar.place = position;
        }
        var size = percent(width) + "|" + percent(height) + "|" + map.height + "|" + style.border + "|" + look.round;
        if (bar.size !== size) {
            bar.back.style.width = percent(width);
            bar.back.style.height = percent(height);
            var minimum = MIN_FILL_PX + 2 * style.border;
            bar.back.style.minHeight = minimum + "px";
            // Half the bar's height gives fully rounded ends at any map size.
            var pixels = height * map.height / uiScale;
            var radius = (Math.max(minimum, pixels) / 2 * look.round).toFixed(1) + "px";
            bar.back.style.borderRadius = radius;
            bar.fill.style.borderRadius = radius;
            bar.size = size;
        }
        var side = upsideDown ? "right" : "left";
        if (bar.side !== side) {
            bar.fill.style.horizontalAlign = side;
            bar.side = side;
        }
    }

    function rescan() {
        var cards = readCards(), markers = readMarkers();
        var cardIndex = byEntity(cards), markerIndex = byEntity(markers);
        pairs = [];
        Object.keys(cardIndex).forEach(function (entity) {
            if (cardIndex[entity] && markerIndex[entity]) pairs.push({ card: cardIndex[entity], marker: markerIndex[entity] });
        });
        // Remove bars from icons that are gone or now belong to nobody we can name.
        bars = bars.filter(function (bar) {
            var used = alive(bar.back) && pairs.some(function (pair) { return pair.marker.panel === bar.marker; });
            if (!used && alive(bar.back)) {
                bar.back.visible = false;
                bar.back.DeleteAsync(0);
            }
            return used;
        });
    }

    // The game can recycle icons and cards, so re-check identity on every tick.
    function stillPaired(pair) {
        return alive(pair.card.slot) && alive(pair.card.hero) && alive(pair.card.fill) &&
            alive(pair.marker.panel) && alive(pair.marker.hover) &&
            !pair.card.slot.BHasClass("LocalPlayer") && !pair.marker.panel.BHasClass("localplayer") &&
            entityOf(pair.card.hero) === pair.card.entity && entityOf(pair.marker.hover) === pair.card.entity;
    }

    // Returns true while bars are on screen, so follow() keeps them on their icons.
    function update() {
        readLook();
        live = [];
        if (ticks++ % RESCAN_TICKS === 0) {
            preMatch = isPreMatch();
            zoomed = hudAncestors().some(function (panel) { return panel.BHasClass("useZoomedMinimap"); });
            pairs = [];                // look at everything again below
        }
        if (!look.on || preMatch) {
            hideAll();
            return false;
        }
        if (!alive(topBar)) topBar = child(hudCore(), "TopBar");
        ensureLayer();
        if (!pairs.length || !pairs.every(stillPaired)) rescan();
        readMap();
        pairs.forEach(function (pair) {
            var health = visibleHealth(pair);
            var side = isEnemy(pair) ? "enemy" : "ally", style = appearance(side, health);
            if (!style.shown) health = 0;
            var box = health > 0 ? iconBox(pair.marker.panel) : null;
            if (!box) health = 0;
            var bar = barFor(pair.marker.panel);
            if (!bar && health > 0) bar = createBar(pair.marker.panel);
            if (!bar) return;
            if (box) {
                place(bar, box, style);
                paintBorder(bar, style);
                live.push({ pair: pair, bar: bar, side: side, health: health, box: box });
            }
            paint(bar, health, style.color);
        });
        return live.length > 0;
    }

    // Between ticks: hide at once what the game hides, and move only what moved.
    function follow() {
        live = live.filter(function (entry) {
            var marker = entry.pair.marker.panel, bar = entry.bar;
            if (!alive(marker) || !alive(entry.pair.card.slot) || !alive(bar.back)) return false;
            if (!isRevealed(entry.pair)) {
                paint(bar, 0, bar.color);
                return false;
            }
            var style = appearance(entry.side, entry.health), left = marker.actualxoffset, top = marker.actualyoffset;
            if ((left !== entry.box.left || top !== entry.box.top) && (left || top)) {
                entry.box.x = left / map.width;
                entry.box.y = top / map.height;
                entry.box.left = left;
                entry.box.top = top;
                place(bar, entry.box, style);
            }
            paintBorder(bar, style);
            return true;
        });
        return live.length > 0;
    }

    function hideAll() {
        bars.forEach(function (bar) {
            if (!alive(bar.back) || bar.health === 0) return;
            bar.back.visible = false;
            bar.health = 0;
        });
    }

    // Never leave a stale value on screen after a failure.
    function stop() {
        hideAll();
        pairs = [];
        live = [];
        ticks = 0;
    }

    function randomHeroes(count) {
        var pool = HEROES.map(function (hero) { return hero.icon; }), picked = [];
        while (picked.length < count) picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        return picked;
    }

    // Sample icons for the settings window, with different heroes each time. Returns a function that repaints them.
    function preview(parent) {
        var ICON = 48, BASE = 34;     // fits the largest bar in the strip
        var samples = [["ally", "Ally", 80], ["ally", "Ally, critical", 15], ["enemy", "Enemy", 60], ["enemy", "Enemy, critical", 15]];
        var heroes = randomHeroes(samples.length);
        var draw = samples.map(function (sample, index) {
            var side = sample[0], health = sample[2];
            var cell = css($.CreatePanel("Panel", parent, ""), { width: "25%", height: "100%", flowChildren: "none" });
            var icon = css($.CreatePanel("Panel", cell, ""), { width: ICON + "px", height: ICON + "px", borderRadius: "50%",
                horizontalAlign: "center", verticalAlign: "bottom", marginBottom: BASE + "px", backgroundColor: ICON_COLORS[side] });
            gameImage(icon, "heroes/" + heroes[index] + "_mm", { width: "80%", height: "80%", horizontalAlign: "center", verticalAlign: "center" });
            var back = css($.CreatePanel("Panel", cell, ""), { horizontalAlign: "center", verticalAlign: "bottom" });
            var fill = css($.CreatePanel("Panel", back, ""), { height: "100%", width: health + "%", horizontalAlign: "left" });
            var name = css($.CreatePanel("Label", cell, "", { text: sample[1] }), { horizontalAlign: "center", verticalAlign: "bottom",
                fontSize: "14px", color: "#F3EAD899" });
            return function () {
                var style = appearance(side, health);
                back.visible = style.shown;
                name.style.opacity = style.shown ? "1" : "0.4";
                var grow = 2 * (style.border - 1), height = Math.max(MIN_FILL_PX + 2 * style.border, ICON * look.height + grow);
                var radius = (height / 2 * look.round).toFixed(1) + "px";
                css(back, { width: (ICON * look.width + grow).toFixed(1) + "px", height: height.toFixed(1) + "px", borderRadius: radius,
                    marginBottom: (BASE + ICON * (1 + look.gap)).toFixed(1) + "px", backgroundColor: look.back,
                    border: style.border + "px solid " + style.borderColor });
                css(fill, { backgroundColor: style.color, borderRadius: radius });
            };
        });
        return function () {
            readLook();
            draw.forEach(function (paintSample) { paintSample(); });
        };
    }

    return { id: "mhb", title: "Minimap Health Bars", summary: "Health above the icons on the minimap",
        toggle: { key: "on", type: "toggle", value: true }, groups: GROUPS, tick: update, frame: follow, stop: stop, preview: preview };
})());
