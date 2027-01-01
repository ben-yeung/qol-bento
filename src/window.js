// The settings window: a dark lacquer bento box. Each feature is a section that
// expands into one compartment per group of settings.
// It is built from the features' setting lists, so a new feature needs no UI code.
// Styles are set from script because the mod ships no stylesheet of its own.

var PALETTE = {
    lacquer: "#15100EF7", rim: "#7A2A22", section: "#1F1814", compartment: "#2B221D", well: "#15100E",
    rice: "#F3EAD8", salmon: "#F0876A", nori: "#7FA37A", egg: "#F2C14E", plum: "#C8506A"
};
var TEXT = PALETTE.rice, MUTED = "#F3EAD899", FAINT = "#F3EAD81F";
var TITLE_FONT = "VALVEPulp, Noto Sans, sans-serif";
var WINDOW_ID = "QoLBentoWindow";
var SWATCHES = ["#FFFFFF", "#7FE0A0", "#5AB4FF", "#B98CFF", "#FFC400", "#FF4545", "#000000"];
var IMAGES = "s2r://panorama/images/qol_bento/";
var BODY_HEIGHT = 860, BODY_HEIGHT_WITH_CODE = 764;   // the whole window has to fit a 1080 high screen
var CONTENT_WIDTH = 960, SCROLL_GUTTER = 16, COLUMN_WIDTH = 462, LABEL_WIDTH = 140, ROW_HEIGHT = 38, GAP = 12;

function box(parent, styles, id) {
    return css($.CreatePanel("Panel", parent, id || "", { hittest: "false" }), styles);
}

function label(parent, text, styles) {
    var panel = $.CreatePanel("Label", parent, "", { text: text, hittest: "false" });
    return css(panel, { color: TEXT, fontSize: "17px", verticalAlign: "center" }) && css(panel, styles || {});
}

// paint(hovered) styles the button; call it again after a change.
function button(parent, styles, activate, paint) {
    var panel = css($.CreatePanel("Button", parent, ""), styles), hovered = false;
    var repaint = function () { if (paint) paint(panel, hovered); };
    panel.SetPanelEvent("onactivate", function () { guard("settings", activate); });
    panel.SetPanelEvent("onmouseover", function () { hovered = true; repaint(); });
    panel.SetPanelEvent("onmouseout", function () { hovered = false; repaint(); });
    repaint();
    return repaint;
}

function textButton(parent, text, activate, isOn, accent) {
    var name;
    return button(parent, { height: "28px", borderRadius: "6px", marginLeft: "4px", verticalAlign: "center" }, activate, function (panel, hovered) {
        if (!name) name = label(panel, text, { fontSize: "15px", margin: "0px 10px 0px 10px", horizontalAlign: "center" });
        var on = isOn && isOn();
        panel.style.backgroundColor = on ? accent : hovered ? "#F3EAD833" : FAINT;
        name.style.color = on ? PALETTE.well : TEXT;
    });
}

function textEntry(parent, styles, submit) {
    var entry = css($.CreatePanel("TextEntry", parent, ""), { height: "28px", padding: "4px 8px 4px 8px", fontSize: "15px", color: TEXT,
        backgroundColor: PALETTE.well, border: "1px solid " + FAINT, borderRadius: "6px", verticalAlign: "center" });
    entry.maxchars = 4000;
    entry.SetPanelEvent("oninputsubmit", function () { guard("settings", submit); });
    // The text is drawn by a label inside, which other styles can color on their own.
    ["TextEntryContents", "Contents"].forEach(function (id) {
        var contents = entry.FindChildTraverse(id);
        if (alive(contents)) contents.style.color = TEXT;
    });
    return css(entry, styles);
}

function image(parent, name, size, styles) {
    var panel = $.CreatePanel("Image", parent, "", { src: IMAGES + name + ".vsvg", scaling: "stretch-to-fit-preserve-aspect", hittest: "false" });
    return css(css(panel, { width: size + "px", height: size + "px", verticalAlign: "center" }), styles || {});
}

