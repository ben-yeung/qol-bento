// QoL Bento - personal quality of life mod for Deadlock.
// core: shared helpers, the settings store, and the list of features.
//
// All files in src/ are joined into one script by build.py.
//
// Settings live on the HUD's top panel while the game runs, and storage.js remembers
// them after it closes. A settings code ("QB1;mhb.width=130") covers every feature and
// moves them between people; build.py --settings CODE bakes one in as the defaults.
// The only online access is loading the storage page. The mod sends no input or
// commands, and nothing about players or matches ever leaves the game.

var VERSION = "v5.1";
var BAKED_SETTINGS = "";            // filled in by build.py --settings
var STORE_KEY = "QoLBentoSettings";
var CODE_PREFIX = "QB1";
var COLOR = /^#[0-9A-F]{6}$/;

var context = $.GetContextPanel();
var loggedErrors = {};

function alive(panel) {
    return !!panel && (typeof panel.IsValid !== "function" || panel.IsValid());
}

function child(parent, id) {
    return alive(parent) ? parent.FindChild(id) : null;
}

function css(panel, styles) {
    Object.keys(styles).forEach(function (name) { panel.style[name] = styles[name]; });
    return panel;
}

// Nearest ancestor (or the panel itself) that passes the test, or null.
function ancestor(panel, test) {
    for (var depth = 0; alive(panel) && depth < 64; depth++) {
        if (test(panel)) return panel;
        panel = panel.GetParent();
    }
    return null;
}

function topPanel() {
    return ancestor(context, function (panel) { return !alive(panel.GetParent()); }) || context;
}

// One feature failing must never stop the others. Each problem is logged once.
function guard(name, action) {
    try {
        action();
        return true;
    } catch (error) {
        if (!loggedErrors[name]) {
            loggedErrors[name] = true;
            $.Msg("[QoLBento] " + name + " error: " + error + "\n");
        }
        return false;
    }
}

// ---- Features ---------------------------------------------------------------
// A feature is { id, title, summary, toggle, groups, tick(), frame(), stop(), preview(parent) }.
// tick() runs about 8 times a second. frame() is optional and runs about 33 times a
// second, only while the last tick() returned true. Keep both cheap: every read or
// write of a game panel costs far more than plain script, so cache what rarely changes
// and write only what changed.
// toggle is its on/off setting; groups are [{ title, accent, settings }], where accent
// is a PALETTE name in window.js. Each feature gets its own section in the window.
// Setting types: toggle, choice (options), range (min, max, step, unit), color,
// reminders (reminders.js). A group with wide: true takes the full width of the window.
var features = [];

function eachSetting(visit) {
    features.forEach(function (feature) {
        visit(feature.id + "." + feature.toggle.key, feature.toggle);
        feature.groups.forEach(function (group) {
            group.settings.forEach(function (setting) { visit(feature.id + "." + setting.key, setting); });
        });
    });
}

// ---- Settings store ---------------------------------------------------------
var settings = {
    values: {},
    revision: 0,                    // goes up on every change
    get: function (key) { return this.values[key]; }
};

// A valid value, or undefined. Everything that enters the store goes through here.
function clean(setting, value) {
    if (setting.type === "toggle") {
        if (value === true || value === "1") return true;
        return value === false || value === "0" ? false : undefined;
    }
    if (setting.type === "choice") {
        return setting.options.some(function (option) { return option.value === value; }) ? value : undefined;
    }
    if (setting.type === "reminders") return cleanReminders(String(value));
    if (setting.type === "color") {
        var color = String(value).trim().toUpperCase();
        if (color.charAt(0) !== "#") color = "#" + color;
        return COLOR.test(color) ? color : undefined;
    }
    if (String(value).trim() === "" || !isFinite(Number(value))) return undefined;
    var stepped = setting.min + Math.round((Number(value) - setting.min) / setting.step) * setting.step;
    return Math.min(setting.max, Math.max(setting.min, stepped));
}

function factoryValues() {
    var values = {};
    eachSetting(function (key, setting) { values[key] = setting.value; });
    return values;
}

function encodeSettings() {
    var parts = [CODE_PREFIX];
    eachSetting(function (key, setting) {
        var value = settings.values[key];
        if (value !== setting.value) parts.push(key + "=" + (setting.type === "toggle" ? (value ? "1" : "0") : value));
    });
    return parts.join(";");
}

// Values for a code, or null if it is not one. Unknown or invalid entries keep
// their default, so codes keep working as features come and go.
function decodeSettings(code) {
    var parts = String(code || "").replace(/\s+/g, "").split(";");
    if (parts[0] !== CODE_PREFIX) return null;
    var given = {}, values = factoryValues();
    parts.slice(1).forEach(function (part) {
        var at = part.indexOf("=");
        if (at > 0) given[part.slice(0, at)] = part.slice(at + 1);
    });
    eachSetting(function (key, setting) {
        if (!Object.prototype.hasOwnProperty.call(given, key)) return;
        var value = clean(setting, given[key]);
        if (value !== undefined) values[key] = value;
    });
    return values;
}

function replaceSettings(values, save) {
    settings.values = values;
    settings.revision++;
    if (save) guard("save", function () { topPanel().SetAttributeString(STORE_KEY, encodeSettings()); });
}

function changeSetting(key, setting, value) {
    var next = clean(setting, value);
    if (next === undefined) return false;
    if (settings.values[key] !== next) {
        settings.values[key] = next;
        replaceSettings(settings.values, true);
        settingsChanged([key]);
    }
    return true;
}

function resetFeature(feature) {
    var defaults = decodeSettings(BAKED_SETTINGS) || factoryValues();
    var keys = Object.keys(defaults).filter(function (key) { return key.indexOf(feature.id + ".") === 0; });
    keys.forEach(function (key) { settings.values[key] = defaults[key]; });
    replaceSettings(settings.values, true);
    settingsChanged(keys);
}

function importSettings(code) {
    var values = decodeSettings(code);
    if (!values) return false;
    replaceSettings(values, true);
    settingsChanged(Object.keys(values));
    return true;
}

function loadSettings() {
    var stored = "";
    guard("load", function () { stored = topPanel().GetAttributeString(STORE_KEY, ""); });
    storage.fresh = !decodeSettings(stored);
    replaceSettings(decodeSettings(stored) || decodeSettings(BAKED_SETTINGS) || factoryValues(), false);
}
