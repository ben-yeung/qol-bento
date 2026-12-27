// The menu row and the one loop that drives everything.

var TICK_SECONDS = 0.03;            // bars follow moving icons, so keep this short
var MENU_CHECK_TICKS = 15;
var ROW_ID = "QoLBentoRow";
var menuRow = null;
var ticksSinceStart = 0;

function findMenu() {
    var hud = ancestor(context, function (panel) { return alive(panel.FindChild("EscapeMenu")); });
    return hud ? hud.FindChild("EscapeMenu") : null;
}

// Adds our row above the game's own Settings row. It is added to the live menu, not
// by replacing the menu's layout file, so it works next to QoL Lock's own row.
function ensureMenuRow() {
    if (alive(menuRow)) {
        makeRoom(menuRow.GetParent());
        return;
    }
    var menu = findMenu(), options = alive(menu) ? menu.FindChildTraverse("SubOptions") : null;
    if (!alive(options)) return;
    var old = options.FindChild(ROW_ID);
    if (alive(old)) old.DeleteAsync(0);
    var row = css($.CreatePanel("Panel", options, ROW_ID, { hittest: "false" }), { flowChildren: "right", overflow: "noclip" }), name;
    menuRow = row;
    button(row, {}, function () {
        if (bento) closeWindow(); else openWindow(menu);
    }, function (panel, hovered) {
        // Same look as the game's Settings row.
        if (!name) name = label(panel, "QOL BENTO", { fontSize: "24px", height: "32px", paddingTop: "2px", fontWeight: "bold", fontFamily: TITLE_FONT });
        name.style.color = hovered ? "#4DD88366" : "#FFEFD744";
    });
    var gameSettings = options.FindChildTraverse("settings");
    if (alive(gameSettings)) options.MoveChildBefore(row, gameSettings.GetParent());
}

// "Change hero" sits right above these rows. Lift it if the extra row reaches it.
function makeRoom(options) {
    var changeHero = options.GetParent() && options.GetParent().FindChild("changehero");
    var scale = options.actualuiscale_y || 1, height = options.actuallayoutheight / scale;
    if (!alive(changeHero) || !(height > 0 && height < 1000)) return;
    var margin = Math.max(280, Math.round(height + 132)) + "px";
    if (menuRow.lifted === margin) return;
    changeHero.style.marginBottom = margin;
    menuRow.lifted = margin;
}

function tick() {
    if (!alive(context)) return;
    features.forEach(function (feature) {
        if (!guard(feature.id, feature.tick)) guard(feature.id + " stop", feature.stop);
    });
    if (ticksSinceStart++ % MENU_CHECK_TICKS === 0) guard("menu", ensureMenuRow);
    if (!guard("window", tickWindow)) guard("window close", closeWindow);
    $.Schedule(TICK_SECONDS, tick);
}

loadSettings();
$.Msg("[QoLBento] loaded " + VERSION + "\n");
tick();
