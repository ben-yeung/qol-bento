// Custom reminders: the player's own list of items, each with the heroes to buy it
// against. The list is one setting, stored as item codes and hero ids, such as
// "counterspell.31.64" (Counterspell against Lash and Drifter). The storage page only
// accepts letters, digits and dots, so item codes have no underscores.
var NO_REMINDERS = "none";           // an emptied list, as opposed to the default one
var MAX_REMINDER_TEXT = 3000;        // keeps the whole settings code below the page's 4000

function itemCode(item) { return item.id.replace("upgrade_", "").replace(/_/g, ""); }

function findIn(list, test) {
    for (var i = 0; i < list.length; i++) if (test(list[i])) return list[i];
    return null;
}

// Name in the player's language, or the English one if the game has none.
function gameName(id, english) {
    var token = "#" + id, text = String($.Localize(token) || "");
    return !text || text === token || text === id ? english : text;
}

// [{ item, heroes: [hero] }]. Anything unknown is left out.
function readReminders(text) {
    var list = [], current = null;
    String(text).split(".").forEach(function (part) {
        if (/^\d+$/.test(part)) {
            var hero = findIn(HEROES, function (entry) { return entry.id === Number(part); });
            if (current && hero && current.heroes.indexOf(hero) < 0) current.heroes.push(hero);
            return;
        }
        var item = findIn(SHOP_ITEMS, function (entry) { return itemCode(entry) === part; });
        current = item && findIn(list, function (entry) { return entry.item === item; });
        if (item && !current) list.push(current = { item: item, heroes: [] });
    });
    return list;
}

function writeReminders(list) {
    return list.map(function (entry) {
        return [itemCode(entry.item)].concat(entry.heroes.map(function (hero) { return hero.id; })).join(".");
    }).join(".") || NO_REMINDERS;
}

function cleanReminders(value) {
    if (value === NO_REMINDERS) return value;
    var list = readReminders(value), text = writeReminders(list);
    return list.length && text.length <= MAX_REMINDER_TEXT ? text : undefined;
}

// ---- Editor in the settings window --------------------------------------------
// One row per item with its heroes. Pickers are only built while they are open.
var ENEMY_ICON = "#FF410D", PICKER_ICON = "#4A3F38";
var ITEM_TYPES = [["weapon", "Weapon"], ["vitality", "Vitality"], ["spirit", "Spirit"]];

function removePanel(panel) {
    if (!alive(panel)) return;
    panel.visible = false;
    panel.DeleteAsync(0);
}

function byName(a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; }

// A line of text that names what the mouse is on, as icons have no names, and falls
// back to a resting text. Only the button that spoke last may clear it.
function hoverHint(panel) {
    var speaker = null, resting = "";
    return {
        say: function (owner, hovered, words) {
            if (hovered) {
                speaker = owner;
                panel.text = words;
            } else if (speaker === owner) {
                speaker = null;
                panel.text = resting;
            }
        },
        rest: function (words, now) {
            resting = words;
            if (now) speaker = null;
            if (!speaker) panel.text = words;
        }
    };
}

function heroIcon(parent, hero, size, activate, paint) {
    var face;
    return button(parent, { width: size + "px", height: size + "px", borderRadius: size / 2 + "px", marginRight: "6px", marginBottom: "6px" }, activate, function (panel, hovered) {
        if (!face) face = gameImage(panel, "heroes/" + hero.icon + "_mm", { width: "82%", height: "82%", horizontalAlign: "center", verticalAlign: "center" });
        paint(panel, face, hovered);
    });
}

