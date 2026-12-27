// Runs the real mod script against a fake HUD. Usage: node --test test.js
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm"), fs = require("node:fs"), path = require("node:path");
const { execFileSync } = require("node:child_process");
function build(...args) {
    const out = path.join(__dirname, "dev", "bundle.js");
    execFileSync("python", ["-I", path.join(__dirname, "build.py"), "--bundle", out, ...args], { stdio: "pipe" });
    return fs.readFileSync(out, "utf8");
}
const baked = build("--settings", "QB1;mhb.width=150;mhb.allyColor=#00FF00"), source = build();

// Counts what the script asks of the engine; that is where the time goes.
const engine = { calls: 0 };
const counted = o => new Proxy(o, { get(t, k) { engine.calls++; return t[k]; }, set(t, k, v) { engine.calls++; t[k] = v; return true; } });
class Panel {
    constructor(type, parent, id = "", classes = "") {
        Object.assign(this, { paneltype: type, parent, id, kids: [], ints: {}, attrs: {}, style: counted({}), visible: true, valid: true });
        this.classes = new Set(classes.split(" ").filter(Boolean));
        if (parent) parent.kids.push(this);
    }
    IsValid() { return this.valid; }
    use() { if (!this.valid) throw new Error("stale panel"); }
    Children() { this.use(); return [...this.kids]; }
    FindChild(id) { this.use(); return this.kids.find(k => k.id === id) || null; }
    GetParent() { this.use(); return this.parent; }
    BHasClass(c) { this.use(); return this.classes.has(c); }
    GetAttributeInt(k, d) { this.use(); return this.ints[k] ?? d; }
    GetAttributeString(k, d) { this.use(); return this.attrs[k] ?? d; }
    SetAttributeString(k, v) { this.use(); this.attrs[k] = v; }
    SetPanelEvent(k, f) { this.use(); (this.events ??= {})[k] = f; }
    SetFocus() { this.focused = true; }
    SelectAll() { this.selected = true; }
    BHasHoverStyle() { return !!this.hovered; }
    FindChildrenWithClassTraverse(c) { return this.all().slice(1).filter(p => p.classes.has(c)); }
    FindChildTraverse(id) { this.use(); for (const k of this.kids) { const f = k.id === id ? k : k.FindChildTraverse(id); if (f) return f; } return null; }
    MoveChildBefore(a, b) { this.kids = this.kids.filter(k => k !== a); this.kids.splice(this.kids.indexOf(b), 0, a); }
    fire(name) { assert.ok(this.valid); this.events[name](); }
    all() { return [this, ...this.kids.flatMap(k => k.all())]; }
    DeleteAsync() { this.kill(); this.parent.kids = this.parent.kids.filter(k => k !== this); }
    kill() { this.valid = false; this.kids.forEach(k => k.kill()); }
}
for (const name of ["IsValid", "Children", "FindChild", "GetParent", "BHasClass", "GetAttributeInt", "GetAttributeString", "SetAttributeString", "FindChildrenWithClassTraverse"]) {
    const real = Panel.prototype[name]; Panel.prototype[name] = function (...a) { engine.calls++; return real.apply(this, a); };
}
for (const name of ["actualxoffset", "actualyoffset", "actuallayoutwidth", "actuallayoutheight", "text"]) {
    Object.defineProperty(Panel.prototype, name, { get() { engine.calls++; return this["_" + name]; }, set(v) { engine.calls++; this["_" + name] = v; }, configurable: true });
}
const nest = (p, ...ids) => ids.reduce((q, id) => new Panel("Panel", q, id), p);