// ---- One control per setting type. Each returns a function that refreshes it. ----
var CONTROLS = {
    toggle: function (parent, key, setting, accent) {
        var knob;
        return button(parent, { width: "46px", height: "24px", borderRadius: "12px", marginLeft: "4px", verticalAlign: "center" }, function () {
            changeSetting(key, setting, !settings.get(key));
        }, function (panel, hovered) {
            if (!knob) knob = box(panel, { width: "18px", height: "18px", borderRadius: "9px", margin: "0px 3px 0px 3px", verticalAlign: "center" });
            var on = settings.get(key);
            panel.style.backgroundColor = on ? accent : hovered ? "#F3EAD833" : FAINT;
            css(knob, { horizontalAlign: on ? "right" : "left", backgroundColor: on ? PALETTE.well : MUTED });
        });
    },
    choice: function (parent, key, setting, accent) {
        var repaints = setting.options.map(function (option) {
            return textButton(parent, option.label, function () { changeSetting(key, setting, option.value); },
                function () { return settings.get(key) === option.value; }, accent);
        });
        return function () { repaints.forEach(function (repaint) { repaint(); }); };
    },
    // Steps you can click, with - and + at the ends.
    range: function (parent, key, setting, accent) {
        var steps = Math.round((setting.max - setting.min) / setting.step), repaints = [];
        var stepButton = function (text, direction) {
            textButton(parent, text, function () { changeSetting(key, setting, settings.get(key) + direction * setting.step); });
        };
        stepButton("-", -1);
        var track = box(parent, { width: "150px", height: "28px", flowChildren: "right", marginLeft: "8px", marginRight: "4px", verticalAlign: "center" });
        for (var i = 1; i <= steps; i++) {
            (function (value) {
                var bar;
                repaints.push(button(track, { width: (100 / steps).toFixed(3) + "%", height: "100%" }, function () {
                    changeSetting(key, setting, value);
                }, function (panel, hovered) {
                    if (!bar) bar = box(panel, { width: "100%", height: "10px", marginRight: "2px", borderRadius: "2px", verticalAlign: "center" });
                    bar.style.backgroundColor = settings.get(key) >= value ? accent : hovered ? "#F3EAD855" : FAINT;
                }));
            })(setting.min + i * setting.step);
        }
        stepButton("+", 1);
        var value = label(parent, "", { width: "62px", textAlign: "right", fontSize: "15px", color: MUTED });
        return function () {
            repaints.forEach(function (repaint) { repaint(); });
            value.text = settings.get(key) + (setting.unit || "");
        };
    },
    color: function (parent, key, setting) {
        var repaints = SWATCHES.map(function (color) {
            return button(parent, { width: "22px", height: "22px", borderRadius: "11px", marginLeft: "4px", marginRight: "1px", verticalAlign: "center", backgroundColor: color },
                function () { changeSetting(key, setting, color); }, function (panel, hovered) {
                    var on = settings.get(key) === color;
                    panel.style.border = (on ? "3px solid " + PALETTE.salmon : "1px solid " + (hovered ? TEXT : "#F3EAD855"));
                });
        });
        var entry = textEntry(parent, { width: "92px", marginLeft: "8px" }, function () {
            // Put the old color back when the text is not a color.
            if (!changeSetting(key, setting, entry.text)) entry.text = settings.get(key);
        });
        return function () {
            repaints.forEach(function (repaint) { repaint(); });
            entry.text = settings.get(key);
        };
    }
};

var SAVED_MS = 1000;                // how long "Saved" stays up

// Quiet unless the player just changed something, or saving does not work.
function saveText() {
    if (storage.status === "failed") return "Not saved: storage page unreachable";
    if (!storage.announce) return "";
    if (storage.status !== "saved") return "Saving...";
    return Date.now() - storage.savedAt < SAVED_MS ? "Saved" : "";
}

var bento = null;                   // { panel, refresh: [], animate: {}, revision }
var expanded = {};                  // feature id -> true, remembered until the HUD reloads

function compartment(parent, title, width) {
    var panel = box(parent, { width: (width || COLUMN_WIDTH) + "px", height: "fit-children", flowChildren: "down", backgroundColor: PALETTE.compartment,
        borderRadius: "8px", padding: "10px 14px 10px 14px", marginBottom: GAP + "px" });
    label(panel, title, { fontFamily: TITLE_FONT, fontSize: "19px", height: "30px", horizontalAlign: "left" });
    return panel;
}

function settingRow(parent, feature, setting, accent, refresh) {
    var row = box(parent, { width: "100%", height: ROW_HEIGHT + "px", flowChildren: "right" });
    label(row, setting.label, { width: LABEL_WIDTH + "px", fontSize: "16px", color: MUTED, whiteSpace: "nowrap", textOverflow: "shrink" });
    refresh.push(CONTROLS[setting.type](row, feature.id + "." + setting.key, setting, accent));
}

