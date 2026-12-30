import { banks } from "@/chek/banks";

export const dynamic = "force-static";

export const GET = () =>
  Response.json(
    banks.map((b) => ({ id: b.id, name: b.name, shortName: b.shortName, type: b.type, beta: !!b.beta, onlyFromEthiopia: !!b.geoBlocked, example: b.referenceExample })),
  );
