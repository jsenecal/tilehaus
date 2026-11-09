"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { loadTypeScriptModule } = require("./load_typescript_module");

const { encodeDeck } = loadTypeScriptModule("web/model/deck.ts");

const BASIC = [
  {
    type: 4, entity: "light.desk", title: "Lamp", w: 2, h: 2, entity2: "",
    icon: "\u{F095F}", iconAlt: "\u{F1B1F}", activeColor: -1, inactiveColor: -1,
    hideLabel: false, detail: false, followColor: true, showHilo: false, transparent: false, showWeather: true, showClock: true, tightMargins: false, align: 5, page: 0, col: 0, row: 0,
    condOp: 0, condEntity: "", condValue: "",
  },
  {
    type: 2, entity: "switch.fan", title: "Fan", w: 2, h: 2, entity2: "",
    icon: "", iconAlt: "", activeColor: 0x2e7d32, inactiveColor: -1,
    hideLabel: true, detail: false, followColor: false, showHilo: false, transparent: false, showWeather: true, showClock: true, tightMargins: false, align: 5, page: 0, col: 3, row: 0,
    condOp: 0, condEntity: "", condValue: "",
  },
];

const out = path.resolve(__dirname, "../tests/firmware/fixtures/deck_basic.bin");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(encodeDeck(BASIC)));
console.log(`wrote ${out} (${fs.statSync(out).size} bytes)`);

// NOTE: deck_v5_pages.bin is intentionally NOT regenerated here — it is a frozen
// v5 fixture (20-byte header, no grid bytes) that the tests use to prove a v5
// document still decodes (with the 10x6 default grid). encodeDeck now emits v6,
// so regenerating it would change its version.

// deck_v6_grid.bin (a v6 document with an 8x4 grid) is frozen the same way:
// encodeDeck now emits v7, which adds a page-options byte after each page name.

// deck_v7_pages.bin (a v7 document whose second page shows the Back button) is
// frozen too: encodeDeck now emits v8, which ends each tile with a condition.

// A v8 document: one plain tile, and one that shows only while a door is open,
// to pin the condition bytes on both the TS and C++ decoders.
const FAN = { type: 2, entity: "switch.fan", title: "Fan", w: 2, h: 2, entity2: "", icon: "", iconAlt: "", activeColor: -1, inactiveColor: -1, hideLabel: false, detail: false, followColor: false, showHilo: false, transparent: false, showWeather: true, showClock: true, tightMargins: false, align: 5, page: 0, col: 0, row: 0, condOp: 0, condEntity: "", condValue: "" };
const LOCK = { ...FAN, type: 10, entity: "lock.front_door", title: "Door", col: 2, condOp: 1, condEntity: "binary_sensor.front_door", condValue: "on" };
const condOut = path.resolve(__dirname, "../tests/firmware/fixtures/deck_v8_conditions.bin");
fs.writeFileSync(condOut, Buffer.from(encodeDeck([FAN, LOCK])));
console.log(`wrote ${condOut} (${fs.statSync(condOut).size} bytes)`);