function setup(browser = { go() {} }) {
    const hud = new Panel("CitadelHud", null, "Hud"), core = new Panel("Panel", hud, "", "HudCore");
    const menu = new Panel("CitadelHudEscapeMenu", hud, "EscapeMenu"), inner = nest(menu, "LeftStripe", "Menu");
    const changeHero = new Panel("Button", inner, "changehero"), options = new Panel("Panel", inner, "SubOptions");
    new Panel("Panel", options, "Feedback"); nest(options, "GameSettingsRow", "settings"); new Panel("Button", options, "quit");
    const map = nest(core, "gameplay_hud", "minimap_container", "HudMinimapContainer", "hud_minimap");
    Object.assign(map, { actuallayoutwidth: 400, actuallayoutheight: 400 });
    const teams = nest(core, "TopBar", "TeamsContainer"), queue = [], timers = [], log = [], clock = { now: 0 };
    const roster = { enemy: nest(teams, "TeamEnemy", "PlayerContents", "PlayersContainer"), friend: nest(teams, "TeamFriendly", "PlayerContents", "PlayersContainer") };
    const $ = { Localize: t => ({ "#upgrade_containment": "Slowing Hex", "#upgrade_capacitor": "Capacitor", "#upgrade_aoe_root": "Vortex Web", "#upgrade_phantom_strike": "Phantom Strike" })[t] || t, GetContextPanel: () => map, Msg: m => log.push(m), Schedule: (s, f) => s < 0.2 ? queue.push(f) : timers.push([clock.now + s * 1000, f]),
        RegisterEventHandler: (name, p, f) => { assert.equal(name, "HTMLTitle"); p.onTitle = t => f(p, t); }, CreatePanel: (t, p, id, a = {}) => t === "CitadelHTMLPanel" ? Object.assign(new Panel(t, p, id), { SetURL(u) { browser.go(this, u); } }) : Object.assign(new Panel(t, p, id), a.text === undefined ? {} : { text: a.text }) };
    return {
        hud, menu, options, changeHero,
        open() { hud.classes.add("ShowEscapeMenu"); options.FindChild("QoLBentoRow").kids[0].fire("onactivate"); this.step(); return this.win(); },
        expand(title) { this.win().all().find(p => p.text === title).parent.fire("onactivate"); this.step(); },
        toggle(title) { this.win().all().find(p => p.text === title).parent.parent.kids[1].kids[0].fire("onactivate"); this.step(); },
        edit() { this.open(); this.expand("Minimap Health Bars"); },
        tool(n) { this.win().kids[0].kids[1].kids[n + 1].fire("onactivate"); this.step(); return this.win().all().find(p => p.paneltype === "TextEntry" && p.focused); },
        win: () => menu.FindChild("QoLBentoWindow"),
        // The controls of the nth setting row with this label.
        row(name, n = 0) { return this.win().all().filter(p => p.paneltype === "Label" && p.text === name && p.parent.kids[0] === p && p.parent.kids.length > 1)[n].parent.kids.slice(1); },
        click(name, text, n) { this.row(name, n).find(p => p.kids[0]?.text === text).fire("onactivate"); this.step(); },
        code() { return hud.attrs.QoLBentoSettings; },
        wait(s) { clock.now += s * 1000; timers.filter(t => t[0] <= clock.now).forEach(t => { timers.splice(timers.indexOf(t), 1); t[1](); }); this.step(); },
        map, log, queue, clock, run(source_ = source) { vm.runInNewContext(source_, { $, Date: { now: () => clock.now } }); },
        frame(n = 1) { while (n--) queue.splice(0).forEach(f => f()); },
        step(n = 1) { this.frame(n * 4); },
        card(entity, pct, side = "enemy", cls = "HealthVisible", viaAttr = false) {
            const slot = new Panel("CitadelHudTopBarPlayer", roster[side], "", cls);
            const hero = nest(slot, "PlayerDetailsContainer", "HeroContents");
            hero.ints.PingableEntity = entity;
            const fill = nest(new Panel("Panel", hero, "", "HeroInnerContent"), "HealthBar", "HealthBar_Contents", "HealthBar_Fill");
            const set = p => { const c = `rect( ${(100 - p).toFixed(1)}%, 100.0%, 100.0%, 0.0% )`; viaAttr ? fill.attrs.style = `clip: ${c};` : fill.style.clip = c; };
            set(pct);
            return { slot, hero, set };
        },
        icon(entity, cls = "active enemy") {
            const m = new Panel("Panel", map, "", "map_button player " + cls);
            Object.assign(m, { actuallayoutwidth: 20, actuallayoutheight: 20, actualxoffset: 90, actualyoffset: 190 });
            m.actualxoffset = 20 + 30 * map.kids.length; nest(m, "HoverPanel").ints.PingableEntity = entity;
            return m;
        }
    };
}
const barOf = icon => { // the visible bar centred on this icon and closest to it
    const layer = icon.parent.FindChild("MHBLayer"), cx = (icon.actualxoffset + 10) / 4;
    return layer && layer.kids.find(b => { const p = b.style.position; return b.visible && p && Math.abs(parseFloat(p) + parseFloat(b.style.width) / 2 - cx) < 0.05; });
};
const shown = icon => { const b = barOf(icon); return b ? [b.kids[0].style.width, b.kids[0].style.backgroundColor] : null; };
const RED = "#FF4545", WHITE = "#FFFFFF";

test("allies white, enemies red, matched by entity and not by order", () => {
    const h = setup();
    const a = h.card(1, 62), b = h.card(2, 40, "friend", "HealthVisible", true);
    const ib = h.icon(2, "active friend"), ia = h.icon(1);
    h.run();
    assert.deepEqual(shown(ia), ["62%", RED]); assert.deepEqual(shown(ib), ["40%", WHITE]);
    a.set(13); b.set(100); h.step();
    assert.deepEqual(shown(ia), ["13%", RED]); assert.deepEqual(shown(ib), ["100%", WHITE]);
    assert.ok(!h.log.some(l => /error/.test(l)), h.log.join());
});

test("an enemy is hidden the moment either reveal signal goes away", () => {
    const h = setup(), c = h.card(1, 50), i = h.icon(1);
    h.run(); assert.ok(shown(i));
    c.slot.classes.delete("HealthVisible"); c.set(20); h.step(); assert.equal(shown(i), null);
    c.slot.classes.add("HealthVisible"); h.step(); assert.deepEqual(shown(i), ["20%", RED]);
    i.classes.delete("active"); h.step(); assert.equal(shown(i), null);
    i.classes.add("active"); h.step(); assert.ok(shown(i));
});

