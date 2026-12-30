/** Central allowlist of hosts chek's server may contact for receipts. */
import { getAllBanks } from "../banks";
import { supportedFormats, templateHost } from "../formats";

/**
 * Built from the manifest: every bank's top-level `endpoint` plus the `endpoint` of every supported
 * format (current and legacy), so an older receipt still verifies after a bank switches hosts.
 */
let cached: Set<string> | null = null;

export function allowedHosts(): Set<string> {
  if (cached) return cached;
  const hosts = new Set<string>();
  for (const bank of getAllBanks()) {
    const top = templateHost(bank.endpoint);
    if (top) hosts.add(top);
    for (const f of supportedFormats(bank)) {
      const h = templateHost(f.endpoint);
      if (h) hosts.add(h);
    }
  }
  cached = hosts;
  return hosts;
}

export class HostNotAllowedError extends Error {
  constructor() {
    super("Refusing to contact a host that is not a known bank receipt endpoint.");
    this.name = "HostNotAllowedError";
  }
}

/** True only for an https URL, without credentials, on an allowlisted host. */
export function isAllowedUrl(input: string): boolean {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  return allowedHosts().has(url.host.toLowerCase());
}

export function assertAllowedUrl(input: string): void {
  if (!isAllowedUrl(input)) throw new HostNotAllowedError();
}
