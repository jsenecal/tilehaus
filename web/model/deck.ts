/** Versioned binary document for on-device tile-deck configuration. */
export const DECK_DOCUMENT_VERSION = 8;
export const DECK_HEADER_SIZE = 16;         // v1/v2 header
export const DECK_HEADER_SIZE_V3 = 20;      // v3+ appends a 4-byte deck accent
export const DECK_HEADER_SIZE_V5 = 20;      // v5 header (accent + page table)
export const DECK_HEADER_SIZE_V6 = 22;      // v6 appends gridCols/gridRows; v7 keeps it
// v7: each page name in the page table is followed by one byte of page options.
export const DECK_PAGE_BACK = 1;            // the page shows a Back button
// v8: each card ends with a visibility condition: one op byte, then (op != 0)
// the condition's entity and value strings. The tile shows only while it holds.
export const DECK_COND_NONE = 0;            // always shown
export const DECK_COND_IS = 1;              // state is one of the comma-separated values
export const DECK_COND_IS_NOT = 2;          // state is none of them
export const DECK_COND_ABOVE = 3;           // numeric state > value
export const DECK_COND_BELOW = 4;           // numeric state < value
export const DECK_COND_MAX = 4;
export const DECK_ACCENT_DEFAULT = -1;      // -1 = use the built-in card colours
export const DECK_ALIGN_DEFAULT = 5;        // v4 align byte: halign|(valign<<2); 5 = centre/centre
export const DECK_GRID_COLS_DEFAULT = 10;
export const DECK_GRID_ROWS_DEFAULT = 6;
export const DECK_MAX_CARD_COUNT = 128;
// Capacity of the panel's persisted deck blob (tilehaus::kDeckMaxDocumentBytes).
// Enforced here so an oversize deck fails at encode with a useful message rather
// than as a bare 400 from the device's PUT handler.
export const DECK_MAX_DOCUMENT_BYTES = 16384;
export const DECK_MAX_STRING_BYTES = 63;
export const DECK_MAX_ICON_BYTES = 63;
export const DECK_MAX_TYPE = 29;

const MAGIC = [0x44, 0x45, 0x43, 0x4b]; // DECK

export interface DeckCard {
  type: number;
  entity: string;
  title: string;
  w: number;
  h: number;
  entity2: string;
  icon: string;
  iconAlt: string;
  activeColor: number;   // -1 = card default, else 0..0xFFFFFF
  inactiveColor: number;
  hideLabel: boolean;
  detail: boolean;
  followColor: boolean;
  showHilo: boolean;      // Header: show today's high/low beside the weather temp
  transparent: boolean;   // any tile: drop the background (section headers)
  showWeather: boolean;   // Header: show the weather cluster (default true)
  showClock: boolean;     // Header: show the clock + date (default true)
  tightMargins: boolean;  // Blank: shrink the tile inset (section headers)
  align: number;          // Blank text/icon alignment: halign|(valign<<2), each 0/1/2
  page: number;           // which page this card lives on (0 = Home)
  col: number;           // grid column 0..GRID_COLUMNS-1
  row: number;           // grid row, 0-based
  condOp: number;         // visibility condition (DECK_COND_*); 0 = always shown
  condEntity: string;     // the entity the condition reads (op != 0)
  condValue: string;      // what it compares against
}

/** A decoded deck plus its document-level settings. */
export interface DeckDocument {
  accent: number;   // deck accent colour, 0xRRGGBB, or -1 for the built-in defaults
  pages: string[];        // page names, index 0 = Home
  pageBack: boolean[];    // per page: the panel draws a Back button (v7)
  gridCols: number;
  gridRows: number;
  cards: DeckCard[];
}

export class DeckConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeckConfigError";
  }
}

function fail(message: string): never { throw new DeckConfigError(message); }

function encodeString(value: string, label: string, maxLength: number): Uint8Array {
  if (typeof value !== "string") fail(`${label} must be a string`);
  const encoded = new TextEncoder().encode(value);
  if (encoded.length > maxLength) fail(`${label} exceeds ${maxLength} bytes`);
  return encoded;
}

function checkByte(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) fail(`${label} must be 0..255`);
  return value;
}

function checkColor(value: number, label: string): number {
  if (value === -1) return -1;
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) fail(`${label} must be -1 or 0..0xFFFFFF`);
  return value;
}

function writeU16(out: Uint8Array, offset: number, value: number): void {
  out[offset] = value & 0xff;
  out[offset + 1] = (value >>> 8) & 0xff;
}

function writeU32(out: Uint8Array, offset: number, value: number): void {
  out[offset] = value & 0xff;
  out[offset + 1] = (value >>> 8) & 0xff;
  out[offset + 2] = (value >>> 16) & 0xff;
  out[offset + 3] = (value >>> 24) & 0xff;
}

function readU16(input: Uint8Array, offset: number): number {
  return input[offset]! | (input[offset + 1]! << 8);
}

