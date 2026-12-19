#!/usr/bin/env node
// Refreshes data/cloud-provider-ranges.json from the address lists the big cloud and
// CDN providers publish about their own networks.
//
//   npm run update:cloud-ranges   download, merge, and save the ranges
//   npm run check:cloud-ranges    fail if a feed no longer parses, or the saved copy is old
//
// redOps uses this only to WARN ("this host is on AWS, are you sure it is yours?").
// It never blocks a scan, and nothing is downloaded while scanning. These lists change
// every few days (unlike IANA's), so the saved copy is merged into larger blocks to keep
// it small, and the weekly check looks at its age instead of demanding an exact match.
//
// Not covered: Azure. Microsoft's list moves to a new address every week and its download
// page refuses scripts; the official route needs an Azure login.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const OUTPUT = fileURLToPath(new URL("../data/cloud-provider-ranges.json", import.meta.url));
const MAX_AGE_DAYS = 45;
const BLOCK = /^[0-9a-fA-F:.]+\/\d{1,3}$/;

const json = (text) => JSON.parse(text);
const lines = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));

// Each provider says how to read its own feed. `min` guards against a feed that comes
// back nearly empty (an error page, a format change): that must stop the refresh.
export const PROVIDERS = [
  {
    id: "aws", name: "Amazon Web Services", kind: "cloud", min: 1000,
    urls: ["https://ip-ranges.amazonaws.com/ip-ranges.json"],
    parse: ([text]) => {
      const feed = json(text);
      return [...feed.prefixes.map((p) => p.ip_prefix), ...feed.ipv6_prefixes.map((p) => p.ipv6_prefix)];
    },
  },
  {
    id: "gcp", name: "Google Cloud", kind: "cloud", min: 200,
    urls: ["https://www.gstatic.com/ipranges/cloud.json"],
    parse: ([text]) => json(text).prefixes.map((p) => p.ipv4Prefix ?? p.ipv6Prefix),
  },
  {
    id: "oracle", name: "Oracle Cloud", kind: "cloud", min: 100,
    urls: ["https://docs.oracle.com/iaas/tools/public_ip_ranges.json"],
    parse: ([text]) => json(text).regions.flatMap((region) => region.cidrs.map((c) => c.cidr)),
  },
  {
    // DigitalOcean publishes its ranges as a geolocation feed (RFC 8805): "prefix,country,...".
    id: "digitalocean", name: "DigitalOcean", kind: "cloud", min: 200,
    urls: ["https://digitalocean.com/geo/google.csv"],
    parse: ([text]) => lines(text).map((line) => line.split(",")[0].trim()),
  },
  {
    id: "cloudflare", name: "Cloudflare", kind: "cdn", min: 10,
    urls: ["https://www.cloudflare.com/ips-v4", "https://www.cloudflare.com/ips-v6"],
    parse: (texts) => texts.flatMap(lines),
  },
  {
    id: "fastly", name: "Fastly", kind: "cdn", min: 10,
    urls: ["https://api.fastly.com/public-ip-list"],
    parse: ([text]) => {
      const feed = json(text);
      return [...feed.addresses, ...feed.ipv6_addresses];
    },
  },
];

// ---------- address blocks, as numbers ----------

/** "10.0.0.0/8" -> { v6: false, base: BigInt, len: 8 }. Anything odd is an error. */
export function parseBlock(text) {
  if (!BLOCK.test(text)) throw new Error(`"${text}" is not an address block`);
  const [address, lengthText] = text.split("/");
  const len = Number(lengthText);
  let v6 = false, base;
  if (address.includes(":")) {
    v6 = true;
    base = parseV6(address);
  } else {
    const parts = address.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      throw new Error(`"${text}" is not a valid IPv4 block`);
    }
    base = parts.reduce((total, n) => (total << 8n) | BigInt(n), 0n);
  }
  const width = v6 ? 128 : 32;
  if (len > width) throw new Error(`"${text}" has a length longer than the address`);
  const hostBits = BigInt(width - len);
  if ((base & ((1n << hostBits) - 1n)) !== 0n) throw new Error(`"${text}" has bits set past its length`);
  return { v6, base, len };
}

function parseV6(address) {
  const [head, tail] = address.split("::");
  if (address.split("::").length > 2) throw new Error(`"${address}" is not a valid IPv6 address`);
  const groups = (part) => (part ? part.split(":") : []);
  const first = groups(head), last = tail === undefined ? [] : groups(tail);
  const missing = 8 - first.length - last.length;
  if ((tail === undefined && missing !== 0) || missing < 0) throw new Error(`"${address}" is not a valid IPv6 address`);
  const all = [...first, ...Array(tail === undefined ? 0 : missing).fill("0"), ...last];
  return all.reduce((total, group) => {
    if (!/^[0-9a-fA-F]{1,4}$/.test(group)) throw new Error(`"${address}" is not a valid IPv6 address`);
    return (total << 16n) | BigInt(`0x${group}`);
  }, 0n);
}

function formatBlock({ v6, base, len }) {
  if (!v6) {
    const octets = [24n, 16n, 8n, 0n].map((shift) => Number((base >> shift) & 255n));
    return `${octets.join(".")}/${len}`;
  }
  const groups = Array.from({ length: 8 }, (_, i) => Number((base >> BigInt((7 - i) * 16)) & 0xffffn).toString(16));
  // Compress the longest run of zero groups to "::" (the usual way to write it).
  let best = { start: -1, length: 0 };
  for (let i = 0; i < 8; ) {
    if (groups[i] !== "0") { i++; continue; }
    let j = i;
    while (j < 8 && groups[j] === "0") j++;
    if (j - i > best.length) best = { start: i, length: j - i };
    i = j;
  }
  const text = best.length >= 2
    ? `${groups.slice(0, best.start).join(":")}::${groups.slice(best.start + best.length).join(":")}`
    : groups.join(":");
  return `${text}/${len}`;
}

