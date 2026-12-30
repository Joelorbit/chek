/** Two made-up answers, for people who want to see how it looks first. */
import { said } from "./ask";

/** Five minutes ago, the way Telebirr prints it. */
function justNow(): string {
  const [date, time] = new Date(Date.now() + 175 * 60_000).toISOString().split("T");
  return `${date.split("-").reverse().join("-")} ${time.slice(0, 8)}`;
}

const telebirr = { bank: "telebirr", bankName: "Telebirr", bankPage: "" };

export const examples = {
  real: () => said({
    verified: true, ...telebirr, reference: "DLV0SAMPLE", amount: 1250, currency: "ETB", date: justNow(), status: "Completed",
    from: { name: "Hanna Tesfaye" }, to: { name: "Your shop", account: "2519****0042" }, note: "black shoes, size 42",
  }),
  fake: () => said({ verified: false, paid: false, code: "notFound", ...telebirr, error: "An example: the screenshot looked perfect, but Telebirr has no such receipt. Nobody paid." }),
};