function readU32(input: Uint8Array, offset: number): number {
  return (input[offset]! | (input[offset + 1]! << 8) | (input[offset + 2]! << 16) | (input[offset + 3]! << 24)) >>> 0;
}

function readI32(input: Uint8Array, offset: number): number {
  return input[offset]! | (input[offset + 1]! << 8) | (input[offset + 2]! << 16) | (input[offset + 3]! << 24);
}

function encodeCard(card: DeckCard): Uint8Array {
  if (!Number.isInteger(card.type) || card.type < 0 || card.type > DECK_MAX_TYPE) fail("card type out of range");
  const entity = encodeString(card.entity, "entity", DECK_MAX_STRING_BYTES);
  const title = encodeString(card.title, "title", DECK_MAX_STRING_BYTES);
  const entity2 = encodeString(card.entity2, "entity2", DECK_MAX_STRING_BYTES);
  const icon = encodeString(card.icon, "icon", DECK_MAX_ICON_BYTES);
  const iconAlt = encodeString(card.iconAlt, "iconAlt", DECK_MAX_ICON_BYTES);
  // showWeather/showClock default true and are stored inverted (set bit = hidden)
  // so a deck written before these flags existed decodes to "shown".
  const flags = (card.hideLabel ? 1 : 0) | (card.detail ? 2 : 0) | (card.followColor ? 4 : 0)
    | (card.showHilo ? 8 : 0) | (card.transparent ? 16 : 0)
    | (card.showWeather ? 0 : 32) | (card.showClock ? 0 : 64)
    | (card.tightMargins ? 128 : 0);
  // Condition fields may be missing from a hand-written spec: none = always shown.
  const condOp = card.condOp ?? DECK_COND_NONE;
  if (!Number.isInteger(condOp) || condOp < 0 || condOp > DECK_COND_MAX) fail("condOp out of range");
  const strings = [entity, title, entity2, icon, iconAlt];
  if (condOp !== DECK_COND_NONE) {
    const condEntity = encodeString(card.condEntity ?? "", "condEntity", DECK_MAX_STRING_BYTES);
    if (condEntity.length === 0) fail("a tile's visibility condition needs an entity");
    strings.push(condEntity, encodeString(card.condValue ?? "", "condValue", DECK_MAX_STRING_BYTES));
  }
  const body = new Uint8Array(16 + 1 + strings.reduce((n, s) => n + 1 + s.length, 0));
  body[0] = card.type;
  body[1] = checkByte(card.w, "w");
  body[2] = checkByte(card.h, "h");
  body[3] = flags;
  writeU32(body, 4, checkColor(card.activeColor, "activeColor") >>> 0);
  writeU32(body, 8, checkColor(card.inactiveColor, "inactiveColor") >>> 0);
  body[12] = checkByte(card.col, "col");
  body[13] = checkByte(card.row, "row");
  body[14] = checkByte(card.align, "align");
  body[15] = checkByte(card.page, "page");
  let offset = 16;
  strings.forEach((s, i) => {
    body[offset++] = s.length;
    body.set(s, offset);
    offset += s.length;
    if (i === 4) body[offset++] = condOp;  // the op byte follows the five base strings
  });
  return body;
}

export function encodeDeck(
  cards: DeckCard[], accent: number = DECK_ACCENT_DEFAULT, pages: string[] = ["Home"],
  gridCols: number = DECK_GRID_COLS_DEFAULT, gridRows: number = DECK_GRID_ROWS_DEFAULT,
  pageBack: readonly boolean[] = [],
): Uint8Array {
  if (!Array.isArray(cards)) fail("deck must be an array");
  if (cards.length > DECK_MAX_CARD_COUNT) fail("deck contains too many cards");
  if (pages.length < 1 || pages.length > 255) fail("deck must have 1..255 pages");
  if (gridCols < 1 || gridCols > 40 || gridRows < 1 || gridRows > 40) fail("grid size out of range");
  const pageBodies = pages.map((p) => encodeString(p, "page name", DECK_MAX_STRING_BYTES));
  const bodies = cards.map(encodeCard);
  const pageBytes = pageBodies.reduce((n, s) => n + 1 + s.length + 1, 0);  // name + options
  const payloadLength = pageBytes + bodies.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(DECK_HEADER_SIZE_V6 + payloadLength);
  out.set(MAGIC, 0);
  writeU16(out, 4, DECK_DOCUMENT_VERSION);
  writeU16(out, 6, DECK_HEADER_SIZE_V6);
  writeU32(out, 8, payloadLength);
  writeU16(out, 12, cards.length);
  out[14] = pages.length;
  out[15] = 0;
  writeU32(out, 16, checkColor(accent, "accent") >>> 0);
  out[20] = checkByte(gridCols, "gridCols");
  out[21] = checkByte(gridRows, "gridRows");
  let offset = DECK_HEADER_SIZE_V6;
  pageBodies.forEach((s, i) => {
    out[offset++] = s.length; out.set(s, offset); offset += s.length;
    out[offset++] = pageBack[i] === true ? DECK_PAGE_BACK : 0;
  });
  for (const b of bodies) { out.set(b, offset); offset += b.length; }
  if (out.length > DECK_MAX_DOCUMENT_BYTES)
    fail(`deck is ${out.length} bytes, over the ${DECK_MAX_DOCUMENT_BYTES}-byte device limit`);
  return out;
}

