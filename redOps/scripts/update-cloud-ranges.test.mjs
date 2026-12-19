// Run with `npm test`. No network: every feed here is a small sample in the provider's format.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PROVIDERS, aggregate, assertPublic, parseBlock, rangesFor } from "./update-cloud-ranges.mjs";

const provider = (id) => PROVIDERS.find((candidate) => candidate.id === id);
// Providers refuse a feed that is suspiciously short; tests lower that bar.
const lenient = (id) => ({ ...provider(id), min: 1 });

// ---------- address blocks ----------

test("reads IPv4 and IPv6 blocks, and rejects anything malformed", () => {
  assert.deepEqual(parseBlock("10.0.0.0/8"), { v6: false, base: 0x0a000000n, len: 8 });
  assert.equal(parseBlock("2600:1f00::/24").v6, true);
  for (const bad of ["10.0.0.0", "10.0.0.1/8", "10.0.0.0/33", "300.0.0.0/8", "::/129", "1::2::3/64", "nonsense/8", "10.0.0/8"]) {
    assert.throws(() => parseBlock(bad), undefined, bad);
  }
});

// ---------- merging ----------

test("a block inside another block is dropped", () => {
  assert.deepEqual(aggregate(["3.0.0.0/15", "3.1.2.0/24", "3.0.0.0/15"]), ["3.0.0.0/15"]);
});

test("two neighbours that make one aligned block are joined, repeatedly", () => {
  assert.deepEqual(aggregate(["52.0.0.0/25", "52.0.0.128/25"]), ["52.0.0.0/24"]);
  assert.deepEqual(aggregate(["52.0.0.0/26", "52.0.0.64/26", "52.0.0.128/26", "52.0.0.192/26"]), ["52.0.0.0/24"]);
});

test("neighbours that do NOT line up, or have a gap, are left alone", () => {
  // 52.0.1.0/24 + 52.0.2.0/24 are adjacent but would not form an aligned /23.
  assert.deepEqual(aggregate(["52.0.1.0/24", "52.0.2.0/24"]), ["52.0.1.0/24", "52.0.2.0/24"]);
  assert.deepEqual(aggregate(["52.0.0.0/24", "52.0.2.0/24"]), ["52.0.0.0/24", "52.0.2.0/24"]);
});

test("IPv6 is merged the same way and written in the usual compressed form", () => {
  assert.deepEqual(aggregate(["2600:1f00::/25", "2600:1f80::/25"]), ["2600:1f00::/24"]);
  assert.deepEqual(aggregate(["2a05:d07f:f000::/40"]), ["2a05:d07f:f000::/40"]);
  assert.deepEqual(aggregate(["2001:db8:0:1::/64"]), ["2001:db8:0:1::/64"]);
});

test("IPv4 and IPv6 never merge into each other, and the output is sorted", () => {
  assert.deepEqual(aggregate(["2600::/32", "8.8.0.0/16", "1.1.1.0/24"]), ["1.1.1.0/24", "8.8.0.0/16", "2600::/32"]);
});

// ---------- refusing bad feeds ----------

test("refuses a feed that lists a private or special network", () => {
  for (const bad of ["10.1.0.0/16", "192.168.0.0/24", "172.20.0.0/14", "127.0.0.0/8", "169.254.0.0/16", "fd00::/8"]) {
    assert.throws(() => assertPublic([bad], "Test"), /private or special/, bad);
  }
  // A block that merely CONTAINS a private network is refused too.
  assert.throws(() => assertPublic(["8.0.0.0/5"], "Test"), /private or special|implausibly/);
  assert.doesNotThrow(() => assertPublic(["8.8.8.0/24", "172.15.0.0/16", "172.32.0.0/16", "2606:4700::/32"], "Test"));
});

test("refuses an implausibly large block", () => {
  assert.throws(() => assertPublic(["32.0.0.0/4"], "Test"), /implausibly large/);
  assert.throws(() => assertPublic(["4000::/3"], "Test"), /implausibly large/);
});

test("refuses a feed that comes back nearly empty", () => {
  const aws = provider("aws");
  const tiny = JSON.stringify({ prefixes: [{ ip_prefix: "3.0.0.0/15" }], ipv6_prefixes: [] });
  assert.throws(() => rangesFor(aws, [tiny]), /only 1 ranges/);
});

test("reports a feed whose shape changed instead of guessing", () => {
  assert.throws(() => rangesFor(lenient("aws"), [JSON.stringify({ somethingElse: [] })]), /different shape/);
  assert.throws(() => rangesFor(lenient("aws"), ["<html>an error page</html>"]), /different shape/);
});

// ---------- each provider's format ----------

test("AWS: IPv4 and IPv6 prefixes", () => {
  const feed = JSON.stringify({
    prefixes: [{ ip_prefix: "3.4.12.4/32", region: "eu-west-1" }, { ip_prefix: "3.4.12.5/32" }],
    ipv6_prefixes: [{ ipv6_prefix: "2600:1f00::/24" }],
  });
  assert.deepEqual(rangesFor(lenient("aws"), [feed]), ["3.4.12.4/31", "2600:1f00::/24"]);
});

test("Google Cloud: each entry is either an IPv4 or an IPv6 prefix", () => {
  const feed = JSON.stringify({ prefixes: [{ ipv4Prefix: "34.1.208.0/20" }, { ipv6Prefix: "2600:1900::/35" }] });
  assert.deepEqual(rangesFor(lenient("gcp"), [feed]), ["34.1.208.0/20", "2600:1900::/35"]);
});

test("Oracle Cloud: prefixes are nested under regions", () => {
  const feed = JSON.stringify({ regions: [{ region: "a", cidrs: [{ cidr: "40.233.0.0/19" }] }, { region: "b", cidrs: [{ cidr: "140.91.0.0/17" }] }] });
  assert.deepEqual(rangesFor(lenient("oracle"), [feed]), ["40.233.0.0/19", "140.91.0.0/17"].sort((a, b) => parseBlock(a).base < parseBlock(b).base ? -1 : 1));
});

test("DigitalOcean: the first column of a geolocation feed, ignoring comments and blanks", () => {
  const csv = "# a comment\n5.101.96.0/21,NL,NL-NH,Amsterdam,1098 XH\n\n5.101.104.0/22,NL,NL-NH,Amsterdam,\n";
  assert.deepEqual(rangesFor(lenient("digitalocean"), [csv]), ["5.101.96.0/21", "5.101.104.0/22"]);
});

test("Cloudflare: one list per address family", () => {
  assert.deepEqual(rangesFor(lenient("cloudflare"), ["103.21.244.0/22\n103.22.200.0/22\n", "2400:cb00::/32\n"]),
    ["103.21.244.0/22", "103.22.200.0/22", "2400:cb00::/32"]);
});

test("Fastly: separate IPv4 and IPv6 lists", () => {
  const feed = JSON.stringify({ addresses: ["23.235.32.0/20"], ipv6_addresses: ["2a04:4e40::/32"] });
  assert.deepEqual(rangesFor(lenient("fastly"), [feed]), ["23.235.32.0/20", "2a04:4e40::/32"]);
});

test("every provider is described completely", () => {
  assert.equal(new Set(PROVIDERS.map((p) => p.id)).size, PROVIDERS.length, "duplicate id");
  for (const p of PROVIDERS) {
    assert.ok(p.name && ["cloud", "cdn"].includes(p.kind), p.id);
    assert.ok(p.urls.every((url) => url.startsWith("https://")), `${p.id} must use https`);
    assert.equal(typeof p.parse, "function");
    assert.ok(p.min > 0);
  }
});
