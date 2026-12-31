/**
 * Tells letters apart that look alike. A reader takes the 0 in a reference for an O, because letters stand around it. But
 * the same picture shows an amount, a date and plain words in the same type, and what looks like their 0 is a 0.
 */

export interface Picture {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Letter {
  text: string;
  bbox: Box;
}

interface Word extends Letter {
  confidence: number;
  symbols: Letter[];
}

/** What tesseract saw, and where. */
type Page = { paragraphs: { lines: { words: Word[] }[] }[] }[] | null;

/** What each letter may be instead, seen on phone screenshots. Mostly a digit is taken for a letter. */
const LOOKS: Record<string, string> = {
  O: "09", Q: "0", D: "0", T: "1", S: "85", A: "4", I: "1", G: "6", B: "8", Y: "79", Z: "27", E: "6", L: "1", l: "1", o: "0", s: "5",
  0: "O", 1: "I", 2: "Z", 4: "A", 5: "S", 6: "G", 7: "Z", 8: "BS", 9: "O",
};

/** A picture made to waste our memory may have one word all over it. */
const MAX_WORD = 1_500_000;
const [ROWS, COLS] = [16, 24];
/** Distances between two shapes, measured on phone screenshots. The same letter is below SAME, another one above OTHER, nothing alike above ALIKE, and CLOSE is too little to overrule the reader. */
const [CLOSE, SAME, OTHER, ALIKE] = [0.04, 0.19, 0.33, 0.65];
const middle = (numbers: number[]) => numbers.sort((a, b) => a - b)[numbers.length >> 1];
const LOW = /[.,:;'"*_=~^\p{Pd}]/u;

interface Shape {
  /** Its middle, in the picture. */
  x: number;
  tall: number;
  wide: number;
  /** The shape, drawn 16 rows high. */
  bits: Float32Array;
}

/** Every separate shape as tall as a letter. */
function shapesIn({ data, width, height }: Picture, { x0, y0, x1, y1 }: Box): Shape[] {
  const [left, top] = [Math.max(0, x0 - 2), Math.max(0, y0 - 2)];
  const [w, h] = [Math.min(width, x1 + 2) - left, Math.min(height, y1 + 2) - top];
  if (w <= 0 || h <= 0 || w * h > MAX_WORD) return [];
  const grey = Float32Array.from({ length: w * h }, (_, i) => {
    const p = ((Math.floor(i / w) + top) * width + (i % w) + left) * 4;
    return 0.3 * data[p] + 0.6 * data[p + 1] + 0.1 * data[p + 2];
  });
  const sorted = grey.slice().sort();
  const [dark, usual, light] = [0.02, 0.5, 0.98].map((share) => sorted[Math.floor(share * (sorted.length - 1))]);
  if (!(light - dark > 40)) return [];
  const [paper, black] = usual - dark > light - usual ? [light, dark] : [dark, light]; // there is more paper than ink
  const ink = grey.map((shade) => (shade - paper) / (black - paper));

  // The line under a link ties its letters together.
  for (let y = 0; y < h; y++) {
    for (let x = 0, from = 0; x <= w; x++) {
      if (x < w && ink[y * w + x] > 0.4) continue;
      if (x - from > 1.6 * h) ink.fill(0, y * w + from, y * w + x);
      from = x + 1;
    }
  }

  const owner = new Uint32Array(w * h);
  const shapes = [];
  for (let start = 0; start < ink.length; start++) {
    if (owner[start] || ink[start] < 0.5) continue;
    const id = start + 1;
    const spots = [start];
    let [l, r, t, b] = [w, 0, h, 0];
    owner[start] = id;
    for (const i of spots) {
      const [x, y] = [i % w, Math.floor(i / w)];
      [l, r, t, b] = [Math.min(l, x), Math.max(r, x + 1), Math.min(t, y), Math.max(b, y + 1)];
      for (const j of [i - 1, i + 1, i - w, i + w]) if (ink[j] >= 0.5 && !owner[j]) owner[spots[spots.push(j) - 1]] = id;
    }
    shapes.push({ id, l, r, t, tall: b - t, wide: r - l });
  }

  const tallest = shapes.reduce((most, { tall }) => Math.max(most, tall), 0);
  return shapes.filter(({ tall }) => tall > 0.48 * tallest).sort((a, b) => a.l - b.l).map(({ id, l, r, t, tall, wide }) => ({
    x: left + (l + r) / 2,
    tall,
    wide,
    bits: Float32Array.from({ length: ROWS * COLS }, (_, i) => {
      const x = (l + r - 1) / 2 + ((i % COLS) + 0.5 - COLS / 2) * (tall / ROWS);
      const y = t - 0.5 + (Math.floor(i / COLS) + 0.5) * (tall / ROWS);
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const at = (x: number, y: number) => (owner[y * w + x] === id ? Math.min(1, ink[y * w + x]) : 0);
      const row = (y: number) => at(x0, y) * (1 - x + x0) + at(x0 + 1, y) * (x - x0);
      return row(y0) * (1 - y + y0) + row(y0 + 1) * (y - y0);
    }),
  }));
}

function apart(a: Float32Array, b: Float32Array): number {
  let [different, all] = [0, 0];
  for (let i = 0; i < a.length; i++) [different, all] = [different + Math.abs(a[i] - b[i]), all + a[i] + b[i]];
  return different / all;
}

/** The letters on each shape. A reader that is unsure writes both, "S8" for one 8: then the pair is joined that leaves the others in place. */
function onShapes(letters: Letter[], shapes: Shape[]): Letter[][] {
  const groups = letters.map((letter) => [letter]);
  const away = (group: Letter[], shape: Shape) => group.reduce((sum, { bbox }) => sum + Math.abs((bbox.x0 + bbox.x1) / 2 - shape.x), 0);
  while (groups.length > shapes.length) {
    const extra = groups.length - shapes.length;
    const costs = groups.slice(1).map((_, i) => groups.reduce((sum, group, k) => sum + away(group, shapes[Math.max(0, k <= i ? Math.min(k, shapes.length - 1) : k - extra)]), 0));
    const i = costs.indexOf(Math.min(...costs));
    groups.splice(i, 2, [...groups[i], ...groups[i + 1]]);
  }
  return groups;
}

/** Some letters differ from their capital only in size, l is a little taller than I, and only g has a hook at the lower left. */
function sized(letter: string, size: number, bits: Float32Array): string {
  if (/[gq]/.test(letter)) return bits.some((ink, i) => ink > 0.5 && i > 13 * COLS && i % COLS < COLS / 2 - 1) ? "g" : "q";
  if (size < 0.86) return letter === "0" ? "o" : letter.toLowerCase();
  if (/[Ili]/.test(letter)) return size > 1.025 ? "l" : "I";
  return /[cosuvwxz]/.test(letter) && size > 0.93 ? letter.toUpperCase() : letter;
}

/** The text of a picture, line by line. */
export function settle(picture: Picture, page: Page): string {
  const lines = (page ?? []).flatMap(({ paragraphs }) => paragraphs.flatMap(({ lines }) => lines.map(({ words }) => words)));
  const tall = ({ symbols }: Word) => symbols.filter(({ text }) => !LOW.test(text));
  const known: Record<string, Float32Array[]> = {};
  for (const word of lines.flat()) {
    const plain = word.confidence > 85 && /^\W*(?:[A-Z]?[a-z]+|[A-Z]{2,5})\W*$/.test(word.text);
    if (!plain && !/^[^a-z|]*\d[^a-z|]*$/i.test(word.text)) continue;
    const [letters, shapes] = [tall(word), shapesIn(picture, word.bbox)];
    if (letters.length === shapes.length) letters.forEach(({ text }, i) => (known[text] ??= []).push(shapes[i].bits));
  }

  /** In a grainy photo even the same letters differ. */
  const grain = middle(Object.values(known).filter((all) => all.length > 1).map(([a, b]) => apart(a, b))) ?? 0;

  /** How far a shape is from a letter. With three samples or more, one of them may be cut out wrong. */
  const far = (letter: string, shape: Float32Array) => {
    const all = (known[letter] ?? []).slice(0, 12).map((sample) => apart(sample, shape)).sort((a, b) => a - b);
    return all[all.length > 2 ? 1 : 0] ?? 1;
  };

  function decide(said: string[], shape: Float32Array): string {
    // Two zeros look more alike than two of any other letter.
    const wrong = (letter: string) => !!known[letter] && far(letter, shape) > (letter === "0" ? 0.25 : Math.max(OTHER, 2 * grain));
    const right = said.filter((letter) => !wrong(letter));
    const left = right.length ? right : said;
    const first = left.find((letter) => /\d/.test(letter)) ?? left[0];

    const looks = [...new Set(said.flatMap((letter) => [letter, ...(LOOKS[letter] ?? "")]))].map((letter) => ({ letter, d: far(letter, shape) - (letter === first ? CLOSE : 0) }));
    const [nearest] = looks.sort((a, b) => a.d - b.d);
    if (nearest.d < SAME && !(nearest.letter === "8" && !known.B && nearest.d > 0.14)) return nearest.letter;
    if (!wrong(first)) return first;
    if (nearest.d < OTHER && nearest.letter !== first) return nearest.letter;
    const unseen = [...(LOOKS[first] ?? "")].find((letter) => !known[letter]);
    return unseen && (first === "1" || far(first, shape) < ALIKE) ? unseen : first;
  }

  return lines.map((line) => line.map((word) => {
    if (!/[A-Z0-9]{5}|\w{12}/.test(word.text) || !/[A-Z]/.test(word.text)) return word.text;
    const shapes = shapesIn(picture, word.bbox);
    const letters = tall(word);
    const mixed = /[a-z][^/=]*$/.test(word.text);
    if (!shapes.length || letters.length < shapes.length) return word.text;
    const settled = new Map<Letter, string>();
    const capital = middle(shapes.map(({ tall }) => tall));
    onShapes(letters, shapes).forEach((said, i) => {
      const { bits, tall, wide } = shapes[i];
      const texts = said.map(({ text }) => text);
      // Two letters that touch are one wide shape, and a slash often leans on its neighbour.
      const touching = said.length > 1 && (wide > 1.05 * tall ? !/[MW]/i.test(texts.join("")) : /^\/|[a-z]\/$/.test(texts.join("")));
      if (touching) return said.forEach((letter) => settled.set(letter, letter.text));
      const letter = decide(texts, bits);
      settled.set(said[0], mixed ? sized(letter, tall / capital, bits) : letter);
    });
    return word.symbols.map((letter) => (LOW.test(letter.text) ? letter.text : settled.get(letter) ?? "")).join("");
  }).join(" ")).join("\n");
}

/** What is mixed up most often comes first: the bank is asked about a few of them only. */
const SWAPS = ["Il", "S8", "O0", "B8", "IJ", "O9", "0O", "S5", "S9", "I1", "5S", "8B", "lI", "I9", "S6", "Z2", "A4", "4A", "EF", "FE", "2Z", "1I", "Jj", "Yy", "gq", "qg"];

/** What a reference may be with one letter misread. Only the bank knows which one it is. */
export const lookalikes = (ref: string): string[] =>
  SWAPS.filter(([, real]) => /[a-z]/.test(ref) || !/[a-z]/.test(real))
    .flatMap(([seen, real]) => [...ref].flatMap((letter, i) => (letter === seen ? ref.slice(0, i) + real + ref.slice(i + 1) : [])));
