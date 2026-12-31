export interface Party {
  name?: string;
  account?: string;
}

export interface Fields {
  reference?: string;
  amount?: number;
  currency?: string;
  date?: string;
  status?: string;
  from: Party;
  to: Party;
  /** What the payer wrote. It can say anything, so nothing is decided by it. */
  note?: string;
  /** This is the receiver's copy. The payer has another receipt of the same payment. */
  incoming?: true;
}

export interface Receipt extends Fields {
  verified: true;
  bank: string;
  bankName: string;
  bankPage: string;
  /** Few real receipts of this bank have been read so far. */
  beta?: true;
}

/** Every reason for a no, with its HTTP status. */
export const CODES = {
  input: 400,
  denied: 401,
  unknownBank: 404,
  notFound: 422,
  notPaid: 422,
  mismatch: 422,
  wrongLink: 422,
  unreadable: 422,
  unconfirmed: 422,
  tooMany: 429,
  internal: 500,
  unreachable: 502,
  busy: 503,
} as const;
export type Code = keyof typeof CODES;

export interface Refusal {
  verified: false;
  paid: false;
  code: Code;
  /** A sentence to show to a person. */
  error: string;
  field?: "receipt" | "bank" | "account" | "phone" | "order";
  choices?: string[];
  bank?: string;
  bankName?: string;
  bankPage?: string;
  /** Seconds until it is worth asking again. */
  wait?: number;
}

export type Answer = Receipt | Refusal;

export const refuse = (code: Code, error: string, more: Partial<Refusal> = {}): Refusal => ({ verified: false, paid: false, code, error, ...more });
