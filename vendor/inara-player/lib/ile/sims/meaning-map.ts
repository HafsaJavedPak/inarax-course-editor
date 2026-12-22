// Copied from inara-next lib/ile/sims/meaning-map.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Layout and neighbour lookups for the `meaning_map` block, kept free of React so they can be
 * tested. Authors only list groups and words; the map is laid out here so that every word
 * sits nearer the rest of its group than any word of another group.
 */

export type MapGroup = { id: string; label: string };
export type MapWordInput = { id: string; label: string; group_id: string };
/** A word with its place on the map, in % of the map's width (x) and height (y). */
export type MapWord = MapWordInput & { x: number; y: number };
export type MapLabel = MapGroup & { x: number; y: number };

export const MAX_GROUPS = 4;
export const MAX_WORDS_PER_GROUP = 4;

/** Group centres: far apart, in the corners for four, a triangle for three, side by side for two. */
const CENTRES: Record<number, { x: number; y: number }[]> = {
  2: [
    { x: 24, y: 44 },
    { x: 76, y: 56 },
  ],
  3: [
    { x: 23, y: 25 },
    { x: 77, y: 28 },
    { x: 50, y: 78 },
  ],
  4: [
    { x: 24, y: 25 },
    { x: 76, y: 27 },
    { x: 25, y: 76 },
    { x: 76, y: 74 },
  ],
};

/**
 * Fixed fallback shapes for a group of 2, 3 or 4 words (offsets in %), used only if the random
 * scatter can't produce a clean layout. Any two words are at least 7% apart down, so chips don't
 * collide even on a narrow screen.
 */
const SHAPES: Record<number, { x: number; y: number }[]> = {
  2: [
    { x: -8, y: -4 },
    { x: 9, y: 6 },
  ],
  3: [
    { x: -9, y: -9 },
    { x: 9, y: -2 },
    { x: -2, y: 10 },
  ],
  4: [
    { x: -9, y: -10 },
    { x: 9, y: -3 },
    { x: -8, y: 5 },
    { x: 10, y: 12 },
  ],
};

/** A small, seeded random number generator (mulberry32), so a map always lays out the same way. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Words of one group this close across must be at least this far apart down. */
const MIN_ACROSS = 17;
const MIN_DOWN = 7;
const SPREAD_X = 10.5;
const SPREAD_Y = 13;
/** Highest a group's name can sit without the map's top edge cutting it. */
const LABEL_MIN_Y = 4;

/** The map's size in px on a small phone and on a desktop, with the size of a word's chip there. */
const SCREENS = [
  { width: 280, height: 420, chipPadding: 20, chipHeight: 28 },
  { width: 600, height: 375, chipPadding: 24, chipHeight: 32 },
] as const;
const PHONE = SCREENS[0];
const CHIP_LETTER_PX = 8;
const LABEL_LETTER_PX = 11;

type Spot = { label: string; x: number; y: number };

const chipWidth = (label: string, screen: (typeof SCREENS)[number]) => label.length * CHIP_LETTER_PX + screen.chipPadding;

/** True when two words' chips would touch on a phone or on a desktop. */
export function chipsOverlap(a: Spot, b: Spot): boolean {
  return SCREENS.some(
    (screen) =>
      (Math.abs(a.x - b.x) / 100) * screen.width < (chipWidth(a.label, screen) + chipWidth(b.label, screen)) / 2 &&
      (Math.abs(a.y - b.y) / 100) * screen.height < screen.chipHeight,
  );
}

/** Moves a centre in from the left or right edge so something `widthPx` wide isn't cut off on a phone. */
function keepInside(x: number, widthPx: number): number {
  const half = Math.min(50, ((widthPx / 2 + 4) / PHONE.width) * 100);
  return Math.min(100 - half, Math.max(half, x));
}

/**
 * A random scatter of a group's words around its centre, no two of them overlapping. Returns
 * null if the random draws couldn't fit them, so the caller can fall back to a fixed shape.
 */
function scatter(labels: string[], centre: { x: number; y: number }, random: () => number): Spot[] | null {
  for (let attempt = 0; attempt < 200; attempt++) {
    const spots: Spot[] = [];
    for (const label of labels) {
      const before = spots.length;
      for (let tries = 0; tries < 40 && spots.length === before; tries++) {
        const spot = {
          label,
          x: keepInside(centre.x + (random() * 2 - 1) * SPREAD_X, chipWidth(label, PHONE)),
          y: centre.y + (random() * 2 - 1) * SPREAD_Y,
        };
        const clear = spots.every(
          (other) =>
            (Math.abs(spot.x - other.x) >= MIN_ACROSS || Math.abs(spot.y - other.y) >= MIN_DOWN) && !chipsOverlap(spot, other),
        );
        if (clear) spots.push(spot);
      }
      if (spots.length === before) break;
    }
    if (spots.length === labels.length) return spots;
  }
  return null;
}