// Title and switch on one line; the title opens the settings below it.
function featureSection(parent, feature) {
    var section = box(parent, { width: CONTENT_WIDTH + "px", height: "fit-children", flowChildren: "down", backgroundColor: PALETTE.section,
        border: "1px solid " + FAINT, borderRadius: "12px", padding: "0px 10px 0px 10px", marginBottom: GAP + "px" });
    var head = box(section, { width: "100%", height: "60px" }), content = null, refreshContent = [], arrow;
    var paintHead = button(head, { width: "860px", height: "100%", flowChildren: "right", horizontalAlign: "left" }, function () {
        expanded[feature.id] = !expanded[feature.id];
        sync();
    }, function (panel, hovered) {
        if (!arrow) {
            arrow = image(panel, "chevron", 22, { marginLeft: "4px", marginRight: "10px" });
            label(panel, feature.title, { fontFamily: TITLE_FONT, fontSize: "23px" });
            label(panel, feature.summary, { fontSize: "15px", color: MUTED, marginLeft: "14px" });
        }
        arrow.style.opacity = hovered ? "1" : "0.6";
        arrow.style.transform = expanded[feature.id] ? "rotateZ(90deg)" : "rotateZ(0deg)";
    });
    var switchBox = box(head, { height: "100%", marginRight: "6px", horizontalAlign: "right" });
    var key = feature.id + "." + feature.toggle.key;
    var refreshSwitch = CONTROLS.toggle(switchBox, key, feature.toggle, PALETTE.nori);

    function build() {
        content = box(section, { width: "100%", height: "fit-children", flowChildren: "down" });
        var row = null, cells = 0;
        var nextCell = function (title) {
            if (cells++ % 2 === 0) row = box(content, { width: "100%", height: "fit-children", flowChildren: "right" });
            var cell = compartment(row, title);
            if (cells % 2 === 1) cell.style.marginRight = GAP + "px";
            return cell;
        };
        if (feature.preview) {
            // As tall as the compartment next to it.
            var strip = box(nextCell("Preview"), { width: "100%", height: ROW_HEIGHT * feature.groups[0].settings.length + "px", flowChildren: "right" });
            bento.animate[feature.id] = feature.preview(strip);
        }
        feature.groups.forEach(function (group) {
            if (group.wide) {
                var full = compartment(content, group.title, 2 * COLUMN_WIDTH + GAP);
                group.settings.forEach(function (setting) {
                    refreshContent.push(CONTROLS[setting.type](full, feature.id + "." + setting.key, setting, PALETTE[group.accent]));
                });
                cells = 0;
                return;
            }
            var cell = nextCell(group.title);
            group.settings.forEach(function (setting) { settingRow(cell, feature, setting, PALETTE[group.accent], refreshContent); });
        });
        var foot = box(content, { width: "100%", height: "38px" });
        textButton(box(foot, { horizontalAlign: "right", height: "28px" }), "Reset To Defaults", function () { resetFeature(feature); });
    }

    function sync() {
        if (expanded[feature.id] && !content) {
            build();
        } else if (!expanded[feature.id] && content) {
            delete bento.animate[feature.id];
            refreshContent = [];
            content.visible = false;
            content.DeleteAsync(0);
            content = null;
        }
        refresh();
    }

    function refresh() {
        paintHead();
        refreshSwitch();
        refreshContent.forEach(function (update) { update(); });
        if (content) content.style.opacity = settings.get(key) ? "1" : "0.45";
    }

    bento.refresh.push(refresh);
    sync();
}

// A square button without a background until hovered (or while isOn).
function iconButton(parent, activate, draw, isOn) {
    var icon;
    return button(parent, { width: "36px", height: "36px", borderRadius: "8px", marginLeft: "4px", verticalAlign: "center" }, activate, function (panel, hovered) {
        if (!icon) icon = draw(panel);
        var on = hovered || (isOn && isOn());
        panel.style.backgroundColor = on ? "#F3EAD826" : "#F3EAD800";
        icon.style.opacity = on ? "1" : "0.6";
    });
}

// Import and export share one row under the header. The clipboard is left to the
// player on purpose: the mod never reads or writes it.
function codeTools(buttons, holder) {
    var mode = "", row = null, repaints;
    function toggle(next) {
        if (alive(row)) {
            row.visible = false;
            row.DeleteAsync(0);
        }
        mode = mode === next ? "" : next;
        row = mode ? codeRow(holder, mode) : null;
        bento.body.style.maxHeight = (mode ? BODY_HEIGHT_WITH_CODE : BODY_HEIGHT) + "px";
        repaints.forEach(function (repaint) { repaint(); });
    }
    repaints = ["import", "export"].map(function (name) {
        return iconButton(buttons, function () { toggle(name); }, function (panel) { return image(panel, name, 22, { horizontalAlign: "center" }); },
            function () { return mode === name; });
    });
}

// The game does not draw a run of text that is wider than its box, and codes have no
// spaces. Importing ignores spaces, so add some for the text to wrap at.
var TOO_LONG = /\S{81}/;
function spacedCode(code) {
    if (!TOO_LONG.test(code)) return code;
    return code.replace(/\s+/g, "").replace(/;(?=.)/g, "; ").replace(/(\d\.)(?=[a-z])/g, "$1 ")
        .replace(/(\S{80})(?=\S)/g, "$1 ");
}