function readString(input: Uint8Array, offset: number, label: string): { value: string; next: number } {
  if (offset >= input.length) fail(`truncated ${label} length`);
  const length = input[offset]!;
  const start = offset + 1;
  if (start + length > input.length) fail(`truncated ${label} body`);
  let value: string;
  try {
    value = new TextDecoder("utf-8", { fatal: true }).decode(input.slice(start, start + length));
  } catch {
    fail(`${label} is not valid UTF-8`);
  }
  return { value, next: start + length };
}

export function decodeDeck(input: Uint8Array): DeckCard[] {
  return decodeDeckDocument(input).cards;
}

export function decodeDeckDocument(input: Uint8Array): DeckDocument {
  if (!(input instanceof Uint8Array) || input.length < DECK_HEADER_SIZE ||
      MAGIC.some((value, index) => input[index] !== value)) {
    fail("invalid deck document header");
  }
  const version = readU16(input, 4);
  if (version < 5 || version > 8) fail("invalid deck document header");
  const headerSize = version >= 6 ? DECK_HEADER_SIZE_V6 : DECK_HEADER_SIZE_V5;
  if (input.length < headerSize ||
      readU16(input, 6) !== headerSize ||
      input[15] !== 0 ||
      readU32(input, 8) !== input.length - headerSize) {
    fail("invalid deck document header");
  }
  const accent = readI32(input, 16);
  const pageCount = input[14]!;
  if (pageCount < 1) fail("invalid page count");
  const gridCols = version >= 6 ? input[20]! : DECK_GRID_COLS_DEFAULT;
  const gridRows = version >= 6 ? input[21]! : DECK_GRID_ROWS_DEFAULT;
  const cardCount = readU16(input, 12);
  if (cardCount > DECK_MAX_CARD_COUNT) fail("deck contains too many cards");
  let offset = headerSize;
  const pages: string[] = [];
  const pageBack: boolean[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    const s = readString(input, offset, "page name"); offset = s.next; pages.push(s.value);
    let options = 0;
    if (version >= 7) {
      if (offset >= input.length) fail("truncated page options");
      options = input[offset++]!;
    }
    pageBack.push((options & DECK_PAGE_BACK) !== 0);
  }
  const cards: DeckCard[] = [];
  for (let index = 0; index < cardCount; index += 1) {
    if (offset + 16 > input.length) fail("truncated card body");
    const type = input[offset]!;
    if (type > DECK_MAX_TYPE) fail("unknown card type");
    const w = input[offset + 1]!, h = input[offset + 2]!, flags = input[offset + 3]!;
    const activeColor = readI32(input, offset + 4);
    const inactiveColor = readI32(input, offset + 8);
    const col = input[offset + 12]!, row = input[offset + 13]!, align = input[offset + 14]!, page = input[offset + 15]!;
    offset += 16;
    const entity = readString(input, offset, "entity"); offset = entity.next;
    const title = readString(input, offset, "title"); offset = title.next;
    const entity2 = readString(input, offset, "entity2"); offset = entity2.next;
    const icon = readString(input, offset, "icon"); offset = icon.next;
    const iconAlt = readString(input, offset, "iconAlt"); offset = iconAlt.next;
    let condOp = DECK_COND_NONE, condEntity = "", condValue = "";
    if (version >= 8) {
      if (offset >= input.length) fail("truncated condition");
      condOp = input[offset++]!;
      if (condOp > DECK_COND_MAX) fail("unknown condition");
      if (condOp !== DECK_COND_NONE) {
        const e = readString(input, offset, "condEntity"); offset = e.next; condEntity = e.value;
        const v = readString(input, offset, "condValue"); offset = v.next; condValue = v.value;
      }
    }
    cards.push({
      type, entity: entity.value, title: title.value, w, h, entity2: entity2.value,
      icon: icon.value, iconAlt: iconAlt.value, activeColor, inactiveColor,
      hideLabel: (flags & 1) !== 0, detail: (flags & 2) !== 0, followColor: (flags & 4) !== 0,
      showHilo: (flags & 8) !== 0, transparent: (flags & 16) !== 0,
      showWeather: (flags & 32) === 0, showClock: (flags & 64) === 0,
      tightMargins: (flags & 128) !== 0, align, page, col, row, condOp, condEntity, condValue,
    });
  }
  if (offset !== input.length) fail("trailing bytes after deck records");
  return { accent, pages, pageBack, gridCols, gridRows, cards };
}
