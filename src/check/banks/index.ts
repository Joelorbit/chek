import type { Bank } from "./bank";
import { abay } from "./abay";
import { amhara } from "./amhara";
import { awash } from "./awash";
import { boa } from "./boa";
import { bunna } from "./bunna";
import { cbe } from "./cbe";
import { cbebirr } from "./cbebirr";
import { dashen } from "./dashen";
import { ebirr, kaafi } from "./ebirr";
import { hijra, rammis } from "./hijra";
import { mpesa } from "./mpesa";
import { siinqee } from "./siinqee";
import { telebirr } from "./telebirr";
import { wegagen } from "./wegagen";
import { zamzam } from "./zamzam";
import { zemen } from "./zemen";

/** The most used first. A QR or link goes to the first bank that knows it. */
export const banks: Bank[] = [cbe, telebirr, boa, mpesa, dashen, awash, zemen, cbebirr, siinqee, ebirr, wegagen, kaafi, abay, amhara, bunna, zamzam, hijra, rammis];

export const getBank = (id: string) => banks.find((bank) => bank.id === id.toLowerCase());

export const guessBanks = (ref: string) => banks.filter((bank) => bank.guess?.test(ref));

/** The only hosts that are ever connected to. */
export const hosts = new Set(banks.flatMap((bank) => bank.sources.map((source) => source.host)));