/** Drops blocks inside other blocks, and joins neighbours into one bigger block. */
export function aggregate(texts) {
  const blocks = texts.map(parseBlock);
  const result = [];
  for (const v6 of [false, true]) {
    const width = v6 ? 128n : 32n;
    const family = blocks.filter((block) => block.v6 === v6)
      .sort((a, b) => (a.base < b.base ? -1 : a.base > b.base ? 1 : a.len - b.len));
    const out = [];
    for (const block of family) {
      const last = out.at(-1);
      if (last && block.base < last.base + (1n << (width - BigInt(last.len)))) continue; // already covered
      out.push(block);
      // Two equal-size neighbours that form one aligned bigger block become that block.
      while (out.length >= 2) {
        const [a, b] = [out.at(-2), out.at(-1)];
        const size = 1n << (width - BigInt(a.len));
        const joinable = a.len === b.len && a.len > 0 && b.base === a.base + size
          && (a.base & ((size << 1n) - 1n)) === 0n;
        if (!joinable) break;
        out.splice(-2, 2, { v6, base: a.base, len: a.len - 1 });
      }
    }
    result.push(...out);
  }
  return result.map(formatBlock);
}

// A feed that suddenly lists a private or loopback network would make redOps warn about
// the user's own machines. That means the feed is wrong, so refuse it.
const NEVER_PUBLIC = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "fc00::/7", "::1/128"];
export function assertPublic(texts, provider) {
  const never = NEVER_PUBLIC.map(parseBlock);
  for (const text of texts) {
    const block = parseBlock(text);
    const width = block.v6 ? 128n : 32n;
    for (const bad of never.filter((candidate) => candidate.v6 === block.v6)) {
      const badEnd = bad.base + (1n << (width - BigInt(bad.len)));
      const blockEnd = block.base + (1n << (width - BigInt(block.len)));
      if (block.base < badEnd && bad.base < blockEnd) {
        throw new Error(`${provider} lists ${text}, which overlaps a private or special network. Refusing it.`);
      }
    }
    // A huge block would make most of the internet "cloud". No real feed does this.
    if (block.len < (block.v6 ? 16 : 8)) throw new Error(`${provider} lists an implausibly large block, ${text}.`);
  }
}

/** One provider's raw feed texts -> its merged, checked list of blocks. */
export function rangesFor(provider, texts) {
  let listed;
  try {
    listed = provider.parse(texts);
  } catch (error) {
    throw new Error(`${provider.name}: the feed has a different shape than expected (${error.message}). Update this script.`);
  }
  if (!Array.isArray(listed) || listed.length < provider.min) {
    throw new Error(`${provider.name}: only ${listed?.length ?? 0} ranges (expected at least ${provider.min}). Refusing to save.`);
  }
  assertPublic(listed, provider.name);
  return aggregate(listed);
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  return { url, text: bytes.toString("utf8"), sha256: createHash("sha256").update(bytes).digest("hex") };
}

async function fetchAll() {
  return Promise.all(PROVIDERS.map(async (provider) => {
    const downloads = await Promise.all(provider.urls.map(download));
    return {
      id: provider.id, name: provider.name, kind: provider.kind,
      sources: downloads.map(({ url, sha256 }) => ({ url, sha256 })),
      ranges: rangesFor(provider, downloads.map((d) => d.text)),
    };
  }));
}

const daysSince = (date) => Math.floor((Date.now() - Date.parse(date)) / 86_400_000);

async function main() {
  const check = process.argv.includes("--check");
  const providers = await fetchAll();
  let current = null;
  try { current = JSON.parse(await readFile(OUTPUT, "utf8")); } catch { /* first run */ }

  if (check) {
    // The feeds parsed (above). Now: is the saved copy fresh enough to trust?
    if (!current) throw new Error("There is no saved copy. Run: npm run update:cloud-ranges");
    const age = daysSince(current.retrievedOn);
    if (!(age <= MAX_AGE_DAYS)) {
      throw new Error(`The saved cloud ranges are ${age} days old (limit ${MAX_AGE_DAYS}). Run: npm run update:cloud-ranges`);
    }
    console.log(`All ${providers.length} feeds still parse. Saved copy is ${age} day(s) old (limit ${MAX_AGE_DAYS}).`);
    return;
  }

  // A provider's list shrinking by half is far more likely a broken feed than a real change.
  for (const provider of providers) {
    const before = current?.providers?.find((p) => p.id === provider.id)?.ranges.length;
    if (before && provider.ranges.length < before / 2 && !process.argv.includes("--accept-shrink")) {
      throw new Error(`${provider.name} shrank from ${before} to ${provider.ranges.length} blocks. Check the feed, or pass --accept-shrink.`);
    }
  }
  const same = current && JSON.stringify(current.providers) === JSON.stringify(providers);
  if (same) {
    console.log("Already up to date.");
    return;
  }
  const file = {
    note: "Generated by scripts/update-cloud-ranges.mjs from each provider's published address list. Do not edit by hand. Used only to warn, never to block.",
    retrievedOn: new Date().toISOString().slice(0, 10),
    providers,
  };
  await writeFile(OUTPUT, JSON.stringify(file, null, 1) + "\n");
  const total = providers.reduce((sum, p) => sum + p.ranges.length, 0);
  console.log(`Saved ${total} merged blocks for ${providers.length} providers. ` +
    providers.map((p) => `${p.name}: ${p.ranges.length}`).join(", "));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exit(1); });
}