test("never-revealed, dead, local, unknown and ambiguous icons get no bar", () => {
    const h = setup();
    h.card(1, 50, "enemy", ""); h.card(2, 50, "enemy", "HealthVisible Dead"); h.card(3, 50, "friend", "HealthVisible LocalPlayer");
    h.card(4, 50); h.card(4, 60); h.card(6, 50); h.card(7, 0);
    const icons = [h.icon(1), h.icon(2), h.icon(3, "active localplayer"), h.icon(4), h.icon(5), h.icon(6, "active PlayerDead"), h.icon(7), h.icon(-1)];
    h.run(); h.step(40);
    icons.forEach((i, n) => assert.equal(shown(i), null, "icon " + n));
});

test("a recycled icon never keeps the previous player's health", () => {
    const h = setup(); h.card(1, 80); h.card(2, 30, "enemy", "");
    const i = h.icon(1); h.run(); assert.ok(shown(i));
    i.kids[0].ints.PingableEntity = 2; h.step(); assert.equal(shown(i), null);
    i.kids[0].ints.PingableEntity = 1; h.step(31); assert.deepEqual(shown(i), ["80%", RED]);
});

test("survives late players, deleted icons and cards, and stops with the HUD", () => {
    const h = setup(); h.run(); h.step(3);
    const c = h.card(1, 80), i = h.icon(1); h.step(31); assert.ok(shown(i));
    i.DeleteAsync(); h.step(2);
    const j = h.icon(1); h.step(31); assert.ok(shown(j));
    c.slot.DeleteAsync(); h.step(2); assert.equal(shown(j), null);
    assert.ok(!h.log.some(l => /error/.test(l)), h.log.join());
    assert.equal(h.queue.length, 1);
    h.map.valid = false; h.step(); assert.equal(h.queue.length, 0);
});

test("unexpected clip format shows nothing", () => {
    const h = setup(), c = h.card(1, 50), i = h.icon(1);
    c.hero.kids[0].kids[0].kids[0].kids[0].style.clip = "radial(50% 50%, 0deg, 90deg)";
    h.run(); assert.equal(shown(i), null);
});

test("bars sit above the icon, outside it, on both teams' map orientation", () => {
    const h = setup(); h.card(1, 50); const i = h.icon(1);
    h.run();
    const span = () => { const s = barOf(i).style, y = parseFloat(s.position.split(" ")[1]); return [y, y + parseFloat(s.height)]; };
    assert.equal(barOf(i).parent.id, "MHBLayer"); assert.equal(i.FindChild("MHBBar"), null);
    assert.ok(span()[1] < 47.5); assert.equal(barOf(i).kids[0].style.horizontalAlign, "left"); // icon spans 47.5%-52.5%
    h.map.classes.add("invert_map"); h.step();                       // whole map drawn upside down
    assert.ok(span()[0] > 52.5); assert.equal(barOf(i).kids[0].style.horizontalAlign, "right");
    h.map.classes.add("qol_minimap_flip_active"); h.step();          // flipped back by QoL Lock
    assert.ok(span()[1] < 47.5);
});

test("bars follow moving icons and wait for a real position", () => {
    const h = setup(); h.card(1, 50); const i = h.icon(1);
    i.actualxoffset = 0; i.actualyoffset = 0; h.run();
    assert.equal(h.map.FindChild("MHBLayer").kids.length, 0);
    i.style.position = "25.0% 60.0% 0px"; h.step();
    assert.equal(parseFloat(h.map.FindChild("MHBLayer").kids[0].style.position).toFixed(1), (27.5 - 2.75).toFixed(1));
    i.actualxoffset = 200; i.actualyoffset = 100; h.step(); assert.ok(shown(i));
});

test("a hidden player's health and position are never read, and nothing is logged about players", () => {
    for (const hide of ["icon", "health", "dead"]) {
        const h = setup(), c = h.card(1, 50, "enemy", hide === "health" ? "" : hide === "dead" ? "HealthVisible Dead" : "HealthVisible");
        const i = h.icon(1, hide === "icon" ? "enemy" : "active enemy"), reads = [];
        const trap = (o, k) => Object.defineProperty(o, k, { get() { reads.push(k); return undefined; } });
        const fill = c.hero.kids[0].kids[0].kids[0].kids[0];
        trap(fill.style, "clip"); fill.GetAttributeString = () => { reads.push("attr"); return ""; };
        trap(i, "actualxoffset"); trap(i, "actualyoffset"); trap(i.style, "position");
        h.run(); h.step(400);
        assert.deepEqual(reads, [], hide); assert.deepEqual(h.log, ["[QoLBento] loaded v3\n"]);
    }
});

