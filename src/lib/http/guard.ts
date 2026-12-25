import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { env } from "@/env";

export type ForwardUrlErrorCode = "invalid_url" | "blocked_url";

export class ForwardUrlError extends Error {
  readonly code: ForwardUrlErrorCode;

  constructor(code: ForwardUrlErrorCode, message: string) {
    super(message);
    this.name = "ForwardUrlError";
    this.code = code;
  }
}

export interface DnsAnswer {
  address: string;
  family?: number;
}

export type LookupHost = (hostname: string) => Promise<readonly DnsAnswer[]>;

export interface GuardOptions {
  allowPrivateForward?: boolean;
  lookup?: LookupHost;
}

interface ParsedIp {
  version: 4 | 6;
  bytes: Uint8Array;
}

interface Ipv4Range {
  network: number;
  prefix: number;
}

interface Ipv6Range {
  network: Uint8Array;
  bits: number;
}

const defaultLookup: LookupHost = async (
  hostname: string,
): Promise<readonly DnsAnswer[]> =>
  lookup(hostname, { all: true, verbatim: true });

const parseIpv4 = (value: string): Uint8Array | null => {
  const parts = value.split(".");
  if (parts.length !== 4) {
    return null;
  }
  const bytes = new Uint8Array(4);
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (
      !part ||
      !/^\d{1,3}$/.test(part) ||
      (part.length > 1 && part.startsWith("0"))
    ) {
      return null;
    }
    const octet = Number(part);
    if (octet > 255) {
      return null;
    }
    bytes[index] = octet;
  }
  return bytes;
};

const parseIpv6Groups = (part: string): number[] | null => {
  if (part.length === 0) {
    return [];
  }
  const groups: number[] = [];
  for (const group of part.split(":")) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(group)) {
      return null;
    }
    groups.push(Number.parseInt(group, 16));
  }
  return groups;
};

const parseIpv6 = (rawValue: string): Uint8Array | null => {
  const zoneIndex = rawValue.indexOf("%");
  let value = zoneIndex >= 0 ? rawValue.slice(0, zoneIndex) : rawValue;
  if (!value.includes(":")) {
    return null;
  }

  if (value.includes(".")) {
    const lastColon = value.lastIndexOf(":");
    if (lastColon < 0) {
      return null;
    }
    const embedded = parseIpv4(value.slice(lastColon + 1));
    if (!embedded) {
      return null;
    }
    const high = ((embedded[0] ?? 0) << 8) | (embedded[1] ?? 0);
    const low = ((embedded[2] ?? 0) << 8) | (embedded[3] ?? 0);
    value = `${value.slice(0, lastColon + 1)}${high.toString(16)}:${low.toString(16)}`;
  }

  const halves = value.split("::");
  if (halves.length > 2) {
    return null;
  }

  let groups: number[];
  if (halves.length === 1) {
    const single = parseIpv6Groups(value);
    if (!single || single.length !== 8) {
      return null;
    }
    groups = single;
  } else {
    const left = parseIpv6Groups(halves[0] ?? "");
    const right = parseIpv6Groups(halves[1] ?? "");
    if (!left || !right) {
      return null;
    }
    const zeroCount = 8 - left.length - right.length;
    if (zeroCount < 1) {
      return null;
    }
    groups = [
      ...left,
      ...Array.from({ length: zeroCount }, (): number => 0),
      ...right,
    ];
  }

  const bytes = new Uint8Array(16);
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index] ?? 0;
    bytes[index * 2] = (group >> 8) & 0xff;
    bytes[index * 2 + 1] = group & 0xff;
  }
  return bytes;
};

const parseIpAddress = (rawAddress: string): ParsedIp | null => {
  let address = rawAddress.trim();
  if (address.startsWith("[") && address.endsWith("]")) {
    address = address.slice(1, -1);
  }
  const version = isIP(address);
  if (version === 4) {
    const bytes = parseIpv4(address);
    return bytes ? { version: 4, bytes } : null;
  }
  if (version === 6) {
    const bytes = parseIpv6(address);
    return bytes ? { version: 6, bytes } : null;
  }
  return null;
};

const ipv4Network = (
  first: number,
  second: number,
  third: number,
  fourth: number,
): number => ((first << 24) | (second << 16) | (third << 8) | fourth) >>> 0;

const IPV4_BLOCKED_RANGES: readonly Ipv4Range[] = [
  { network: ipv4Network(0, 0, 0, 0), prefix: 8 },
  { network: ipv4Network(10, 0, 0, 0), prefix: 8 },
  { network: ipv4Network(100, 64, 0, 0), prefix: 10 },
  { network: ipv4Network(127, 0, 0, 0), prefix: 8 },
  { network: ipv4Network(169, 254, 0, 0), prefix: 16 },
  { network: ipv4Network(172, 16, 0, 0), prefix: 12 },
  { network: ipv4Network(192, 0, 0, 0), prefix: 24 },
  { network: ipv4Network(192, 0, 2, 0), prefix: 24 },
  { network: ipv4Network(192, 88, 99, 0), prefix: 24 },
  { network: ipv4Network(192, 168, 0, 0), prefix: 16 },
  { network: ipv4Network(198, 18, 0, 0), prefix: 15 },
  { network: ipv4Network(198, 51, 100, 0), prefix: 24 },
  { network: ipv4Network(203, 0, 113, 0), prefix: 24 },
  { network: ipv4Network(224, 0, 0, 0), prefix: 4 },
  { network: ipv4Network(240, 0, 0, 0), prefix: 4 },
];

