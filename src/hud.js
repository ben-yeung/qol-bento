// Shared readers for the game's HUD.

var hudParents = null, hudCorePanel = null;

// Every panel from ours up to the top. It never changes once the HUD is assembled,
// so remember it, but not before: our script can start while it is still being built.
function hudAncestors() {
    if (hudParents) return hudParents;
    var parents = [];
    ancestor(context, function (panel) { parents.push(panel); return false; });
    if (parents.some(function (panel) { return panel.BHasClass("HudCore"); })) hudParents = parents;
    return parents;
}

function hudCore() {
    if (!alive(hudCorePanel)) hudCorePanel = hudAncestors().filter(function (panel) { return panel.BHasClass("HudCore"); })[0] || null;
    return hudCorePanel;
}

function childByClass(parent, name) {
    if (!alive(parent)) return null;
    var children = parent.Children();
    for (var i = 0; i < children.length; i++) {
        if (alive(children[i]) && children[i].BHasClass(name)) return children[i];
    }
    return null;
}

// Every player on the top bar: { slot, hero, group, local }. own is the local
// player's group, or null. friendly is the group the game styles as friendly.
// Players can spawn on either side, and the TeamFriendly / TeamEnemy names do not
// follow them, so sides come from sharing that group.
function readRoster(topBar) {
    var roster = { own: null, friendly: null, players: [] }, teams = child(topBar, "TeamsContainer");
    ["TeamFriendly", "TeamEnemy"].forEach(function (group) {
        var team = child(teams, group), container = child(child(team, "PlayerContents"), "PlayersContainer");
        if (!alive(container)) return;
        if (team.BHasClass("friend")) roster.friendly = group;
        container.Children().forEach(function (slot) {
            if (!alive(slot) || slot.paneltype !== "CitadelHudTopBarPlayer") return;
            var local = slot.BHasClass("LocalPlayer");
            if (local) roster.own = group;
            roster.players.push({ slot: slot, hero: child(child(slot, "PlayerDetailsContainer"), "HeroContents"), group: group, local: local });
        });
    });
    return roster;
}

// An image that ships with Deadlock, such as "heroes/haze_mm".
function gameImage(parent, path, styles) {
    return css($.CreatePanel("Image", parent, "", { src: "s2r://panorama/images/" + path + "_psd.vtex", scaling: "cover", hittest: "false" }), styles);
}
