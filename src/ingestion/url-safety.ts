import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { IngestionError } from "./errors";

const MAX_URL_LENGTH = 2_048;

export type ResolvedAddress = {
  address: string;
  family: 4 | 6;
};

export type ResolvedTarget = ResolvedAddress & {
  url: URL;
};

export type LookupHost = (hostname: string) => Promise<readonly ResolvedAddress[]>;

const lookupHost: LookupHost = async (hostname) => {
  const results = await dnsLookup(hostname, { all: true, verbatim: true });
  return results.map((result) => ({
    address: result.address,
    family: result.family as 4 | 6,
  }));
};

function isPublicIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }

  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function expandIpv6(address: string): number[] | null {
  if (address.includes(".") || address.includes("%")) return null;
  const halves = address.toLowerCase().split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;

  const values = [
    ...left,
    ...Array.from({ length: missing }, () => "0"),
    ...right,
  ].map((part) => (/^[0-9a-f]{1,4}$/.test(part) ? Number.parseInt(part, 16) : -1));

  return values.length === 8 && values.every((value) => value >= 0) ? values : null;
}

function isPublicIpv6(address: string): boolean {
  const parts = expandIpv6(address);
  if (!parts) return false;

  const [first, second] = parts;
  // Public recipe hosts should resolve to global unicast space. Rejecting
  // transition and documentation ranges is intentionally conservative.
  if (first < 0x2000 || first > 0x3fff) return false;
  if (first === 0x2001 && second === 0x0000) return false; // Teredo
  if (first === 0x2001 && second >= 0x0010 && second <= 0x002f) return false;
  if (first === 0x2001 && second === 0x0db8) return false; // Documentation
  if (first === 0x2002) return false; // 6to4 transition addresses
  if (first === 0x3fff && second <= 0x0fff) return false; // Documentation
  return true;
}

export function isPublicIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPublicIpv4(address);
  if (family === 6) return isPublicIpv6(address);
  return false;
}

function normalizeHostname(url: URL): string {
  const withoutBrackets = url.hostname.replace(/^\[|\]$/g, "");
  return withoutBrackets.replace(/\.$/, "").toLowerCase();
}

function validateUrlShape(rawUrl: string): URL {
  if (!rawUrl || rawUrl.length > MAX_URL_LENGTH) {
    throw new IngestionError("INVALID_REQUEST");
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new IngestionError("INVALID_REQUEST");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new IngestionError("UNSAFE_URL");
  }
  if (url.username || url.password) throw new IngestionError("UNSAFE_URL");

  const expectedPort = url.protocol === "https:" ? "443" : "80";
  if (url.port && url.port !== expectedPort) throw new IngestionError("UNSAFE_URL");

  const hostname = normalizeHostname(url);
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw new IngestionError("UNSAFE_URL");
  }

  if (!isIP(hostname)) url.hostname = hostname;
  return url;
}

export async function resolvePublicUrl(
  rawUrl: string,
  lookup: LookupHost = lookupHost,
): Promise<ResolvedTarget> {
  const url = validateUrlShape(rawUrl);
  const hostname = normalizeHostname(url);
  const literalFamily = isIP(hostname);

  let addresses: readonly ResolvedAddress[];
  try {
    addresses = literalFamily
      ? [{ address: hostname, family: literalFamily as 4 | 6 }]
      : await lookup(hostname);
  } catch (error) {
    if (error instanceof IngestionError) throw error;
    throw new IngestionError("FETCH_FAILED", { cause: error });
  }

  if (
    addresses.length === 0 ||
    addresses.some(
      ({ address, family }) => isIP(address) !== family || !isPublicIp(address),
    )
  ) {
    throw new IngestionError("UNSAFE_URL");
  }

  return { url, ...addresses[0] };
}