CONTROLS.reminders = function (parent, key, setting, accent) {
    var ADDING = "+";
    var rows = [], open = "", itemPicker = null;
    label(parent, "Adds 1 to an item's badge for each of its heroes on the enemy team.", { fontSize: "15px", color: MUTED, marginBottom: "8px", horizontalAlign: "left" });
    var rowList = box(parent, { width: "100%", height: "fit-children", flowChildren: "down" });
    var foot = box(parent, { width: "100%", height: "40px", flowChildren: "right", marginLeft: "-4px" });
    var paintAdd = textButton(foot, "+ Add Item", function () { show(ADDING); }, function () { return open === ADDING; }, accent);
    var full = label(foot, "", { fontSize: "15px", color: PALETTE.salmon, marginLeft: "14px" });
    var itemHolder = box(parent, { width: "100%", height: "fit-children", flowChildren: "down" });

    function current() { return readReminders(settings.get(key)); }

    // Pickers close when their button is pressed again.
    function show(next) {
        open = open === next ? "" : next;
        sync();
    }

    function save(list) {
        full.text = changeSetting(key, setting, writeReminders(list)) ? "" : "The list is full.";
        sync();
    }

    function toggleHero(item, hero) {
        var list = current(), entry = findIn(list, function (other) { return other.item === item; });
        if (!entry) return;
        var at = entry.heroes.indexOf(hero);
        if (at < 0) entry.heroes.push(hero); else entry.heroes.splice(at, 1);
        save(list);
    }

    function addItem(item) {
        var list = current();
        open = item.id;
        if (findIn(list, function (entry) { return entry.item === item; })) sync();
        else save(list.concat({ item: item, heroes: [] }));
    }

    function deleteItem(item) {
        if (open === item.id) open = "";
        save(current().filter(function (entry) { return entry.item !== item; }));
    }

    function createRow(item) {
        var row = { item: item, heroes: null, chosen: [], picker: null, repaint: [], panel: null };
        row.panel = box(rowList, { width: "100%", height: "fit-children", flowChildren: "down", borderTop: "1px solid " + FAINT });
        var line = box(row.panel, { width: "100%", height: "fit-children", flowChildren: "right", padding: "8px 0px 4px 0px" });
        gameImage(line, item.art, { width: "44px", height: "44px", borderRadius: "6px", marginRight: "12px" });
        var text = box(line, { width: "156px", height: "44px", flowChildren: "down" });
        label(text, gameName(item.id, item.name), { width: "100%", fontSize: "17px", height: "24px", whiteSpace: "nowrap", textOverflow: "shrink" });
        var hint = hoverHint(label(text, "", { width: "100%", fontSize: "14px", height: "20px", color: MUTED, whiteSpace: "nowrap", textOverflow: "shrink" }));
        var holder = box(line, { width: "644px", height: "fit-children" }), icons = null;
        iconButton(line, function () { deleteItem(item); }, function (panel) { return image(panel, "trash", 22, { horizontalAlign: "center" }); });

        function drawHeroes(heroes) {
            removePanel(icons);
            icons = box(holder, { width: "100%", height: "fit-children", flowChildren: "right-wrap" });
            heroes.forEach(function (hero) {
                var cross;
                heroIcon(icons, hero, 40, function () { toggleHero(item, hero); }, function (panel, face, hovered) {
                    if (!cross) cross = image(panel, "close", 24, { horizontalAlign: "center" });
                    panel.style.backgroundColor = hovered ? PICKER_ICON : ENEMY_ICON;
                    face.style.opacity = hovered ? "0.35" : "1";
                    cross.style.opacity = hovered ? "1" : "0";
                    hint.say(panel, hovered, "Remove " + gameName(hero.key, hero.name));
                });
            });
            var plus;
            row.paintPlus = button(icons, { width: "40px", height: "40px", borderRadius: "20px" }, function () { show(item.id); }, function (panel, hovered) {
                if (!plus) plus = label(panel, "", { fontSize: "24px", horizontalAlign: "center" });
                plus.text = open === item.id ? "-" : "+";
                panel.style.backgroundColor = hovered ? "#F3EAD833" : FAINT;
                hint.say(panel, hovered, open === item.id ? "Close hero list" : "Add heroes");
            });
        }

        function drawPicker() {
            row.picker = box(row.panel, { width: "100%", height: "fit-children", flowChildren: "right-wrap", backgroundColor: PALETTE.well, borderRadius: "8px", padding: "10px 4px 4px 10px", marginBottom: "10px" });
            row.repaint = HEROES.map(function (hero) { return { hero: hero, name: gameName(hero.key, hero.name) }; }).sort(byName).map(function (entry) {
                return heroIcon(row.picker, entry.hero, 44, function () { toggleHero(item, entry.hero); }, function (panel, face, hovered) {
                    var on = row.chosen.indexOf(entry.hero) >= 0;
                    panel.style.backgroundColor = on ? ENEMY_ICON : PICKER_ICON;
                    face.style.opacity = on || hovered ? "1" : "0.5";
                    hint.say(panel, hovered, (on ? "Remove " : "Add ") + entry.name);
                });
            });
        }

        row.update = function (heroes) {
            var ids = heroes.map(function (hero) { return hero.id; }).join();
            row.chosen = heroes;
            if (row.heroes !== ids) {
                row.heroes = ids;
                hint.rest(ids ? heroes.length + (heroes.length === 1 ? " hero" : " heroes") : "Pick a hero", true);
                drawHeroes(heroes);
            }
            row.paintPlus();
            if (open === item.id && !row.picker) {
                drawPicker();
            } else if (open !== item.id && row.picker) {
                removePanel(row.picker);
                row.picker = null;
                row.repaint = [];
            }
            row.repaint.forEach(function (repaint) { repaint(); });
        };
        return row;
    }

    function createItemPicker() {
        var panel = box(itemHolder, { width: "100%", height: "fit-children", flowChildren: "down", backgroundColor: PALETTE.well, borderRadius: "8px", padding: "10px 4px 4px 10px", marginBottom: "8px" });
        var head = box(panel, { width: "100%", height: "38px", flowChildren: "right" }), type = ITEM_TYPES[0][0], grid = null, repaints = [];
        var items = SHOP_ITEMS.map(function (item) { return { item: item, name: gameName(item.id, item.name) }; });
        label(head, "Search", { fontSize: "15px", color: MUTED, marginRight: "10px" });
        var search = textEntry(head, { width: "220px", marginRight: "10px", backgroundColor: PALETTE.compartment }, draw);
        search.SetPanelEvent("ontextentrychange", function () { guard("settings", draw); });
        var tabs = ITEM_TYPES.map(function (entry) {
            return textButton(head, entry[1], function () {
                type = entry[0];
                search.text = "";
                draw();
            }, function () { return !query() && type === entry[0]; }, accent);
        });
        var hint = hoverHint(label(head, "", { fontSize: "16px", marginLeft: "16px" })), drawn = null;

        function query() { return String(search.text || "").trim().toLowerCase(); }

        // A search looks through all three types.
        function draw() {
            var words = query(), wanted = words ? "?" + words : type;
            tabs.forEach(function (repaint) { repaint(); });
            if (drawn === wanted) return;
            drawn = wanted;
            removePanel(grid);
            grid = box(panel, { width: "100%", height: "fit-children", flowChildren: "right-wrap" });
            var found = items.filter(function (entry) { return words ? entry.name.toLowerCase().indexOf(words) >= 0 : entry.item.type === type; });
            hint.rest(found.length ? "" : "No items found", true);
            repaints = found.map(function (entry) {
                var art;
                return button(grid, { width: "50px", height: "50px", borderRadius: "6px", marginRight: "6px", marginBottom: "6px" }, function () { addItem(entry.item); }, function (tile, hovered) {
                    if (!art) art = gameImage(tile, entry.item.art, { width: "100%", height: "100%", borderRadius: "6px" });
                    var added = !!findIn(rows, function (row) { return row.item === entry.item; });
                    art.style.opacity = added ? "0.3" : "1";
                    tile.style.border = "2px solid " + (hovered ? accent : "#00000000");
                    hint.say(tile, hovered, entry.name + (added ? " (added)" : ""));
                });
            });
        }
        draw();
        guard("focus", function () { search.SetFocus(); });
        return { panel: panel, repaint: function () { repaints.forEach(function (repaint) { repaint(); }); } };
    }

    function sync() {
        var list = current();
        rows = rows.filter(function (row) {
            if (findIn(list, function (entry) { return entry.item === row.item; })) return true;
            removePanel(row.panel);
            return false;
        });
        list.forEach(function (entry) {
            var row = findIn(rows, function (other) { return other.item === entry.item; });
            if (!row) rows.push(row = createRow(entry.item));
            row.update(entry.heroes);
        });
        if (open !== ADDING && open && !findIn(rows, function (row) { return row.item.id === open; })) open = "";
        if (open === ADDING && !itemPicker) {
            itemPicker = createItemPicker();
        } else if (open !== ADDING && itemPicker) {
            removePanel(itemPicker.panel);
            itemPicker = null;
        }
        if (itemPicker) itemPicker.repaint();
        paintAdd();
    }

    return sync;
};