test("ends stay fully rounded as the map changes size", () => {
    const h = setup(); h.card(1, 50); const i = h.icon(1); h.run();
    const s = barOf(i).style; assert.equal(s.borderRadius, "2.0px");
    h.map.actuallayoutheight = 1200; i.actuallayoutheight = 60; i.actualyoffset = 570; h.step();
    assert.equal(s.borderRadius, "6.0px"); assert.equal(barOf(i).kids[0].style.borderRadius, "6.0px");
});

test("no bars before the match is live, then they appear", () => {
    const h = setup(), hud = h.map.parent.parent.parent.parent.parent; assert.equal(hud.id, "Hud");
    h.card(1, 80, "friend"); const i = h.icon(1, "active friend");
    hud.classes.add("GameStatePreGameWait"); h.run(); h.step(5); assert.equal(shown(i), null);
    hud.classes.delete("GameStatePreGameWait"); hud.classes.add("GameStateInProgress"); h.step(4);
    assert.deepEqual(shown(i), ["80%", WHITE]);
    hud.classes.add("GameStatePreGame"); h.step(4); assert.equal(shown(i), null);
    hud.classes.delete("GameStatePreGame"); h.step(4); assert.deepEqual(shown(i), ["80%", WHITE]);
});

test("colour follows the icon's side even when the top bar groups are swapped", () => {
    const h = setup(); h.card(1, 80, "enemy"); h.card(2, 60, "friend");
    const ally = h.icon(1, "active friend"), enemy = h.icon(2, "active enemy"); h.run();
    assert.deepEqual(shown(ally), ["80%", WHITE]); assert.deepEqual(shown(enemy), ["60%", RED]);
    ally.classes.delete("friend"); ally.classes.add("enemy"); h.step(); assert.deepEqual(shown(ally), ["80%", RED]);
});

test("allies are whoever shares the local player's group, on either side", () => {
    for (const own of ["friend", "enemy"]) {
        const other = own === "friend" ? "enemy" : "friend", h = setup();
        h.card(9, 100, own, "HealthVisible LocalPlayer"); h.card(1, 80, own); h.card(2, 60, other);
        // Icon classes deliberately wrong: the shared group must win.
        const ally = h.icon(1, "active enemy"), enemy = h.icon(2, "active friend"); h.run();
        assert.deepEqual(shown(ally), ["80%", WHITE], own); assert.deepEqual(shown(enemy), ["60%", RED], own);
    }
});

test("border flashes only at critical health, for allies and enemies", () => {
    const h = setup(), a = h.card(1, 80, "friend"), b = h.card(2, 20); const ia = h.icon(1, "active friend"), ib = h.icon(2);
    h.run(); const border = i => barOf(i).style.border;
    assert.equal(border(ia), "1px solid #000000"); assert.equal(border(ib), "2px solid #FFC400");
    a.set(25); h.step(); assert.equal(border(ia), "2px solid #FFC400");
    h.clock.now = 350; h.step(); assert.equal(border(ia), "2px solid #000000"); assert.equal(border(ib), "2px solid #000000");
    h.clock.now = 700; h.step(); assert.equal(border(ib), "2px solid #FFC400");
    a.set(80); b.set(26); h.step();
    assert.equal(border(ia), "1px solid #000000"); assert.equal(border(ib), "1px solid #000000");
});

// ---- Settings ----------------------------------------------------------------
const noErrors = h => assert.ok(!h.log.some(l => /error/.test(l)), h.log.join());
function match() { // one ally at 80%, one critical ally, one enemy at 60%, one critical enemy
    const h = setup(); h.card(1, 80, "friend"); h.card(2, 10, "friend"); h.card(3, 60); h.card(4, 10);
    h.icons = [h.icon(1, "active friend"), h.icon(2, "active friend"), h.icon(3), h.icon(4)];
    h.visible = () => h.icons.map(i => shown(i) ? 1 : 0).join(""); h.borders = () => h.icons.map(i => barOf(i).style.border.slice(0, 1)).join("");
    return h;
}

test("menu row sits above the game's Settings row, once, next to QoL Lock's", () => {
    const h = setup(); const lock = nest(h.options, "QoLLockRow"); h.run(); h.step(100);
    assert.deepEqual(h.options.kids.map(k => k.id), ["Feedback", "QoLBentoRow", "GameSettingsRow", "quit", "QoLLockRow"]);
    vm.runInNewContext(source, { $: { GetContextPanel: () => h.map, Msg() {}, Schedule() {}, RegisterEventHandler() {}, CreatePanel: (t, p, id, a) => Object.assign(new Panel(t, p, id), { SetURL() {} }, a) }, Date });
    assert.equal(h.options.kids.filter(k => k.id === "QoLBentoRow").length, 1); assert.ok(lock.valid); noErrors(h);
});

test("Change hero is lifted only when the rows would reach it", () => {
    const h = setup(); h.run(); Object.assign(h.options, { actuallayoutheight: 120 }); h.step(20); assert.equal(h.changeHero.style.marginBottom, "280px");
    h.options.actuallayoutheight = 200; h.step(20); assert.equal(h.changeHero.style.marginBottom, "332px");
});

