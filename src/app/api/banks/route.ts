import { banks } from "@/check/banks";

export const dynamic = "force-static";

export const GET = () =>
  Response.json(
    banks.map(({ id, name, short, beta = false, ethiopiaOnly = false, lacks = [], example }) => ({ id, name, short, beta, ethiopiaOnly, lacks, example })),
  );
