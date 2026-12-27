// Remembers settings after the game closes.
//
// Mods cannot write files, so a hidden page inside the game keeps the settings code
// in the game's own browser storage on this PC (docs/storage.html). The code travels
// in the part of the address after "#", which is never sent to the server.
// The page only exists while loading or saving, so it costs nothing during play.
// Idea from QoL Lock's storage bridge by Predi_i, Hanturaya and BubbleGumXD; this is
// a separate, much smaller implementation with its own page.

var STORAGE_URL = "https://ben-yeung.github.io/qol-bento/storage.html";
var STORAGE_ID = "QoLBentoStorage";
var SAVE_DELAY = 0.5;               // seconds after the last change
var REPLY_TIMEOUT = 5;
var LOAD_TIMEOUT = 20;
var MAX_ATTEMPTS = 4;
var CLOSE_DELAY = 5;                // the page is closed again once nothing is left to save
var CONFIRMED_KEY = STORE_KEY + "Saved";

var storage = {
    status: "loading",              // loading, saved, saving, failed
    panel: null, token: "", stored: "", sent: 0, attempts: 0, timer: 0,
    announce: false,                // the player changed something, so show how saving goes
    savedAt: 0,
    fresh: false,                   // no settings yet from this game session
    changed: {}                     // settings changed before the saved ones arrived
};

// Runs once after the delay, unless a newer timer replaced it.
function storageTimer(seconds, action) {
    var id = ++storage.timer;
    $.Schedule(seconds, function () {
        if (id === storage.timer && alive(context)) guard("storage", action);
    });
}

// Settings from before a HUD reload that are already saved need no page.
function startStorage() {
    if (!storage.fresh && topPanel().GetAttributeString(CONFIRMED_KEY, "") === encodeSettings()) {
        storage.status = "saved";
    } else {
        openStorage();
    }
}

function closeStorage() {
    storage.timer++;
    storage.token = "";
    if (alive(storage.panel)) storage.panel.DeleteAsync(0);
    storage.panel = null;
}

function finishStorage(status) {
    storage.status = status;
    if (status === "failed") {
        closeStorage();
        return;
    }
    storage.savedAt = Date.now();
    topPanel().SetAttributeString(CONFIRMED_KEY, storage.stored);
    storageTimer(CLOSE_DELAY, closeStorage);
}

function openStorage() {
    var parent = hudCore() || context, old = child(parent, STORAGE_ID);
    if (alive(old)) old.DeleteAsync(0);
    storage.attempts = 0;
    var panel = $.CreatePanel("CitadelHTMLPanel", parent, STORAGE_ID, { hittest: "false", acceptsfocus: "false" });
    // It has to count as visible, or the game stops running the page.
    css(panel, { width: "2px", height: "2px", opacity: "0.01" });
    storage.panel = panel;
    $.RegisterEventHandler("HTMLTitle", panel, function (source, title) {
        if (storage.panel === panel) guard("storage", function () { onStorageTitle(String(title || "")); });
    });
    loadStorage();
}

function loadStorage() {
    if (storage.attempts++ >= MAX_ATTEMPTS) {
        finishStorage("failed");
        $.Msg("[QoLBento] storage: page not reachable, settings last until the game closes\n");
        return;
    }
    storage.token = "";
    storageTimer(LOAD_TIMEOUT, loadStorage);
    storage.panel.SetURL(STORAGE_URL);
}

function onStorageTitle(title) {
    var ready = /^QB_READY:([0-9a-f]{32}):(.*)$/.exec(title), reply = /^QB_(SAVED|ERROR):(\d+)$/.exec(title);
    if (ready) {
        if (storage.token) return;     // the game can report a title twice
        storage.token = ready[1];
        storage.stored = ready[2];
        storage.attempts = 0;
        restoreSettings();
        storage.fresh = false;
        storage.changed = {};
        storage.timer++;
        saveIfNeeded();
    } else if (reply && Number(reply[2]) === storage.sent && storage.status === "saving") {
        storage.timer++;
        if (reply[1] === "SAVED") {
            storage.stored = storage.sending;
            storage.attempts = 0;
            saveIfNeeded();
        } else {
            finishStorage("failed");
        }
    } else if (title === "QB_ERROR:0") {
        finishStorage("failed");
    }
}

// Settings already used in this game session win. Otherwise the saved ones apply,
// plus anything the player changed while they were loading.
function restoreSettings() {
    var values = storage.fresh ? decodeSettings(storage.stored) : null;
    if (!values) return;
    Object.keys(storage.changed).forEach(function (key) { values[key] = settings.values[key]; });
    replaceSettings(values, true);
}

function saveIfNeeded() {
    if (!storage.token) return;
    if (encodeSettings() === storage.stored) {
        finishStorage("saved");
        return;
    }
    storage.status = "saving";
    storageTimer(SAVE_DELAY, sendSettings);
}

function sendSettings() {
    if (storage.attempts++ >= MAX_ATTEMPTS) {
        finishStorage("failed");
        return;
    }
    storage.sending = encodeSettings();
    storage.sent++;
    storageTimer(REPLY_TIMEOUT, sendSettings);
    storage.panel.SetURL(STORAGE_URL + "#" + storage.token + ":" + storage.sent + ":" + encodeURIComponent(storage.sending));
}

// Called after every change the player makes.
function settingsChanged(keys) {
    storage.announce = true;
    if (!storage.token) {
        keys.forEach(function (key) { storage.changed[key] = true; });
        if (!storage.panel) {
            storage.status = "saving";
            guard("storage", openStorage);
        }
        return;
    }
    storage.attempts = 0;
    guard("storage", saveIfNeeded);
}
