/**
 * One made-up receipt per bank, laid out as the bank lays it out. Every sample is the same payment:
 * SELAM GIRMA paid MARTA ALEMU 1,250.50 birr on 31 December 2026 at 09:05.
 */
export const SHOP = "MARTA ALEMU";
const PAYER = "SELAM GIRMA";

export interface Sample {
  bank: string;
  /** What the customer sends. */
  receipt: string;
  account?: string;
  phone?: string;
  /** What must be asked, and nothing else. */
  url: string;
  /** The bank's answer. The payer typed the note. */
  answer(note?: string, status?: string): string | Buffer;
  /** The reference it prints. */
  reference?: string;
  toAccount?: string;
  /** The shop's own account. */
  shop: string;
}

export const page = (title: string, rows: string[][]) =>
  `<!DOCTYPE html><html><head><title>${title}</title><style>td{color:red}</style><script>var a = "<td>Amount</td><td>1</td>";</script></head>
<body><table>${rows.map((row) => `<tr>${row.map((cell) => `<td class="c"> ${cell} </td>`).join("")}</tr>`).join("\n")}</table></body></html>`;

/** A line of text per row, its cells side by side. */
export function pdf(rows: string[][]): Buffer {
  const ink = rows.flatMap((cells, y) => cells.map((cell, x) => `BT /F 8 Tf ${20 + x * 200} ${820 - y * 14} Td (${cell.replace(/[\\()]/g, "\\$&")}) Tj ET`)).join("\n");
  const parts = [
    `<</Length ${ink.length}>>stream\n${ink}\nendstream`,
    "<</Type/Page/Contents 1 0 R/Resources<</Font<</F 3 0 R>>>>/MediaBox[0 0 600 840]/Parent 4 0 R>>",
    "<</Type/Font/BaseFont/Helvetica/Subtype/Type1>>",
    "<</Type/Pages/Count 1/Kids[2 0 R]>>",
    "<</Type/Catalog/Pages 4 0 R>>",
  ];
  let file = "%PDF-1.4\n";
  const index = parts.map((object, i) => {
    const at = String(file.length).padStart(10, "0");
    file += `${i + 1} 0 obj${object}endobj\n`;
    return `${at} 00000 n \n`;
  });
  return Buffer.from(`${file}xref\n0 6\n0000000000 65535 f \n${index.join("")}trailer<</Size 6/Root 5 0 R>>\nstartxref\n${file.length}\n%%EOF`, "latin1");
}

const json = (value: unknown) => JSON.stringify(value);

const cbePdf = (note = "rent") => pdf([
  ["Commercial Bank of Ethiopia"], ["VAT Invoice / Customer Receipt"], ["Payment / Transaction Information"],
  ["Payer", PAYER], ["Account", "1****4321"], ["Receiver", SHOP], ["Account", "1****6171"],
  ["Payment Date & Time", "12/31/2026, 9:05:00 AM"], ["Reference No. (VAT Invoice No)", "FT26365ABCDE"],
  ["Reason / Type of service", note], ["Transferred Amount", "1,250.50 ETB"],
  ["Commission or Service Charge", "0.50 ETB"], ["15% VAT on Commission", "0.08 ETB"], ["Total amount debited from customers account", "1,251.08 ETB"],
]);

const telebirr = (...party: string[][]) => (note = "rent", status = "Completed") => page("telebirr receipt", [
  ["የከፋይ ስም/Payer Name", PAYER, ""], ["የከፋይ ቴሌብር ቁ./Payer telebirr no.", "2519****0001", ""], ...party,
  ["የክፍያው ሁኔታ/transaction status", status, ""],
  ["የክፍያ ቁጥር/Invoice No.", "የክፍያ ቀን/Payment date", "የተከፈለው መጠን/Settled Amount"], ["DLV0SAMPLE", "31-12-2026 09:05:00", "1,250.50 Birr"],
  ["የአገልግሎት ክፍያ/Service fee", "0.87 Birr"], ["ጠቅላላ የተከፈለ/Total Paid Amount", "1,251.37 Birr"], ["የክፍያ ምክንያት/Payment Reason", "Send Money to Registered Customer"],
  ["የደንበኛ መልእክት/Customer Note", note, ""], ["Scan the QR using telebirr SuperApp"],
]);