function place(groups: MapGroup[], words: MapWordInput[], salt: number, random: boolean) {
  const centres = CENTRES[Math.min(Math.max(groups.length, 2), MAX_GROUPS)];
  const placed: MapWord[] = [];
  const labels: MapLabel[] = [];
  groups.forEach((group, gi) => {
    const base = centres[gi] ?? centres[centres.length - 1];
    const members = words.filter((w) => w.group_id === group.id).slice(0, MAX_WORDS_PER_GROUP);
    const rng = seededRandom(hash(`${group.id}|${members.map((m) => m.id).join(",")}|${salt}`));
    // Nudge each group's centre a little too, so the clusters don't sit on a perfect grid.
    const c = random ? { x: base.x + (rng() - 0.5) * 6, y: base.y + (rng() - 0.5) * 6 } : base;
    const spots =
      (random ? scatter(members.map((m) => m.label), c, rng) : null) ??
      (SHAPES[Math.max(members.length, 2)] ?? SHAPES[4])
        .slice(0, members.length)
        .map((p, i) => ({
          x: keepInside(c.x + (gi % 2 === 1 ? -p.x : p.x), chipWidth(members[i].label, PHONE)),
          y: c.y + p.y,
        }));
    members.forEach((w, i) => placed.push({ ...w, x: spots[i].x, y: spots[i].y }));
    const top = Math.min(...spots.map((spot) => spot.y));
    labels.push({ ...group, x: keepInside(c.x, group.label.length * LABEL_LETTER_PX), y: Math.max(LABEL_MIN_Y, top - 7) });
  });
  return { words: placed, labels };
}

const LAYOUT_TRIES = 60;

/**
 * Lays the map out automatically: each group gets its own random scatter (seeded by its words,
 * so it is the same on every visit), redrawn until every group sits clearly apart and no two
 * words touch. When long words make that impossible it keeps the draw with the fewest touching,
 * and if the groups never come apart it falls back to fixed shapes, which always are.
 */
export function layoutMap(groups: MapGroup[], words: MapWordInput[]): { words: MapWord[]; labels: MapLabel[] } {
  let best: { layout: ReturnType<typeof place>; overlaps: number } | null = null;
  for (let salt = 0; salt < LAYOUT_TRIES; salt++) {
    const layout = place(groups, words, salt, true);
    if (!groupsAreSeparated(layout.words) || !layout.words.every((w) => w.x > 3 && w.x < 97 && w.y > 4 && w.y < 96)) continue;
    const overlaps = layout.words.filter((w, i) => layout.words.some((o, j) => j > i && chipsOverlap(w, o))).length;
    if (overlaps === 0) return layout;
    if (!best || overlaps < best.overlaps) best = { layout, overlaps };
  }
  return best?.layout ?? place(groups, words, 0, false);
}

const distance = (a: MapWord, b: MapWord) => Math.hypot(a.x - b.x, a.y - b.y);

/** The other words in the same group, nearest first. */
export function nearestInGroup(words: MapWord[], word: MapWord): MapWord[] {
  return words
    .filter((w) => w.id !== word.id && w.group_id === word.group_id)
    .sort((a, b) => distance(word, a) - distance(word, b));
}

/** The word furthest away on the whole map. */
export function furthest(words: MapWord[], word: MapWord): MapWord | null {
  let best: MapWord | null = null;
  for (const w of words) {
    if (w.id === word.id) continue;
    if (!best || distance(word, w) > distance(word, best)) best = w;
  }
  return best;
}

/** True when every word's group mates are all nearer to it than any word of another group. */
export function groupsAreSeparated(words: MapWord[]): boolean {
  return words.every((w) => {
    const mates = words.filter((o) => o.id !== w.id && o.group_id === w.group_id);
    const others = words.filter((o) => o.group_id !== w.group_id);
    if (!mates.length || !others.length) return true;
    return Math.max(...mates.map((m) => distance(w, m))) < Math.min(...others.map((o) => distance(w, o)));
  });
}
