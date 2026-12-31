/** Small tools that read a bank's page. What a payer typed must stay what they typed. */
import { describe, expect, it } from "vitest";
import { htmlRows } from "@/check/text/html";
import { byCell, byLabel } from "@/check/text/labels";
import { clean, money } from "@/check/text/value";

describe("a page", () => {
  it.each([
    ["<tr><td>Note</td><td>a &lt; b &amp;lt;/td&amp;gt;</td></tr>", [["Note", "a < b &lt;/td&gt;"]]],
    ["<p>5 < 6</p><p>7</p>", [["5 < 6"], ["7"]]],
    ["<td>A</td><!-- <td>B</td> --><script>'<td>C</td>'</script><style>td{}</style><td>D</td>", [["A", "D"]]],
    ["<td>A</td><td>half</td><td cla", [["A", "half"]]],
    ["<td>&#65;&#x42;&nbsp;&none;&#x110000;</td>", [["AB &none;&#x110000;"]]],
  ])("%s", (html, rows) => expect(htmlRows(html)).toEqual(rows));
});

describe("a receipt with labels", () => {
  const labels = { from: "Payer", note: "Reason", amount: "Amount", reference: "Reference" };
  const inText = byLabel(labels, [], "amount");
  const inTable = byCell(labels, "amount");

  it.each([
    ["Payer SELAM | Reason rent | Amount 5", { from: "SELAM", note: "rent", amount: "5" }],
    ["Payer SELAM | Amount 9 | Reason rent | Amount 5", null], // twice
    ["Payer SELAM | Reason rent | Reference 7 | Amount 5", null], // this bank prints no reference after the note
  ])("%s", (receipt, read) => {
    const lines = receipt.split(" | ");
    expect(inText(lines.join(" "))).toEqual(read);
    expect(inTable(lines.map((line) => line.split(" ")))).toEqual(read);
  });
});

it.each([
  ["ETB 1,250.50", 1250.5], ["780.00 Birr", 780], [7, 7],
  ["0", undefined], [0, undefined], [-5, undefined], ["ETB-5", undefined], ["1,25.00", undefined], ["5 and 6", undefined], [true, undefined],
])("the amount %j is %j", (written, amount) => expect(money(written)).toBe(amount));

it("the payer's number is shortened, in the note too", () => {
  expect(clean({ fromAccount: "0911000001", note: "call 0911 000 001 or +251911000001" }))
    .toMatchObject({ from: { account: "0*****0001" }, note: "call 0*****0001 or +2*******0001" });
});
