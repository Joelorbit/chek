import { Close, Doubt, Tick } from "./icons";
import { Mark } from "./Mark";
import type { Verdict } from "./ask";

const WAVES = 14;
const RING = Array.from({ length: 280 }, (_, i) => {
  const angle = (i / 280) * 2 * Math.PI;
  const r = 100 + 11 * Math.sin(WAVES * angle);
  return `${(r * Math.cos(angle)).toFixed(1)},${(r * Math.sin(angle)).toFixed(1)}`;
}).join(" ");

/** The pattern of a banknote: wavy rings, each turned a little further than the one before. */
const Rings = ({ count }: { count: number }) => Array.from({ length: count }, (_, i) => <polygon key={i} points={RING} transform={`rotate(${(i * 360) / WAVES / count})`} />);

const Rosette = () => <svg className="rosette" viewBox="-113 -113 226 226" aria-hidden="true"><Rings count={3} /></svg>;

const SIZES = [1, 1.42, 1.98, 2.72, 3.68];
export const Banknote = () => (
  <svg className="banknote" viewBox="-400 -400 800 800" aria-hidden="true">
    {SIZES.map((size) => <g key={size} transform={`scale(${size})`}><Rings count={4} /></g>)}
  </svg>
);

const MARKS = { good: <Tick />, bad: <Close />, unsure: <Doubt /> };

/** The bank's logo in a banknote seal. It turns while the bank is asked and stands still when it has answered. */
export const Seal = ({ bank, tone }: { bank?: string; tone?: Verdict["tone"] }) => (
  <div className="seal" data-tone={tone}>
    <span className="ring"><Rosette /><Rosette /></span>
    {bank ? <Logo bank={bank} /> : <span className="logo"><Mark /></span>}
    {tone && <span className="mark">{MARKS[tone]}</span>}
  </div>
);

/** A bank's own logo. The name always stands beside it, so it has no text of its own. */
// eslint-disable-next-line @next/next/no-img-element -- small, already the right size, and served from here
export const Logo = ({ bank }: { bank: string }) => <img className="logo" src={`/banks/${bank}.webp`} width={160} height={160} alt="" decoding="async" draggable={false} />;