const mpesa = (note = "rent") => json({
  responseCode: "0", responseDescription: "Success",
  base64Data: pdf([
    ["Safaricom M-PESA"], ["TRANSACTION INFORMATION"], ["RECEIPT NO", "PAYMENT DATE", "SETTLED AMOUNT"], ["ULV0SAMPLE", "2026-12-31 09:05:00", "1250.50"],
    ["TRANSACTION DETAIL"], ["/ SENDER NAME", PAYER], ["/ SENDER NUMBER", "251700000001"], ["/ RECEIVER NAME", SHOP], ["/ RECEIVER ACCOUNT NUMBER", "251700000002"],
    ["/ TRANSACTION ID", "ULV0SAMPLE"], ["/ TRANSACTION TYPE", "Pay Merchant"], ["/ PAYMENT METHOD", "M-PESA"], ["/ PAYMENT REASON", note],
    ["/ SERVICE FEE", "0.00 Birr"], ["/ TOTAL", "1,250.50 Birr"], ["SCAN TO VERIFY"],
  ]).toString("base64"),
});

const dashenRows = (note: string) => [
  ["Dashen Bank Super App Electronic Receipt"], ["Sender Name:", PAYER], ["Sender Account Number:", "2912******911"], ["Transaction Channel:", "Super App"], ["Narrative:", note],
  ["Receiver Name:", SHOP], ["Receiver Account Number:", "7938******171"], ["Transaction Reference:", "B22WDTI263650001"], ["Transaction Date:", "Dec 31, 2026, 09:05:33 am"],
  ["Transaction Amount", "ETB 1,250.50"], ["Service Charge", "ETB 1.00"], ["Total", "ETB 1,251.65"],
];

const awash = (note = "rent") => page("Transaction Successful", [
  ["Company Information", "Customer Information"], ["Company Name", ":", "Awash Bank Share company"], ["Customer Name", ":", PAYER], ["Account No", ":", "01425******7400/BANK"],
  ["Transaction/Payment Information"], ["Transaction Date", ": ", "2026-12-31 09:05:00"], ["Transaction Type", ": ", "Send To Bank"], ["Amount", ": ", "1,250.50 ETB"], ["Charge", ": ", "0.00 ETB"],
  ["Sender Account", ": ", "01425******7400/BANK"], ["Sender Name", ": ", PAYER], ["Receiver Account", ": ", "01425******9901"], ["Receiver Name", ": ", SHOP],
  ["Reason", ": ", note], ["Transaction ID", ": ", "261231090500001"],
]);

const zemen = (note = "rent", status = "Completed") => pdf([
  ["Zemen Bank"], ["Invoice No.: 1"], ["Date: 31-Dec-2026"], ["Payer name:", PAYER], ["Payer account no.:", "1****0001"], ["Recipient name:", SHOP], ["Recipient account no.:", "1****6171 CBE"],
  ["Reference No:", "108IBET263650001"], ["Transaction status:", status], ["Settled Amount", "ETB 1,250.50"], ["Service Charge", "ETB 1.00"], ["Total Amount Paid", "ETB 1,251.50"], ["Payment reason:", note],
]);

const cbebirr = (note = "rent", status = "Completed") => pdf([
  ["Commercial Bank of Ethiopia"], ["CBEBirr"], ["Customer Name:", PAYER], ["Transaction Information"],
  ["Debit Account", `0911004321 - ${PAYER}`], ["Credit Account", `0922006171 - ${SHOP}`], ["Receiver Name", `0922006171 - ${SHOP}`], ["Order ID", "DLV41AB2C90"],
  ["Transaction Status", status], ["Reference", `${note} :`], ["Transaction Details"], ["Receipt Number", "Transaction Date", "Amount"], ["DLV41AB2C90", "2026-12-31 09:05", "1250.50"],
  ["Paid amount", "1250.50"], ["Service Charge", "0.00"], ["Total Paid Amount", "1250.50"],
]);

