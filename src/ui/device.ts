/** What the page asks of the browser it runs in. */
import { flushSync } from "react-dom";

const is = (query: string) => window.matchMedia(query).matches;
export const isTouch = () => is("(pointer: coarse)");

/** Lets what stays on the page travel to its new place. On a phone, `goal` comes into view in the same movement. */
export function morph(change: () => void, goal?: Element | null) {
  const flies = !!document.startViewTransition && !is("(prefers-reduced-motion: reduce)");
  const update = () => {
    flushSync(change);
    if (is("(max-width: 900px)")) goal?.scrollIntoView({ behavior: flies ? "instant" : "auto" });
  };
  if (!flies) return update();
  document.startViewTransition(update).ready.catch(() => {}); // a newer one took over
}

export function closeKeyboard() {
  if (isTouch() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** What was copied: a text, or a screenshot. */
export async function copied(): Promise<string | Blob> {
  const [item] = await navigator.clipboard.read();
  const type = item?.types.find((type) => type.startsWith("image/")) ?? item?.types.find((type) => type === "text/plain");
  if (!type) return "";
  const blob = await item.getType(type);
  return type === "text/plain" ? (await blob.text()).trim() : blob;
}

/** The end of the shop's own account, so that it is asked for once. A private window forgets it. */
const nameOf = (bank: string) => `check:account:${bank}`;
export const memory = {
  read(bank: string) { try { return localStorage.getItem(nameOf(bank)) ?? ""; } catch { return ""; } },
  write(bank: string, digits: string) { try { localStorage.setItem(nameOf(bank), digits); } catch {} },
};
