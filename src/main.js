// The menu row and the one loop that drives everything.

var FRAME_SECONDS = 0.03;           // bars follow moving icons, so keep this short
var TICK_SECONDS = 0.12;            // everything else
var FRAMES_PER_TICK = 3;            // frames between two ticks while something moves
var MENU_CHECK_TICKS = 5;
var ROW_ID = "QoLBentoRow";
var ROW_HEIGHT_MENU = 32;           // same as the game's own small rows
var MENU_BOTTOM = 132;              // the game's empty space below "Exit Deadlock"
var menuRow = null;
var ticksSinceStart = 0;
var framesLeft = 0;
var moving = [];                    // features that want frame() until the next tick

function findMenu() {
    var hud = ancestor(context, function (panel) { return alive(panel.FindChild("EscapeMenu")); });
    return hud ? hud.FindChild("EscapeMenu") : null;
}

// Adds our row above the game's own Settings row. It is added to the live menu, not
// by replacing the menu's layout file, so it works next to QoL Lock's own row.
function ensureMenuRow() {
    if (alive(menuRow)) return;
    var menu = findMenu(), options = alive(menu) ? menu.FindChildTraverse("SubOptions") : null;
    if (!alive(options)) return;
    var old = options.FindChild(ROW_ID);
    if (alive(old)) old.DeleteAsync(0);
    var row = css($.CreatePanel("Panel", options, ROW_ID, { hittest: "false" }), { flowChildren: "right", overflow: "noclip", height: ROW_HEIGHT_MENU + "px" }), name, icon;
    menuRow = row;
    button(row, { flowChildren: "right" }, function () {
        if (bento) closeWindow(); else openWindow(menu);
    }, function (panel, hovered) {
        // Same look as the game's Settings row, with an icon like the gear on QoL Lock's.
        if (!name) {
            name = label(panel, "QOL BENTO", { fontSize: "24px", height: "32px", paddingTop: "2px", fontWeight: "bold", fontFamily: TITLE_FONT });
            icon = image(panel, "bento_mono", 20, { marginLeft: "8px" });
        }
        icon.style.washColor = hovered ? "#4DD883" : "#FFEFD7";
        icon.style.opacity = hovered ? "1" : "0.35";
        name.style.color = hovered ? "#4DD88366" : "#FFEFD744";
    });
    var gameSettings = options.FindChildTraverse("settings");
    if (alive(gameSettings)) options.MoveChildBefore(row, gameSettings.GetParent());
    // The menu's groups are all placed separately from the bottom or top, so growing
    // upwards would run into them. Use the empty space below instead: everything above
    // our row stays exactly where the game puts it.
    options.style.marginBottom = MENU_BOTTOM - ROW_HEIGHT_MENU + "px";
}

function run(feature, action) {
    var busy = false;
    if (!guard(feature.id, function () { busy = action(); })) guard(feature.id + " stop", feature.stop);
    return busy === true;
}

function loop() {
    if (!alive(context)) return;
    if (framesLeft > 0) {
        framesLeft--;
        moving = moving.filter(function (feature) { return run(feature, feature.frame); });
    } else {
        moving = features.filter(function (feature) { return run(feature, feature.tick) && !!feature.frame; });
        if (ticksSinceStart++ % MENU_CHECK_TICKS === 0) guard("menu", ensureMenuRow);
        if (moving.length || bento) framesLeft = FRAMES_PER_TICK;
    }
    if (bento && !guard("window", tickWindow)) guard("window close", closeWindow);
    if (!moving.length && !bento) framesLeft = 0;
    $.Schedule(moving.length || bento ? FRAME_SECONDS : TICK_SECONDS, loop);
}

function start() {
    if (!alive(context)) return;
    if (!hudCore()) {
        $.Schedule(TICK_SECONDS, start);
        return;
    }
    loadSettings();
    guard("storage", startStorage);
    $.Msg("[QoLBento] loaded " + VERSION + "\n");
    loop();
}

start();