test("window opens from the row, toggles, and closes with the menu", () => {
    const h = match(); h.run(); assert.ok(h.open()); noErrors(h);
    h.options.FindChild("QoLBentoRow").kids[0].fire("onactivate"); assert.equal(h.win(), null);
    assert.ok(h.open()); h.hud.classes.delete("ShowEscapeMenu"); h.step(); assert.equal(h.win(), null);
    h.open(); h.win().all().find(p => p.text === "X").parent.fire("onactivate"); assert.equal(h.win(), null);
    assert.equal(h.visible(), "1111"); assert.equal(h.queue.length, 1); noErrors(h);
});

test("bars can be always, critical only or off for each side", () => {
    const h = match(); h.run(); h.edit(); assert.equal(h.visible(), "1111");
    h.click("Show bars", "Critical only", 1); assert.equal(h.visible(), "1101");
    h.click("Show bars", "Off", 0); assert.equal(h.visible(), "0001");
    h.click("Show bars", "Always", 0); h.click("Show bars", "Always", 1); assert.equal(h.visible(), "1111");
    h.toggle("Minimap Health Bars"); assert.equal(h.visible(), "0000");
    h.toggle("Minimap Health Bars"); assert.equal(h.visible(), "1111"); noErrors(h);
});

test("flashing can be limited to one side", () => {
    const h = match(); h.run(); h.edit(); assert.equal(h.borders(), "1212");
    h.click("Flashing border", "Enemies"); assert.equal(h.borders(), "1112");
    h.click("Flashing border", "Allies"); assert.equal(h.borders(), "1211");
    h.click("Flashing border", "Off"); assert.equal(h.borders(), "1111"); noErrors(h);
});

test("size, shape and colour changes reach existing bars at once", () => {
    const h = match(); h.run(); h.edit(); const s = () => barOf(h.icons[0]).style, near = (a, b) => assert.ok(Math.abs(parseFloat(a) - b) < 0.02, a + " vs " + b);
    near(s().width, 5.5); h.click("Width", "+"); near(s().width, 6);
    h.row("Width")[1].kids.at(-1).fire("onactivate"); h.step(); near(s().width, 10);     // last step = 200%
    h.click("Width", "+"); near(s().width, 10);
    h.row("Corner radius")[1].kids[0].fire("onactivate"); h.click("Corner radius", "-"); assert.equal(s().borderRadius, "0.0px");
    h.click("Border thickness", "+"); assert.equal(s().border, "2px solid #000000"); assert.equal(s().minHeight, "6px");
    h.click("Opacity", "-"); assert.equal(s().backgroundColor, "#000000CC");
    const entry = h.row("Color", 0).at(-1); entry.text = " 00ff7f "; entry.fire("oninputsubmit"); h.step();
    assert.deepEqual(shown(h.icons[0]), ["80%", "#00FF7F"]); assert.equal(entry.text, "#00FF7F");
    entry.text = "green"; entry.fire("oninputsubmit"); assert.equal(entry.text, "#00FF7F"); noErrors(h);
});

test("settings survive a HUD reload, and codes restore them", () => {
    const h = match(); h.run(); h.edit(); h.click("Flashing border", "Enemies"); h.click("Width", "+");
    const code = h.code(); assert.equal(code, "QB1;mhb.width=120;mhb.flash=enemy");
    const again = match(); again.hud.attrs.QoLBentoSettings = code; again.run(); assert.equal(again.borders(), "1112");
    const fresh = match(); fresh.run(); fresh.open(); const entry = fresh.tool(0); assert.equal(entry.text, undefined);
    entry.text = " " + code + "\n"; entry.fire("oninputsubmit"); fresh.step(); assert.equal(fresh.borders(), "1112"); assert.equal(fresh.code(), code);
    entry.text = "nonsense"; entry.fire("oninputsubmit"); fresh.step(); assert.equal(fresh.code(), code);
    const out = fresh.tool(1); assert.equal(out.text, code); assert.ok(out.selected && !entry.valid);
    fresh.toggle("Shop Counter Badges"); assert.equal(out.text, code + ";ctr.on=0"); // covers every mod, stays current
    fresh.expand("Minimap Health Bars"); fresh.win().all().find(p => p.text === "Reset To Defaults").parent.fire("onactivate"); fresh.step();
    assert.equal(fresh.code(), "QB1;ctr.on=0"); fresh.tool(1); assert.ok(!out.valid); noErrors(fresh);
});

test("bad or unknown code entries fall back safely", () => {
    const h = match(); h.hud.attrs.QoLBentoSettings = "QB1;mhb.width=99999;mhb.height=abc;mhb.gap=;mhb.flashMs=1;mhb.allyColor=red;mhb.allyShow=reveal;other.x=1;__proto__=1;constructor=2;=;;";
    h.run(); assert.equal(h.visible(), "1111"); assert.ok(Math.abs(parseFloat(barOf(h.icons[0]).style.width) - 10) < 0.02);
    assert.equal(barOf(h.icons[0]).kids[0].style.backgroundColor, WHITE); noErrors(h);
});

