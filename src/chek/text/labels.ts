/**
 * Finding values by the label beside them. One value is typed by the payer, the note, and it can say
 * "Amount 5000". So a receipt is refused when a label is there twice, or when the labels after the
 * note are not the ones the bank prints there, in that order.
 */
type Labels<K extends string> = Record<K, string>;

function collect<K extends string>(hits: [K, string][], afterNote: K[]): Partial<Record<K, string>> | null {
  const order = hits.map(([key]) => key);
  const note = order.findIndex((key) => key === "note");
  const after = note < 0 ? [] : order.slice(note + 1);
  const expected = afterNote.filter((key) => after.includes(key));
  const sound = new Set(order).size === order.length && String(after) === String(expected);
  return sound ? (Object.fromEntries(hits.map(([key, value]) => [key, value.trim()])) as Partial<Record<K, string>>) : null;
}

/** For text that runs on: a value ends where the next label, or one of `stops`, begins. */
export function byLabel<K extends string>(labels: Labels<K>, stops: string[] = [], ...afterNote: NoInfer<K>[]) {
  const keys = Object.keys(labels) as K[];
  const any = new RegExp(`(?:${[...stops, ...keys.map((k) => `(?<${k}>${labels[k]})`)].join("|")})[\\s:]*`, "g");

  return (text: string) => {
    const marks = [...text.matchAll(any)];
    return collect(marks.flatMap((m, i): [K, string][] => {
      const key = keys.find((k) => m.groups?.[k]);
      return key ? [[key, text.slice(m.index + m[0].length, marks[i + 1]?.index)]] : [];
    }), afterNote);
  };
}

/** An Amharic label with its English after a slash. */
const BILINGUAL = /^[\u1200-\u139f][^A-Za-z]{0,119}\/\s*[A-Za-z]/;

/** For tables: the value is in the next cell, or under its label when the whole row is labels. */
export function byCell<K extends string>(labels: Labels<K>, ...afterNote: NoInfer<K>[]) {
  const keys = Object.keys(labels) as K[];
  const exact = keys.map((k) => new RegExp(`^[^A-Za-z]*(?:${labels[k]})[\\s:.]*$`, "i"));
  const keyOf = (cell: string): K | undefined => (cell.length <= 200 ? keys[exact.findIndex((label) => label.test(cell))] : undefined);
  const isLabel = (cell: string) => !!keyOf(cell) || BILINGUAL.test(cell);

  return (rows: string[][]) =>
    collect(rows.flatMap((row, y) => {
      const cells = row.filter((cell) => cell !== ":");
      const below = rows[y + 1] ?? [];
      const heads = cells.every(isLabel) && below.length === cells.length && !below.some(isLabel);
      return cells.flatMap((cell, x): [K, string][] => {
        const key = keyOf(cell);
        const value = heads && key !== "note" ? below[x] : cells[x + 1];
        return key ? [[key, value && !isLabel(value) ? value : ""]] : [];
      });
    }), afterNote);
}