const siinqee = (note = "rent") => page("C B", [
  ["Siinqee Bank S.C"], ["Transaction is successful!"], ["Customer Name: SOMEBODY ELSE Customer Phone: 0900000000"], ["Transaction Details"], ["Reference No", "SQB100a263650001"],
  ["Payer Account", "100*******001"], ["Payer Name", PAYER], ["Transaction Date", "31/12/2026"], ["Currency", "ETB"], ["Transaction Description", note],
  ["Receiver Account", "100*******171"], ["Receiver Name", SHOP], ["Transferred Amount", "1,250.50 ETB"], ["Charge Amount", "-"], ["Total Amount", "1,250.50 ETB"], ["Amount in Words", "One Thousand"],
]);

const ebirr = (note = "rent", status = "Completed") => page("ebirr receipt", [
  ["Kaafii Micro Finance Institution S.C"], ["የክፍያ መረጃ/Transaction information"], ["", "DATE:", "2026-12-31 09:05:25 +0300 EAT"], ["", "RECEIPT NO:", "800000000001"], ["", "AMOUNT:", "ETB 1,250.50"],
  ["Sender Info"], ["የከፋይ ስም/Sender Name"], [PAYER], ["የከፍይ ኢ-ብር ቁጥር./Sender Ebirr no."], ["251911000001"], ["Receiver Info"], ["የተቀባይ ስም/Receiver name"], [SHOP],
  ["ተቀባይ ሞባይል.Receiver Account/Mobile"], ["251922000002"], ["የክፍያው ሁኔታ/transaction status"], [status], ["የክፍያ ዝርዝር/Transaction details"],
  ["የክፍያ ቁጥር/Receipt No.", "የክፍያ ቀን/Payment date", "የተከፈለው መጠን/Settled Amount"], ["800000000001", "2026-12-31 09:05:25 +0300 EAT", "1250.50"],
  ["ጠቅላላ የተክፈለ/Total Amount Paid", "ETB 1251"], ["የክፍያ ምክንያት/Payment Reason", note], ["የክፍያ መንገድ/Payment channel", "Mobile App"],
]);

const abay = (note = "rent") => page("Abay Bank Info", [
  ["Abay Bank S.C"], ["Transaction Details"], ["Payer Name", PAYER], ["Payer Account", "10***********123"], ["Receiver Name", SHOP], ["Receiver Account", "20***********171"],
  ["Type", "Mobile Banking Account Transfer"], ["Reference No", "000FTRM263650001"], ["Date", "31/12/2026"], ["Remark", note], ["Amount", "ETB 1,250.50"], ["Service fee", "ETB 2"],
]);

const hijra = (bank: string, more: string[][], account: string, date: string) => (note = "rent") => pdf([
  [bank], ["Transaction Receipt"], ["Company Information"], ["Country:", "Ethiopia"], ["Payment Details"], ["Sender Account:", "*****12345"], ["Sender Name:", PAYER],
  ["Receiver Account:", account], ["Receiver Name:", SHOP], ["Amount:", "1250.5"], ...more, ["Remark:", note], ["Date:", date], ["serviceCharge:", "2.0"], ["serviceType:", "Transfer"],
]);

export const amharaRecord = {
  amount: "1250.50", currencyId: "ETB", dateTime: "2612310905", bookingDate: "20261231", transactionReference: "FT26365ABCDE", status: "MAT", debitorName: PAYER, debitAccount: "1000000000001",
  creditorName: "A2A Transfer - ETH Outgoing", creditAccountId: "ETB0000000000001", receiverName: SHOP, reveiverAccount: "1000000006171", totalAmount: "ETB1286.00",
};
export const zamzamRecord = {
  id: 12345678, name: PAYER, acc_NUM: "0012345670101", reference: "000MADE00000001", amount: "1,250.50", currency: "ETB", dt: "2026-12-31 00:00:00", drcr: "D", other_NAME: SHOP,
};
export const wegagenRecord = {
  trnRefNo: "000MADE263650001", txnAmount: 1250.5, currency: "ETB", trnDt: "2026-12-30T21:00:00.000Z", drCr: "D", sender_name: PAYER, sender_account: "1000000000001",
  receiver_name: SHOP, receiver_account: "1000000006171", charge: "15.00",
};

