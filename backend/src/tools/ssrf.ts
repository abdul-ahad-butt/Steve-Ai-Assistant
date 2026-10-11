/**
 * SSRF (Server-Side Request Forgery) Protection Module
 * Validates URLs against private IP ranges, cloud metadata endpoints, loopback, and unsafe schemes.
 */

export class SSRFError extends Error {
  constructor(message: string) {
    super(`SSRF Protection: ${message}`);
    this.name = "SSRFError";
  }
}

/**
 * Parses IPv4 into 32-bit unsigned integer
 */
function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (let i = 0; i < 4; i++) {
    const part = parseInt(parts[i], 10);
    if (isNaN(part) || part < 0 || part > 255 || parts[i] !== String(part)) {
      return null;
    }
    num = (num << 8) | part;
  }
  return num >>> 0;
}

/**
 * Checks if 32-bit integer IPv4 falls in CIDR range
 */
function ipInCidr(ipInt: number, baseIpStr: string, maskBits: number): boolean {
  const baseInt = ipv4ToInt(baseIpStr);
  if (baseInt === null) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

const BLOCKED_IPV4_CIDRS: Array<[string, number, string]> = [
  ["0.0.0.0", 8, "Current network"],
  ["10.0.0.0", 8, "Private RFC 1918"],
  ["100.64.0.0", 10, "Shared Address Space"],
  ["127.0.0.0", 8, "Loopback"],
  ["169.254.0.0", 16, "Link-Local / Cloud Metadata (169.254.169.254)"],
  ["172.16.0.0", 12, "Private RFC 1918"],
  ["192.0.0.0", 24, "IETF Protocol Assignments"],
  ["192.0.2.0", 24, "TEST-NET-1"],
  ["192.168.0.0", 16, "Private RFC 1918"],
  ["198.18.0.0", 15, "Benchmarking"],
  ["198.51.100.0", 24, "TEST-NET-2"],
  ["203.0.113.0", 24, "TEST-NET-3"],
  ["224.0.0.0", 4, "Multicast"],
  ["240.0.0.0", 4, "Reserved / Future"],
  ["255.255.255.255", 32, "Broadcast"],
];

const BLOCKED_HOSTNAMES = [
  "localhost",
  "metadata.google.internal",
  "metadata",
  "instance-data",
  "local",
  "internal",
  "lan",
  "router",
  "gateway",
];

export function validateSafeUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SSRFError("Malformed or unparseable URL.");
  }

  // 1. Strict Protocol check
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") {
    throw new SSRFError(`Forbidden protocol '${parsed.protocol}'. Only 'http:' and 'https:' are permitted.`);
  }

  // 2. Reject credentials in URL
  if (parsed.username || parsed.password) {
    throw new SSRFError("Embedded credentials in URL are prohibited.");
  }

  // 3. Extract and check hostname
  const hostname = parsed.hostname.toLowerCase().trim();
  if (!hostname) {
    throw new SSRFError("Missing hostname.");
  }

  // Direct hostname blocklist
  if (BLOCKED_HOSTNAMES.includes(hostname)) {
    throw new SSRFError(`Access to internal host '${hostname}' is prohibited.`);
  }

  // Domain suffix blocklist (.localhost, .local, .internal, etc.)
  if (
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".lan")
  ) {
    throw new SSRFError(`Access to internal domain suffix is prohibited.`);
  }

  // 4. IPv4 Address validation
  const ipInt = ipv4ToInt(hostname);
  if (ipInt !== null) {
    for (const [baseIp, maskBits, desc] of BLOCKED_IPV4_CIDRS) {
      if (ipInCidr(ipInt, baseIp, maskBits)) {
        throw new SSRFError(`Blocked private / restricted IP range: ${hostname} (${desc}).`);
      }
    }
  }

  // 5. IPv6 Address validation
  if (hostname.startsWith("[") || hostname.includes(":")) {
    const rawV6 = hostname.replace(/^\[|\]$/g, "");
    if (
      rawV6 === "::1" ||
      rawV6 === "::" ||
      rawV6.startsWith("fe80:") || // Link-local
      rawV6.startsWith("fc00:") || // Unique local
      rawV6.startsWith("fd00:") || // Unique local
      rawV6.toLowerCase().includes("::ffff:127.") // IPv4-mapped loopback
    ) {
      throw new SSRFError(`Blocked private IPv6 address '${hostname}'.`);
    }
  }

  return parsed;
}
