import { decodeDeck, decodeDeckDocument, encodeDeck, DeckConfigError, DECK_COND_ABOVE, DECK_COND_IS, DECK_MAX_CARD_COUNT, DECK_MAX_DOCUMENT_BYTES, type DeckCard } from "../../web/model/deck";
import { readFileSync } from "node:fs";

function deepEqual(actual: unknown, expected: unknown, message: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message}: expected ${e}, received ${a}`);
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function throws(fn: () => void, message: string): void {
  try {
    fn();
  } catch (error) {
    if (error instanceof DeckConfigError) return;
    throw new Error(`${message}: threw non-DeckConfigError ${String(error)}`);
  }
  throw new Error(`${message}: expected a DeckConfigError`);
}

const BASIC: DeckCard[] = [
  {
    type: 4, entity: "light.desk", title: "Lamp", w: 2, h: 2, entity2: "",
    icon: "\u{F095F}", iconAlt: "\u{F1B1F}", activeColor: -1, inactiveColor: -1,
    hideLabel: false, detail: false, followColor: true, showHilo: false, transparent: false, showWeather: true, showClock: true, tightMargins: false, align: 5, page: 0, col: 0, row: 0, condOp: 0, condEntity: "", condValue: "",
  },
  {
    type: 2, entity: "switch.fan", title: "Fan", w: 2, h: 2, entity2: "",
    icon: "", iconAlt: "", activeColor: 0x2e7d32, inactiveColor: -1,
    hideLabel: true, detail: false, followColor: false, showHilo: false, transparent: false, showWeather: true, showClock: true, tightMargins: false, align: 5, page: 0, col: 3, row: 0, condOp: 0, condEntity: "", condValue: "",
  },
];

export function runDeckCodecTests(): void {
  // Round-trip
  deepEqual(decodeDeck(encodeDeck(BASIC)), BASIC, "basic round-trip");
  deepEqual(decodeDeck(encodeDeck([])), [], "empty deck round-trip");

  // Header integrity
  const good = encodeDeck(BASIC);
  const badMagic = good.slice(); badMagic[0] = 0x00;
  throws(() => decodeDeck(badMagic), "bad magic rejected");
  const badVersion = good.slice(); badVersion[4] = 0x04;
  throws(() => decodeDeck(badVersion), "pre-v5 rejected");
  throws(() => decodeDeck(good.slice(0, 8)), "truncated header rejected");
  throws(() => decodeDeck(good.slice(0, good.length - 1)), "truncated body rejected");

  // Field bounds
  throws(() => encodeDeck([{ ...BASIC[0]!, type: 99 }]), "unknown type rejected");
  throws(() => encodeDeck([{ ...BASIC[0]!, entity: "x".repeat(64) }]), "oversize string rejected");
  throws(() => encodeDeck(new Array(DECK_MAX_CARD_COUNT + 1).fill(BASIC[0]!)), "too many cards rejected");

  // A full-size deck round-trips and still fits the device's persisted blob.
  {
    const full = new Array(DECK_MAX_CARD_COUNT).fill(null).map((_, i): DeckCard => ({
      ...BASIC[0]!, col: (i * 2) % 12, row: 0, page: Math.floor(i / 6),
    }));
    const bytes = encodeDeck(full, -1, ["Home"], 12, 7);
    assert(bytes.length <= DECK_MAX_DOCUMENT_BYTES, "max-card deck fits the blob");
    deepEqual(decodeDeck(bytes), full, "max-card deck round-trips");
  }
  // ...and a deck that overflows the blob is rejected at encode.
  {
    const fat: DeckCard = {
      ...BASIC[0]!, entity: "x".repeat(63), title: "y".repeat(63), entity2: "z".repeat(63),
      icon: "i".repeat(63), iconAlt: "a".repeat(63),
    };
    throws(() => encodeDeck(new Array(DECK_MAX_CARD_COUNT).fill(fat)), "oversize deck rejected");
  }

  // Golden fixture: the committed bytes both codecs are pinned to.
  const fixture = new Uint8Array(readFileSync("tests/firmware/fixtures/deck_basic.bin"));
  deepEqual(Array.from(encodeDeck(BASIC)), Array.from(fixture), "encode matches golden fixture");
  deepEqual(decodeDeck(fixture), BASIC, "decode of golden fixture matches BASIC");

  // --- v2 absolute placement ---
  {
    const card: DeckCard = {
      type: 4, entity: "light.desk", title: "Lamp", w: 2, h: 3,
      entity2: "", icon: "", iconAlt: "", activeColor: -1, inactiveColor: -1,
      hideLabel: false, detail: false, followColor: false, showHilo: false, transparent: false, showWeather: true, showClock: true, tightMargins: false, align: 5, page: 0, col: 4, row: 2, condOp: 0, condEntity: "", condValue: "",
    };
    const round = decodeDeck(encodeDeck([card]));
    assert(round[0]!.col === 4 && round[0]!.row === 2, "col/row round-trip");
  }
  // --- v3 deck accent round-trips ---
  {
    const doc = decodeDeckDocument(encodeDeck(BASIC, 0x3AA0FF));
    assert(doc.accent === 0x3AA0FF, "accent round-trip");
    deepEqual(doc.cards, BASIC, "cards intact alongside accent");
    assert(decodeDeckDocument(encodeDeck(BASIC)).accent === -1, "default accent is -1");
  }
  // --- v5 pages ---
  {
    const home: DeckCard = { ...BASIC[0]!, page: 0 };
    const sub: DeckCard = { ...BASIC[1]!, type: 21, entity: "light.x", entity2: "Lights", page: 1 };
    const doc = decodeDeckDocument(encodeDeck([home, sub], -1, ["Home", "Lights"]));
    assert(JSON.stringify(doc.pages) === JSON.stringify(["Home", "Lights"]), "pages round-trip");
    assert(doc.cards[1]!.page === 1 && doc.cards[1]!.type === 21, "page + Page type round-trip");
    assert(doc.cards[1]!.entity2 === "Lights", "target page name in entity2");
  }
  // --- v6 grid size ---
  {
    const doc = decodeDeckDocument(encodeDeck(BASIC, -1, ["Home"], 8, 4));
    assert(doc.gridCols === 8 && doc.gridRows === 4, "grid size round-trip");
  }
  // a v5 doc decodes with the 10x6 default grid
  {
    const v5 = new Uint8Array(readFileSync("tests/firmware/fixtures/deck_v5_pages.bin"));
    const doc = decodeDeckDocument(v5);
    assert(doc.gridCols === 10 && doc.gridRows === 6, "v5 defaults to 10x6");
    assert(doc.pages.length === 2, "v5 pages still decode");
    assert(doc.pageBack.length === 2 && !doc.pageBack[0] && !doc.pageBack[1], "v5 pages have no Back button");
  }
  // a v6 doc decodes, with no page options
  {
    const v6 = new Uint8Array(readFileSync("tests/firmware/fixtures/deck_v6_grid.bin"));
    const doc = decodeDeckDocument(v6);
    assert(doc.gridCols === 8 && doc.gridRows === 4, "v6 grid still decodes");
    assert(doc.pageBack.length === 1 && !doc.pageBack[0], "v6 pages have no Back button");
  }
  // --- v7 page options: the Back button ---
  {
    const doc = decodeDeckDocument(encodeDeck(BASIC, -1, ["Home", "Lights", "House"], 10, 6, [false, true]));
    assert(JSON.stringify(doc.pageBack) === JSON.stringify([false, true, false]), "pageBack round-trips, missing = off");
    const v7 = new Uint8Array(readFileSync("tests/firmware/fixtures/deck_v7_pages.bin"));
    const pinned = decodeDeckDocument(v7);
    assert(JSON.stringify(pinned.pages) === JSON.stringify(["Home", "Lights"]), "v7 fixture pages");
    assert(JSON.stringify(pinned.pageBack) === JSON.stringify([false, true]), "v7 fixture Back flags");
    assert(pinned.cards.every((c) => c.condOp === 0 && c.condEntity === "" && c.condValue === ""), "v7 tiles have no condition");
    // A page table cut off before a page's options byte is an error.
    const cut = encodeDeck([], -1, ["Home"]);
    throws(() => decodeDeckDocument(cut.slice(0, cut.length - 1)), "missing page options rejected");
  }

  // --- v8 visibility conditions ---
  {
    const plain: DeckCard = { ...BASIC[1]!, col: 0 };
    const shown: DeckCard = { ...BASIC[1]!, type: 10, entity: "lock.front_door", title: "Door", col: 2,
      hideLabel: false, activeColor: -1, condOp: DECK_COND_IS, condEntity: "binary_sensor.front_door", condValue: "on" };
    const v8 = new Uint8Array(readFileSync("tests/firmware/fixtures/deck_v8_conditions.bin"));
    const pinned = decodeDeckDocument(v8);
    assert(pinned.cards[0]!.condOp === 0 && pinned.cards[0]!.condEntity === "", "plain tile: no condition");
    assert(pinned.cards[1]!.condOp === DECK_COND_IS && pinned.cards[1]!.condEntity === "binary_sensor.front_door"
      && pinned.cards[1]!.condValue === "on", "v8 fixture condition");
    deepEqual(Array.from(encodeDeck(pinned.cards)), Array.from(v8), "v8 fixture re-encodes byte for byte");
    deepEqual(decodeDeck(encodeDeck([plain, shown])), [plain, shown], "condition round-trips");
    const above: DeckCard = { ...shown, condOp: DECK_COND_ABOVE, condEntity: "sensor.temp", condValue: "25" };
    deepEqual(decodeDeck(encodeDeck([above])), [above], "numeric condition round-trips");
    // With no condition, the entity and value are not stored.
    const off = decodeDeck(encodeDeck([{ ...shown, condOp: 0 }]))[0]!;
    assert(off.condEntity === "" && off.condValue === "", "op 0 drops the condition strings");
    // A spec written before conditions (fields missing) encodes as always shown.
    const legacy = { ...BASIC[0]! } as Partial<DeckCard>;
    delete legacy.condOp; delete legacy.condEntity; delete legacy.condValue;
    assert(decodeDeck(encodeDeck([legacy as DeckCard]))[0]!.condOp === 0, "missing condition = always shown");
    throws(() => encodeDeck([{ ...shown, condEntity: "" }]), "condition without an entity rejected");
    throws(() => encodeDeck([{ ...shown, condOp: 5 }]), "unknown condition op rejected");
    const bad = encodeDeck([shown]);
    bad[bad.length - 1 - 2 - 24 - 1 - 1] = 9;  // the op byte: op, len+entity(24), len+value(2)
    throws(() => decodeDeck(bad), "unknown condition op rejected on decode");
  }

  // --- Action (23) to Media (29); 30 is not a type ---
  {
    const action: DeckCard = { ...BASIC[1]!, type: 23, entity: "", entity2: "doorbell" };
    const timer: DeckCard = { ...BASIC[1]!, type: 24, entity: "timer.pasta", col: 6 };
    const doc = decodeDeckDocument(encodeDeck([action, timer]));
    assert(doc.cards[0]!.type === 23 && doc.cards[0]!.entity2 === "doorbell", "Action round-trips");
    assert(doc.cards[1]!.type === 24 && doc.cards[1]!.entity === "timer.pasta", "Timer round-trips");
    assert(decodeDeckDocument(encodeDeck([{ ...action, type: 25 }])).cards[0]!.type === 25, "Garage round-trips");
    assert(decodeDeckDocument(encodeDeck([{ ...action, type: 26, entity2: "0..100 <20" }])).cards[0]!.entity2 === "0..100 <20", "Gauge round-trips");
    assert(decodeDeckDocument(encodeDeck([{ ...action, type: 27, entity2: "JST-9" }])).cards[0]!.entity2 === "JST-9", "Clock round-trips");
    assert(decodeDeckDocument(encodeDeck([{ ...action, type: 28 }])).cards[0]!.type === 28, "Wi-Fi share round-trips");
    assert(decodeDeckDocument(encodeDeck([{ ...action, type: 29, entity: "media_player.office" }])).cards[0]!.entity === "media_player.office", "Media round-trips");
    throws(() => encodeDeck([{ ...action, type: 30 }]), "type 30 rejected");
  }
}