test("baked settings become the defaults, but saved ones win", () => {
    const h = match(); h.run(baked); assert.deepEqual(shown(h.icons[0]), ["80%", "#00FF00"]);
    const saved = match(); saved.hud.attrs.QoLBentoSettings = "QB1"; saved.run(baked); assert.deepEqual(shown(saved.icons[0]), ["80%", WHITE]);
});

test("no setting can show a hidden enemy", () => {
    const options = { allyShow: ["always", "critical", "off"], enemyShow: ["always", "critical", "off"], flash: ["both", "enemy", "ally", "off"], critical: [5, 50] };
    for (const [key, values] of Object.entries(options)) for (const value of values) {
        const h = setup(); h.card(1, 10, "enemy", ""); h.card(2, 10); const a = h.icon(1), b = h.icon(2, "enemy");
        h.hud.attrs.QoLBentoSettings = `QB1;mhb.${key}=${value}`; h.run(); h.step(40);
        assert.equal(shown(a), null); assert.equal(shown(b), null);
    }
});

test("a broken menu or window never stops the bars", () => {
    const h = match(); h.menu.FindChildTraverse = () => { throw new Error("menu changed"); }; h.run(); h.step(50);
    assert.equal(h.visible(), "1111"); assert.equal(h.log.filter(l => /menu error/.test(l)).length, 1);
    const w = match(); w.run(); w.open(); w.win().kids[0].kill(); w.win().kids[1].kill(); w.click = null;
    w.hud.attrs.QoLBentoSettings = ""; w.step(5); assert.equal(w.visible(), "1111");
});

test("sections expand, collapse and keep their state", () => {
    const h = match(); h.run(); h.open(); const has = t => h.win().all().some(p => p.text === t);
    assert.ok(!has("Critical Health")); h.expand("Minimap Health Bars"); assert.ok(has("Critical Health")); assert.ok(!has("Badge"));
    h.expand("Shop Counter Badges"); assert.ok(has("Badge") && has("Critical Health"));
    h.expand("Minimap Health Bars"); assert.ok(!has("Critical Health") && has("Badge"));
    h.hud.classes.delete("ShowEscapeMenu"); h.step(); h.open(); assert.ok(has("Badge")); h.step(50); noErrors(h);
});

// ---- Shop counters -----------------------------------------------------------
function shop(own = "friend") {
    const h = setup(), other = own === "friend" ? "enemy" : "friend", core = h.map.parent.parent.parent.parent;
    const panel = new Panel("CitadelHudHeroShop", core, "CitadelHudHeroShop"), list = nest(panel, "Shop", "MainPanel");
    h.hero = (id, side, cls) => { const c = h.card(100 + id, 90, side, cls); const area = nest(c.hero, "HeroImageArea"); nest(new Panel("Panel", area, "", "HeroIconContainer"), "HeroBadge").heroid = id; return c; };
    h.item = name => { const c = new Panel("CitadelShopMod", list, "", "mod_view"); new Panel("Label", nest(c, "background"), "", "modName").text = name; return c; };
    h.badge = c => c.FindChild("QoLBentoCounter")?.kids[0].text ?? null;
    h.hero(1, own, "LocalPlayer"); h.hero(3, own); panel.classes.add("gShopOpen"); h.other = other; h.shopPanel = panel;
    return h;
}

test("badge counts affected enemies per item, on either side", () => {
    for (const own of ["friend", "enemy"]) {
        const h = shop(own); [3, 6, 13, 15].forEach(id => h.hero(id, h.other)); // Vindicta moves and flies, Abrams moves, Haze and Bebop neither
        const hex = h.item("Slowing Hex"), build = h.item(" slowing  hex "), strike = h.item("Phantom Strike"), other = h.item("Extra Health"); h.run();
        assert.deepEqual([hex, build, strike, other].map(h.badge), ["2", "2", "1", null]); noErrors(h);
    }
});

test("no badge when nobody is affected, the side is unknown, or it is switched off", () => {
    const h = shop(); h.hero(13, h.other); const hex = h.item("Slowing Hex"); h.run(); assert.equal(h.badge(hex), null);
    const late = h.hero(6, h.other); h.step(8); assert.equal(h.badge(hex), "1");
    late.slot.DeleteAsync(); h.step(8); assert.equal(h.badge(hex), null);
    h.hero(6, h.other); h.step(8); assert.equal(h.badge(hex), "1");
    h.open(); h.toggle("Shop Counter Badges"); h.step(8); assert.equal(h.badge(hex), null);
    const s = setup(); s.card(1, 50); s.run(); noErrors(s); noErrors(h);
});

