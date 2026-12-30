/** Finds a receipt in the text of a message or a screenshot. */
const LINK = /(?<![\w.@-])(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?[/?#][^\s"'<>]+/gi;
const LABEL = /\b(?:reference|ref|transaction|invoice|receipt)\s*(?:id|no|number|ref)?\b[^A-Za-z0-9\n]*\n?\s*([A-Z0-9-]{8,30})\b/gi;

/** FT references, also with the end of an account behind them, Awash codes, and capitals mixed with digits in the lengths the banks use. */
const SHAPE = /(?<![\w-])(?:FT[A-Z0-9]{8,20}|[A-Z0-9]{10}-[A-Z0-9]{6}|(?!ETB)(?:[A-Z0-9]{10,11}|[A-Z0-9]{16}|[A-Z0-9]{24}|[A-Z0-9]{27}))(?![\w-])/g;

const isMixed = (word: string) => /\d/.test(word) && /[A-Z]/i.test(word);

/** Every link with something after its host, also one written without https. */
export const linksIn = (text: string): string[] =>
  (text.match(LINK) ?? []).map((link) => link.replace(/[.,;:!?)\]]+$/, "").replace(/^(?!https?:)/i, "https://"));

export const referenceIn = (text: string): string | undefined =>
  [...text.matchAll(LABEL)].map((label) => label[1]).find(isMixed) ?? text.match(SHAPE)?.find(isMixed);