function codeRow(parent, mode) {
    var exporting = mode === "export", hint = exporting ? "Press Ctrl+C to copy." : "Paste a code with Ctrl+V, then apply.";
    var row = box(parent, { width: CONTENT_WIDTH + "px", height: "fit-children", flowChildren: "down", backgroundColor: PALETTE.section, borderRadius: "10px",
        padding: "0px 14px 14px 14px", marginBottom: GAP + "px" });
    var head = box(row, { width: "100%", height: "46px" }), words = box(head, { height: "100%", flowChildren: "right" });
    label(words, exporting ? "Export Settings" : "Import Settings", { fontFamily: TITLE_FONT, fontSize: "19px", marginRight: "14px" });
    var status = label(words, hint, { fontSize: "15px", color: MUTED });
    var entry = textEntry(row, { width: "100%", height: "104px", padding: "8px 10px 8px 10px", whiteSpace: "normal", overflow: "squish scroll" }, apply);
    entry.multiline = true;
    entry.maxchars = 6000;     // a full code plus its spaces
    function show(text, color) {
        status.text = text;
        status.style.color = color;
    }
    function apply() {
        if (exporting) return;
        var applied = importSettings(entry.text);
        show(applied ? "Applied." : "That is not a QoL Bento code.", applied ? PALETTE.nori : PALETTE.salmon);
    }
    if (!exporting) textButton(box(head, { height: "100%", horizontalAlign: "right" }), "Apply", apply);
    if (exporting) {
        var showCode = function () { if (alive(entry)) entry.text = spacedCode(encodeSettings()); };
        showCode();
        bento.exported = showCode;     // keep it current while settings change
    } else {
        entry.SetPanelEvent("ontextentrychange", function () {
            if (!TOO_LONG.test(entry.text)) return;
            // Wait for the paste to finish before changing the text.
            $.Schedule(0, function () {
                guard("settings", function () {
                    if (alive(entry) && TOO_LONG.test(entry.text)) entry.text = spacedCode(entry.text);
                });
            });
        });
    }
    guard("focus", function () {
        entry.SetFocus();
        if (exporting) entry.SelectAll();
    });
    return row;
}

function openWindow(menu) {
    var panel = css($.CreatePanel("Button", menu, WINDOW_ID), { width: "1000px", height: "fit-children", flowChildren: "down",
        horizontalAlign: "center", verticalAlign: "center", zIndex: "50", backgroundColor: PALETTE.lacquer, border: "2px solid " + PALETTE.rim,
        borderRadius: "18px", padding: "16px 2px 6px 18px" });
    // Clicks on the window must not reach the menu background, which closes the menu.
    panel.SetPanelEvent("onactivate", function () { });
    bento = { panel: panel, refresh: [], animate: {}, revision: -1 };

    var head = box(panel, { width: CONTENT_WIDTH + "px", height: "48px", marginBottom: "14px" });
    var name = box(head, { height: "100%", flowChildren: "right" });
    image(name, "bento", 46, { marginRight: "12px" });
    label(name, "QoL Bento", { fontFamily: TITLE_FONT, fontSize: "32px" });
    var buttons = box(head, { height: "100%", flowChildren: "right", horizontalAlign: "right" });
    var saved = label(buttons, "", { fontSize: "15px", color: MUTED, marginRight: "10px" });
    bento.animate.storage = function () {
        var text = saveText();
        if (saved.shown === text) return;
        saved.shown = text;
        saved.text = text;
    };
    codeTools(buttons, box(panel, { width: "100%", height: "fit-children", flowChildren: "down" }));
    iconButton(buttons, closeWindow, function (panel) {
        return image(panel, "close", 22, { horizontalAlign: "center" });
    });

    // Scrolls once several features are open. It has to take the mouse itself, or the
    // wheel only works over the buttons inside it.
    var body = box(panel, { width: CONTENT_WIDTH + SCROLL_GUTTER + "px", height: "fit-children", maxHeight: BODY_HEIGHT + "px", flowChildren: "down", overflow: "squish scroll" });
    body.hittest = true;
    bento.body = body;
    features.forEach(function (feature) { featureSection(body, feature); });
    tickWindow();
}

function closeWindow() {
    var panel = bento && bento.panel;
    bento = null;
    if (!alive(panel)) return;
    panel.visible = false;
    panel.DeleteAsync(0);
}

function tickWindow() {
    if (!bento) return;
    if (!alive(bento.panel) || !ancestor(bento.panel, function (panel) { return panel.BHasClass("ShowEscapeMenu"); })) {
        closeWindow();
        return;
    }
    if (bento.revision !== settings.revision) {
        bento.revision = settings.revision;
        bento.refresh.forEach(function (refresh) { refresh(); });
        if (bento.exported) bento.exported();
    }
    Object.keys(bento.animate).forEach(function (id) { bento.animate[id](); });
}
