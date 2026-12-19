#!/usr/bin/env node
// Refreshes data/iana-special-purpose.json from the official IANA registries.
//
//   npm run update:special-addresses   download, and rewrite the file if IANA changed
//   npm run check:special-addresses    download, and fail if the file is out of date
//
// redOps never downloads anything while scanning. The registries are saved in the
// repository, so a safety check never depends on the network. This script is how the
// saved copy is kept faithful to IANA. After a refresh, run `cargo test`: it fails
// if IANA added a range that safety/special_addresses.rs has not yet decided about.
//
// It reads IANA's XML (the authoritative, structured form), not the flattened CSV:
// footnotes, RFC references and the registry's own "updated" date are real elements
// here, so nothing has to be picked out of text with patterns.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { SaxesParser } from "saxes";

const SOURCES = {
  v4: {
    title: "IPv4 Special-Purpose Address Space",
    url: "https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xml",
  },
  v6: {
    title: "IPv6 Special-Purpose Address Space",
    url: "https://www.iana.org/assignments/iana-ipv6-special-registry/iana-ipv6-special-registry.xml",
  },
};
const OUTPUT = fileURLToPath(new URL("../data/iana-special-purpose.json", import.meta.url));
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BLOCK = /^[0-9a-fA-F:.]+\/\d{1,3}$/;

/** Reads XML into a simple tree: { name, attributes, text, children }. */
export function parseXml(xml) {
  const root = { name: "#document", attributes: {}, text: "", children: [] };
  const stack = [root];
  const parser = new SaxesParser();
  parser.on("error", (error) => { throw error; });
  parser.on("opentag", (tag) => {
    const node = { name: tag.name, attributes: { ...tag.attributes }, text: "", children: [] };
    stack.at(-1).children.push(node);
    stack.push(node);
  });
  parser.on("text", (text) => { stack.at(-1).text += text; });
  parser.on("closetag", () => { stack.pop(); });
  parser.write(xml).close();
  return root.children[0];
}

const kids = (node, name) => node.children.filter((child) => child.name === name);
const kid = (node, name) => kids(node, name)[0];
const own = (node) => (node ? node.text.trim() : "");

// "True" and "False" become true and false. IANA writes "N/A", or leaves the element
// empty, when a column does not apply; that is null. Anything else means the format
// changed, which must stop the refresh rather than be guessed at.
function flag(node, what) {
  const text = own(node);
  if (text === "True") return true;
  if (text === "False") return false;
  if (text === "" || text === "N/A") return null;
  throw new Error(`Unexpected value "${text}" for ${what}. Update this script before trusting the data.`);
}

/** One IANA registry document becomes a list of ranges plus the registry's own dates. */
export function parseRegistry(xml, family) {
  const expected = SOURCES[family].title;
  const document = parseXml(xml);
  if (document.name !== "registry" || own(kid(document, "title")) !== expected) {
    throw new Error(`This is not the "${expected}" registry. Refusing to use it.`);
  }
  const updated = own(kid(document, "updated"));
  if (!DATE.test(updated)) throw new Error(`The registry's "updated" date is missing or odd ("${updated}").`);

  const table = kid(document, "registry") ?? document;
  const entries = kids(table, "record").flatMap((record) => {
    // A record may list several blocks ("192.0.0.170/32, 192.0.0.171/32"): one entry each.
    const prefixes = own(kid(record, "address")).split(",").map((prefix) => prefix.trim());
    const name = own(kid(record, "name"));
    if (!name || prefixes.some((prefix) => !BLOCK.test(prefix))) {
      throw new Error(`A record has a missing name or an odd address block (${prefixes}). Update this script.`);
    }
    const base = {
      family,
      name,
      // Each reference as IANA gives it: { type: "rfc", id: "rfc8880", section: "2.2" }.
      references: kids(kid(record, "spec") ?? { children: [] }, "xref").map((xref) => ({
        type: xref.attributes.type,
        id: xref.attributes.data,
        section: xref.attributes.section ?? null,
      })),
      allocated: own(kid(record, "allocation")),
      terminated: own(kid(record, "termination")) || null,
      updated: record.attributes.updated ?? null,
      source: flag(kid(record, "source"), `${name} / source`),
      destination: flag(kid(record, "destination"), `${name} / destination`),
      forwardable: flag(kid(record, "forwardable"), `${name} / forwardable`),
      globallyReachable: flag(kid(record, "global"), `${name} / global`),
      reservedByProtocol: flag(kid(record, "reserved"), `${name} / reserved`),
    };
    return prefixes.map((prefix) => ({ prefix, ...base }));
  });
  if (entries.length < 20) throw new Error(`Only ${entries.length} ${family} ranges. Refusing to save a suspicious registry.`);
  return { updated, entries };
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  return { text: bytes.toString("utf8"), sha256: createHash("sha256").update(bytes).digest("hex") };
}

async function main() {
  const check = process.argv.includes("--check");
  const [v4, v6] = await Promise.all([download(SOURCES.v4.url), download(SOURCES.v6.url)]);
  const parsed = { v4: parseRegistry(v4.text, "v4"), v6: parseRegistry(v6.text, "v6") };

  let current = null;
  try { current = JSON.parse(await readFile(OUTPUT, "utf8")); } catch { /* first run */ }
  // An older saved file may have a different layout; then it simply counts as out of date.
  const saved = (family) => current?.sources?.[family];
  if (saved("v4")?.sha256 === v4.sha256 && saved("v6")?.sha256 === v6.sha256) {
    console.log(`Already up to date with IANA (IPv4 registry updated ${parsed.v4.updated}, IPv6 ${parsed.v6.updated}).`);
    return;
  }
  if (check) {
    const was = saved("v4")?.updated ? `IPv4 ${saved("v4").updated}, IPv6 ${saved("v6")?.updated}` : "an older format or none";
    console.error(
      `data/iana-special-purpose.json is out of date. Saved copy: ${was}. ` +
      `IANA now: IPv4 ${parsed.v4.updated}, IPv6 ${parsed.v6.updated}. Run: npm run update:special-addresses`,
    );
    process.exit(1);
  }

  const file = {
    note: "Generated by scripts/update-special-addresses.mjs from the IANA registries below. Do not edit by hand.",
    retrievedOn: new Date().toISOString().slice(0, 10),
    sources: {
      v4: { url: SOURCES.v4.url, sha256: v4.sha256, updated: parsed.v4.updated },
      v6: { url: SOURCES.v6.url, sha256: v6.sha256, updated: parsed.v6.updated },
    },
    entries: [...parsed.v4.entries, ...parsed.v6.entries],
  };
  await writeFile(OUTPUT, JSON.stringify(file, null, 2) + "\n");
  console.log(`Saved ${file.entries.length} ranges. Now run \`cargo test\` to check every one has a decision.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exit(1); });
}