const BUNNA = "bWFkZSB1cCD7/74gZm9yIHRoZSB0ZXN0cywgMjAyNiA/Pz4=";

export const samples: Sample[] = [
  {
    bank: "cbe", receipt: "https://mbreciept.cbe.com.et/fHCxMadeUp000001", url: "https://mbreciept.cbe.com.et/api/receipt/fHCxMadeUp000001", reference: "FT26365ABCDE", toAccount: "1****6171", shop: "1000000006171",
    answer: (note = "rent", status = "COMPLETED") => json({ payment: { referenceNo: "FT26365ABCDE", payer: PAYER, payerAccount: "1****4321", receiver: SHOP, receiverAccount: "1****6171", amount: "1,250.50 ETB", dateTime: "Dec 31, 2026, 9:05 AM", status, thirdPartyStatus: null, reason: note } }),
  },
  { bank: "cbe", receipt: "FT26365ABCDE", account: "1000000006171", url: "https://apps.cbe.com.et:100/?id=FT26365ABCDE00006171", reference: "FT26365ABCDE", toAccount: "1****6171", shop: "1000000006171", answer: cbePdf },
  { bank: "telebirr", receipt: "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE", url: "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE", reference: "DLV0SAMPLE", toAccount: "2519****0002", shop: "0911000002", answer: telebirr(["የገንዘብ ተቀባይ ስም/Credited Party name", SHOP], ["የገንዘብ ተቀባይ ቁጥር/Credited party account no", "2519****0002"]) },
  {
    bank: "telebirr", receipt: "DLV0SAMPLE", url: "https://transactioninfo.ethiotelecom.et/receipt/DLV0SAMPLE", reference: "DLV0SAMPLE", toAccount: "1000000006171", shop: "1000000006171",
    answer: telebirr(["የገንዘብ ተቀባይ ስም/Credited Party name", "Commercial Bank of Ethiopia"], ["የባንክ አካውንት ቁጥር/Bank account number", `1000000006171 ${SHOP}`]),
  },
  {
    bank: "boa", receipt: "https://cs.bankofabyssinia.com/slip/?trx=FT26365ABCDE12302", url: "https://cs.bankofabyssinia.com/api/onlineSlip/getDetails/?id=FT26365ABCDE12302", reference: "FT26365ABCDE", toAccount: "1***12302", shop: "100012302",
    answer: (note = "rent") => json({ header: { status: "success" }, body: [{ "Transaction Reference": "FT26365ABCDE", "Transaction Date": "31/12/26 09:05", "Transferred Amount": "1,250.50", currency: "ETB", "Receiver's Name": SHOP, "Receiver's Account": "1******02", "Source Account Name": PAYER, "Source Account": "1******45", "Total Amount including VAT": "1,260.00", Narrative: note }] }),
  },
  { bank: "mpesa", receipt: "ULV0SAMPLE", url: "https://m-pesabusiness.safaricom.et/api/receipt/getReceipt?trxNo=ULV0SAMPLE", reference: "ULV0SAMPLE", toAccount: "251700000002", shop: "251700000002", answer: mpesa },
  { bank: "dashen", receipt: "B22WDTI263650001", url: "https://receipts.dashenbanksc.com/receipt/B22WDTI263650001", reference: "B22WDTI263650001", toAccount: "7938******171", shop: "7938000000171", answer: (note = "rent") => page("Receipt", dashenRows(note)) },
  { bank: "dashen", receipt: "https://receipt.dashensuperapp.com/receipt/B22WDTI263650001", url: "https://receipts.dashenbanksc.com/receipt/B22WDTI263650001", reference: "B22WDTI263650001", toAccount: "7938******171", shop: "7938000000171", answer: (note = "rent") => pdf(dashenRows(note)) },
  { bank: "awash", receipt: "https://awashpay.awashbank.com:8225/-2NME04QX71-5B0000", url: "https://awashpay.awashbank.com:8225/-2NME04QX71-5B0000", toAccount: "01425******9901", shop: "014250000009901", answer: awash },
  { bank: "zemen", receipt: "https://share.zemenbank.com/ft/12345678108IBET263650001", url: "https://share.zemenbank.com/ft/12345678108IBET263650001/pdf", reference: "108IBET263650001", toAccount: "1****6171", shop: "1000000006171", answer: zemen },
  { bank: "cbebirr", receipt: "DLV41AB2C90", phone: "0911 00 43 21", url: "https://cbepay2.cbe.com.et/aureceipt?TID=DLV41AB2C90&PH=251911004321", reference: "DLV41AB2C90", toAccount: "0922006171", shop: "251922006171", answer: cbebirr },
  { bank: "siinqee", receipt: "https://receipts.siinqeebank.com:871/generate/SQB100a263650001", url: "https://receipts.siinqeebank.com:871/generate/SQB100a263650001", reference: "SQB100a263650001", toAccount: "100*******171", shop: "1000000000171", answer: siinqee },
  { bank: "ebirr", receipt: "https://receipt.ebirr.com/nib/made0up1", url: "https://receipt.ebirr.com/nib/made0up1", toAccount: "251922000002", shop: "0922000002", answer: ebirr },
  { bank: "kaafi", receipt: "https://receipt.ebirr.com/kaafimf/MadeUp_Receipt-0000001", url: "https://receipt.ebirr.com/kaafimf/MadeUp_Receipt-0000001", toAccount: "251922000002", shop: "0922000002", answer: ebirr },
  { bank: "wegagen", receipt: "https://transinfo.wegagenbanksc.com.et:8183/?id=000MADE26365000100000001", url: "https://transinfo.wegagenbanksc.com.et:8011/sms_wega/txn/000MADE26365000100000001", reference: "000MADE263650001", toAccount: "1********6171", shop: "1000000006171", answer: () => json(wegagenRecord) },
  { bank: "abay", receipt: "https://abaymobile.com.et/info/000FTRM26365000100000000123", url: "https://abaymobile.com.et/info/000FTRM26365000100000000123", reference: "000FTRM263650001", toAccount: "20***********171", shop: "2000000000000171", answer: abay },
  { bank: "amhara", receipt: "https://receipt.amharabank.com.et/?trx=FT26365ABCDE", url: "https://transaction.amharabank.com.et/FT26365ABCDE", reference: "FT26365ABCDE", toAccount: "1********6171", shop: "1000000006171", answer: () => json({ status: true, data: amharaRecord }) },
  {
    bank: "bunna", receipt: "https://online.bunnabanksc.com/receipt/#/bWFkZSB1cCD7/74gZm9yIHRoZSB0ZXN0cywgMjAyNiA/Pz4%3D", url: `https://online.bunnabanksc.com/st_backend/api/v1/advice?data=${encodeURIComponent(BUNNA)}`, toAccount: "9000*****0002", shop: "9000000000002",
    answer: () => json({ status: "SUCCESS", receipt: { drAccountName: PAYER, drAccount: "1000*****0001", crAccountName: SHOP, crAccount: "9000*****0002", currency: "ETB", tranId: "BN26365001", tranDate: "2026-12-31 00:00:00", amount: 1250.5, totalAmount: 0 } }),
  },
  { bank: "zamzam", receipt: "https://receipt.zamzambank.com.et/receipt/12345678", url: "https://receipt-backend.zamzambank.com.et/api/v1/invoice/12345678", shop: "0098765430202", answer: () => json(zamzamRecord) },
  { bank: "hijra", receipt: "https://receipt.hijradigital.com/pdf?refNo=1234567", url: "https://receipt.hijradigital.com/pdf?refNo=1234567", toAccount: "*****67890", shop: "1000067890", answer: hijra("Hijra Bank", [], "*****67890", "2026-12-31") },
  { bank: "rammis", receipt: "https://invoice.rammisbank.et/pdf?refNo=123456", url: "https://invoice.rammisbank.et/pdf?refNo=123456", reference: "000123456", toAccount: "2000000005678", shop: "2000000005678", answer: hijra("Rammis Bank", [["TNX-REF:", "000123456"]], "2000000005678", "2026-12-31 09:05:30 AM") },
];

/** Those whose receipt repeats what the payer typed. */
export const withNote = samples.filter(({ bank }) => !["wegagen", "amhara", "bunna", "zamzam"].includes(bank));
