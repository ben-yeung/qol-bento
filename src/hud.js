// Shared readers for the game's HUD.

function hudCore() {
    return ancestor(context, function (panel) { return panel.BHasClass("HudCore"); });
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
// player's group, or null. Players can spawn on either side, and the TeamFriendly /
// TeamEnemy names do not follow them, so sides come from sharing that group.
function readRoster(topBar) {
    var roster = { own: null, players: [] }, teams = child(topBar, "TeamsContainer");
    ["TeamFriendly", "TeamEnemy"].forEach(function (group) {
        var container = child(child(child(teams, group), "PlayerContents"), "PlayersContainer");
        if (!alive(container)) return;
        container.Children().forEach(function (slot) {
            if (!alive(slot) || slot.paneltype !== "CitadelHudTopBarPlayer") return;
            var local = slot.BHasClass("LocalPlayer");
            if (local) roster.own = group;
            roster.players.push({ slot: slot, hero: child(child(slot, "PlayerDetailsContainer"), "HeroContents"), group: group, local: local });
        });
    });
    return roster;
}