const ipv6Range = (address: string, bits: number): Ipv6Range => {
  const network = parseIpv6(address);
  if (!network) {
    throw new Error(`Invalid IPv6 guard range: ${address}`);
  }
  return { network, bits };
};

const IPV6_BLOCKED_RANGES: readonly Ipv6Range[] = [
  ipv6Range("::", 96),
  ipv6Range("::1", 128),
  ipv6Range("::ffff:0:0", 96),
  ipv6Range("64:ff9b::", 96),
  ipv6Range("100::", 64),
  ipv6Range("2001::", 32),
  ipv6Range("2001:db8::", 32),
  ipv6Range("2002::", 16),
  ipv6Range("fc00::", 7),
  ipv6Range("fe80::", 10),
  ipv6Range("fec0::", 10),
  ipv6Range("ff00::", 8),
];

const isBlockedIpv4 = (bytes: Uint8Array): boolean => {
  const value =
    (((bytes[0] ?? 0) << 24) |
      ((bytes[1] ?? 0) << 16) |
      ((bytes[2] ?? 0) << 8) |
      (bytes[3] ?? 0)) >>>
    0;
  return IPV4_BLOCKED_RANGES.some((range: Ipv4Range): boolean => {
    const mask = (0xffffffff << (32 - range.prefix)) >>> 0;
    return (value & mask) >>> 0 === (range.network & mask) >>> 0;
  });
};

const matchesIpv6Prefix = (bytes: Uint8Array, range: Ipv6Range): boolean => {
  const fullBytes = Math.floor(range.bits / 8);
  for (let index = 0; index < fullBytes; index += 1) {
    if (bytes[index] !== range.network[index]) {
      return false;
    }
  }
  const remainingBits = range.bits % 8;
  if (remainingBits > 0) {
    const mask = (0xff << (8 - remainingBits)) & 0xff;
    const byte = bytes[fullBytes] ?? 0;
    const networkByte = range.network[fullBytes] ?? 0;
    if ((byte & mask) !== (networkByte & mask)) {
      return false;
    }
  }
  return true;
};

const isBlockedIpv6 = (bytes: Uint8Array): boolean =>
  IPV6_BLOCKED_RANGES.some((range: Ipv6Range): boolean =>
    matchesIpv6Prefix(bytes, range),
  );

export const isBlockedIpAddress = (address: string): boolean => {
  const parsed = parseIpAddress(address);
  if (!parsed) {
    return true;
  }
  return parsed.version === 4
    ? isBlockedIpv4(parsed.bytes)
    : isBlockedIpv6(parsed.bytes);
};

export const assertSafeForwardUrl = async (
  rawUrl: string,
  options: GuardOptions = {},
): Promise<URL> => {
  const allowPrivateForward =
    options.allowPrivateForward ?? env.ALLOW_PRIVATE_FORWARD;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ForwardUrlError("invalid_url", "Forward URL is not valid");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ForwardUrlError(
      "invalid_url",
      "Forward URL must use http or https",
    );
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new ForwardUrlError(
      "invalid_url",
      "Forward URL must not include credentials",
    );
  }
  if (parsed.hostname.length === 0 || parsed.hostname.includes("%")) {
    throw new ForwardUrlError("invalid_url", "Forward URL host is invalid");
  }

  if (allowPrivateForward) {
    return parsed;
  }

  const host =
    parsed.hostname.startsWith("[") && parsed.hostname.endsWith("]")
      ? parsed.hostname.slice(1, -1)
      : parsed.hostname;

  if (isIP(host) !== 0) {
    if (isBlockedIpAddress(host)) {
      throw new ForwardUrlError(
        "blocked_url",
        "Forward URL points to a blocked address",
      );
    }
    return parsed;
  }

  const resolver = options.lookup ?? defaultLookup;
  let addresses: readonly DnsAnswer[];
  try {
    addresses = await resolver(host);
  } catch {
    throw new ForwardUrlError(
      "invalid_url",
      "Forward URL host could not be resolved",
    );
  }
  if (addresses.length === 0) {
    throw new ForwardUrlError(
      "invalid_url",
      "Forward URL host returned no addresses",
    );
  }
  for (const answer of addresses) {
    if (isBlockedIpAddress(answer.address)) {
      throw new ForwardUrlError(
        "blocked_url",
        "Forward URL resolves to a blocked address",
      );
    }
  }
  return parsed;
};