test("badges follow recycled and new cards, and restyle at once", () => {
    const h = shop(); h.hero(6, h.other); const a = h.item("Slowing Hex"); h.run(); assert.equal(h.badge(a), "1");
    a.kids[0].kids[0].text = "Extra Health"; const b = h.item("Vortex Web"); h.step(8); assert.equal(h.badge(a), null); assert.equal(h.badge(b), "1");
    h.open(); h.expand("Shop Counter Badges"); h.click("Corner", "Top left"); h.click("Size", "+"); h.step(8);
    assert.equal(b.FindChild("QoLBentoCounter").style.horizontalAlign, "left"); assert.equal(b.FindChild("QoLBentoCounter").style.width, "26px");
    b.DeleteAsync(); h.step(16); noErrors(h);
});

test("the tooltip check is logged once per item", () => {
    const h = shop(); h.hero(6, h.other); const a = h.item("Slowing Hex"); a.hovered = true; h.run();
    nest(nest(h.hud, "Tooltip", "DisabledEnemyAbilitiesList"), "entry"); h.step(200);
    assert.deepEqual(h.log.filter(l => /tooltip/.test(l)), ["[QoLBento] shop: upgrade_containment badge 1, tooltip 1\n"]); assert.ok(h.log.length < 15);
});

// ---- Saving ------------------------------------------------------------------
// The real storage page on a fake browser whose storage outlives the game.
const pageScript = fs.readFileSync(path.join(__dirname, "docs", "storage.html"), "utf8").match(/<script>([\s\S]*)<\/script>/)[1];
function browser(data = {}) {
    const b = { data, online: true, loads: 0, saves: 0, blocked: false };
    b.go = (panel, url) => {
        const [base, hash] = url.split(/#(.*)/s); if (!b.online) return;
        if (hash === undefined) {
            b.loads++; const on = {}, window = { addEventListener: (n, f) => on[n] = f }; window.top = window.self = window;
            const document = { set title(t) { panel.onTitle(t); panel.onTitle(t); } }; // the game repeats titles
            const localStorage = { getItem: k => data[k] ?? null, setItem(k, v) { if (b.blocked) throw new Error("blocked"); data[k] = v; }, removeItem: k => delete data[k] };
            b.page = { base, location: { hash: "" }, on };
            vm.runInNewContext(pageScript, { window, document, localStorage, location: b.page.location, crypto: require("node:crypto").webcrypto, Uint8Array });
        } else { assert.equal(base, b.page.base); b.saves++; b.page.location.hash = "#" + hash; b.page.on.hashchange(); }
    };
    return b;
}
const KEY = "qol-bento.settings";
const play = b => { const h = setup(b); h.card(1, 80, "friend"); h.i = h.icon(1, "active friend"); h.run(); h.edit(); return h; };
const says = (h, t) => h.win().all().some(p => p.text === t);

test("settings come back after the game is closed", () => {
    const b = browser(), h = play(b); assert.ok(says(h, "Saved") || says(h, "Saving...")); h.wait(1);
    h.click("Width", "+"); h.click("Width", "+"); h.toggle("Shop Counter Badges"); assert.ok(says(h, "Saving...")); const before = b.saves;
    h.wait(1); assert.ok(says(h, "Saved")); assert.equal(b.saves, before + 1); // one save for quick changes
    assert.equal(b.data[KEY], "QB1;mhb.width=130;ctr.on=0");
    const next = play(b); assert.equal(next.code(), "QB1;mhb.width=130;ctr.on=0"); assert.ok(says(next, "Saved"));
    next.win().all().find(p => p.text === "Reset To Defaults").parent.fire("onactivate"); next.wait(1); assert.equal(b.data[KEY], "QB1;ctr.on=0");
    const entry = next.tool(0); entry.text = "QB1;mhb.gap=10"; entry.fire("oninputsubmit"); next.wait(1); assert.equal(b.data[KEY], "QB1;mhb.gap=10");
    noErrors(h); noErrors(next);
});

test("changes made while loading are kept, without losing the saved rest", () => {
    const b = browser({ [KEY]: "QB1;mhb.width=150;mhb.height=40" }); b.online = false; const h = play(b);
    assert.ok(says(h, "Loading saved settings...")); h.click("Width", "-"); b.online = true; h.wait(21); h.wait(1);
    assert.equal(b.data[KEY], "QB1;mhb.width=100;mhb.height=40"); assert.equal(h.code(), b.data[KEY]); noErrors(h);
});

test("this session's settings win over older saved ones", () => {
    const b = browser({ [KEY]: "QB1;mhb.width=150" }), h = setup(b); h.hud.attrs.QoLBentoSettings = "QB1;mhb.width=90"; h.run(); h.wait(1);
    assert.equal(h.code(), "QB1;mhb.width=90"); assert.equal(b.data[KEY], "QB1;mhb.width=90");
});

test("everything still works when the page is unreachable or storage is blocked", () => {
    const off = browser(); off.online = false; const h = play(off); h.click("Width", "+"); for (let n = 0; n < 6; n++) h.wait(21);
    assert.ok(says(h, "Not saved: storage page unreachable")); assert.equal(h.code(), "QB1;mhb.width=120"); assert.ok(shown(h.i)); noErrors(h);
    const blocked = browser(); blocked.blocked = true; const k = play(blocked); assert.ok(says(k, "Not saved: storage page unreachable")); assert.ok(shown(k.i)); noErrors(k);
    const lost = browser(), l = play(lost); l.wait(1); lost.online = false; l.click("Width", "+"); for (let n = 0; n < 6; n++) l.wait(6);
    assert.ok(says(l, "Not saved: storage page unreachable")); lost.online = true; l.click("Width", "+"); l.wait(1); assert.equal(lost.data[KEY], "QB1;mhb.width=130");
});

test("the page refuses other sites and anything that is not a settings code", () => {
    const b = browser({ [KEY]: "<script>" }), titles = []; b.go({ onTitle: t => titles.push(t) }, "x"); assert.match(titles[0], /^QB_READY:[0-9a-f]{32}:$/);
    const token = titles[0].split(":")[1], send = hash => { titles.length = 0; b.page.location.hash = hash; b.page.on.hashchange(); return titles[0]; };
    assert.equal(send("#" + "0".repeat(32) + ":1:QB1"), undefined); assert.equal(send("#junk"), undefined);
    assert.equal(send("#" + token + ":2:hello"), "QB_ERROR:2"); assert.equal(send("#" + token + ":3:QB1" + ";a=1".repeat(2000)), "QB_ERROR:3"); assert.equal(b.data[KEY], "<script>");
    assert.equal(send("#" + token + ":4:" + encodeURIComponent("QB1;mhb.allyColor=#00FF00")), "QB_SAVED:4"); assert.equal(b.data[KEY], "QB1;mhb.allyColor=#00FF00");
});

// ---- Performance -------------------------------------------------------------
function busyMatch(script) {
    const h = shop(), icons = [];
    for (let n = 0; n < 11; n++) { h.card(n, 60, n < 5 ? "friend" : "enemy", n < 8 ? "HealthVisible" : ""); icons.push(h.icon(n, (n < 8 ? "active " : "") + (n < 5 ? "friend" : "enemy"))); }
    for (let n = 0; n < 170; n++) h.item(n % 40 ? "Item " + n : "Slowing Hex");
    h.shopPanel.classes.delete("gShopOpen"); h.run(script); h.wait(1); h.wait(10); h.step(20);
    // Engine calls per second of play; passes = script runs in that second.
    h.cost = (passes, move = false) => { const start = engine.calls; for (let n = 0; n < passes; n++) { if (move) icons.forEach(i => i._actualxoffset += 1); h.clock.now += 30; h.frame(); } return engine.calls - start; };
    return h;
}

test("engine calls stay within budget", t => {
    const costs = script => {
        const h = busyMatch(script), old = !!script, idle = old ? 33 : 8, r = { still: h.cost(33), moving: h.cost(33, true) };
        h.shopPanel.classes.add("gShopOpen"); if (old) h.hud.classes.add("gShopOpen"); h.step(8); r.shopOpen = h.cost(33); h.shopPanel.classes.delete("gShopOpen"); h.hud.classes.delete("gShopOpen");
        h.hud.classes.add("GameStateHeroSelection"); h.step(8); r.beforeMatch = h.cost(idle); return r;
    };
    const now = costs(); t.diagnostic("calls per second: " + JSON.stringify(now));
    if (process.env.BASELINE) t.diagnostic("baseline: " + JSON.stringify(costs(fs.readFileSync(process.env.BASELINE, "utf8"))));
    assert.ok(now.still < 5000 && now.moving < 7000 && now.beforeMatch < 400, JSON.stringify(now));
});

test("a hidden enemy disappears between ticks, and moving bars keep up", () => {
    const h = setup(), c = h.card(1, 50), i = h.icon(1); h.run(); h.step(3); assert.ok(shown(i));
    i.actualxoffset += 40; h.frame(2); assert.ok(shown(i));
    for (const [set, name] of [[i.classes, "active"], [c.slot.classes, "HealthVisible"]]) for (let n = 0; n < 4; n++) {
        h.step(2); h.frame(n); assert.ok(shown(i)); set.delete(name); h.frame(); assert.equal(shown(i), null); set.add(name); h.step(); assert.ok(shown(i));
    }
    noErrors(h);
});

test("the storage page exists only while loading or saving", () => {
    const b = browser(), h = play(b), page = () => h.hud.all().some(p => p.paneltype === "CitadelHTMLPanel");
    assert.ok(page()); h.wait(1); h.wait(6); assert.ok(!page()); const loads = b.loads;
    h.click("Width", "+"); assert.ok(page()); h.wait(1); assert.equal(b.data[KEY], "QB1;mhb.width=120"); h.wait(6); assert.ok(!page()); assert.equal(b.loads, loads + 1);
    h.run(); assert.ok(!page()); assert.equal(b.loads, loads + 1); assert.equal(h.code(), "QB1;mhb.width=120"); noErrors(h); // HUD reload between matches
});
