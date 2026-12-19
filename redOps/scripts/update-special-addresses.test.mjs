// Run with `npm test`. These check the XML reader against small samples copied from
// IANA's real registry, including its awkward cases, without touching the network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRegistry, parseXml } from "./update-special-addresses.mjs";

const V4_TITLE = "IPv4 Special-Purpose Address Space";

// A registry document around the given records. Twenty plain filler records are added
// because the reader refuses a registry that looks suspiciously small.
function registry(records, { title = V4_TITLE, updated = "2026-12-08", filler = 20 } = {}) {
  const padding = Array.from({ length: filler }, (_, n) => `
      <record><address>10.${n}.0.0/16</address><name>Filler ${n}</name><spec/>
        <allocation>1996-02</allocation><source>True</source><destination>True</destination>
        <forwardable>True</forwardable><global>False</global><reserved>False</reserved></record>`).join("");
  return `<?xml version='1.0' encoding='UTF-8'?>
  <registry xmlns="http://www.iana.org/assignments" id="x">
    <title>${title}</title><created>2009-08-19</created><updated>${updated}</updated>
    <registry id="x-1"><title>${title}</title>${records}${padding}</registry>
    <footnote anchor="1">Some footnote text.</footnote>
  </registry>`;
}

const find = (result, prefix) => result.entries.find((entry) => entry.prefix === prefix);

test("reads a normal record, ignoring footnote markers on its values", () => {
  const result = parseRegistry(registry(`
    <record>
      <address>127.0.0.0/8</address><name>Loopback</name>
      <spec><xref type="rfc" data="rfc1122" section="3.2.1.3"/></spec>
      <allocation>1981-09</allocation>
      <source>False <xref type="note" data="1"/></source>
      <destination>False <xref type="note" data="1"/></destination>
      <forwardable>False <xref type="note" data="1"/></forwardable>
      <global>False <xref type="note" data="1"/></global>
      <reserved>True</reserved>
    </record>`), "v4");
  assert.deepEqual(find(result, "127.0.0.0/8"), {
    prefix: "127.0.0.0/8", family: "v4", name: "Loopback",
    references: [{ type: "rfc", id: "rfc1122", section: "3.2.1.3" }],
    allocated: "1981-09", terminated: null, updated: null,
    source: false, destination: false, forwardable: false, globallyReachable: false, reservedByProtocol: true,
  });
});

test("a footnote marker on the address block does not end up in the address", () => {
  const result = parseRegistry(registry(`
    <record><address>192.0.0.0/24 <xref type="note" data="2"/></address><name>IETF</name><spec/>
      <allocation>2010-01</allocation><source>False</source><destination>False</destination>
      <forwardable>False</forwardable><global>False</global><reserved>False</reserved></record>`), "v4");
  assert.ok(find(result, "192.0.0.0/24"));
});

test("a record that lists two blocks becomes two entries with the same facts", () => {
  const result = parseRegistry(registry(`
    <record><address>192.0.0.170/32, 192.0.0.171/32</address><name>NAT64/DNS64 Discovery</name>
      <spec><xref type="rfc" data="rfc8880"/><xref type="rfc" data="rfc7050" section="2.2"/></spec>
      <allocation>2013-02</allocation><source>False</source><destination>False</destination>
      <forwardable>False</forwardable><global>False</global><reserved>True</reserved></record>`), "v4");
  const [a, b] = [find(result, "192.0.0.170/32"), find(result, "192.0.0.171/32")];
  assert.ok(a && b);
  assert.deepEqual({ ...a, prefix: "" }, { ...b, prefix: "" });
  assert.deepEqual(a.references.map((reference) => reference.id), ["rfc8880", "rfc7050"]);
  assert.equal(a.references[1].section, "2.2");
});

test("a deprecated record keeps its end date, and its empty columns are null, not false", () => {
  const result = parseRegistry(registry(`
    <record updated="2015-03-15"><address>192.88.99.0/24</address><name>Deprecated (6to4 Relay Anycast)</name>
      <spec><xref type="rfc" data="rfc7526"/></spec><allocation>2001-06</allocation>
      <termination>2015-03</termination><source/><destination/><forwardable/><global/><reserved/></record>`), "v4");
  const entry = find(result, "192.88.99.0/24");
  assert.equal(entry.terminated, "2015-03");
  assert.equal(entry.updated, "2015-03-15");
  for (const column of ["source", "destination", "forwardable", "globallyReachable", "reservedByProtocol"]) {
    assert.equal(entry[column], null, column);
  }
});

test('"N/A" (even with a footnote) is null, not true or false', () => {
  const result = parseRegistry(registry(`
    <record><address>2002::/16 <xref type="note" data="3"/></address><name>6to4</name><spec/>
      <allocation>2001-02</allocation><source>True</source><destination>True</destination>
      <forwardable>True</forwardable><global>N/A <xref type="note" data="3"/></global><reserved>False</reserved></record>`), "v4");
  assert.equal(find(result, "2002::/16").globallyReachable, null);
});

test("the registry's own updated date is kept", () => {
  assert.equal(parseRegistry(registry("", { updated: "2026-12-08" }), "v4").updated, "2026-12-08");
});

test("refuses a document that is not the registry it was asked for", () => {
  const v6 = registry("", { title: "IPv6 Special-Purpose Address Space" });
  assert.throws(() => parseRegistry(v6, "v4"), /not the "IPv4 Special-Purpose Address Space" registry/);
  assert.throws(() => parseRegistry("<html><title>Oops</title></html>", "v4"), /not the/);
});

test("refuses a registry whose date is missing or odd", () => {
  assert.throws(() => parseRegistry(registry("", { updated: "yesterday" }), "v4"), /updated/);
});

test("stops, rather than guessing, when a value is not True, False or N/A", () => {
  const odd = `<record><address>10.9.0.0/16</address><name>Odd</name><spec/><allocation>2020-01</allocation>
    <source>Maybe</source><destination>True</destination><forwardable>True</forwardable>
    <global>False</global><reserved>False</reserved></record>`;
  assert.throws(() => parseRegistry(registry(odd), "v4"), /Unexpected value "Maybe"/);
});

test("stops when an address block or name is missing or malformed", () => {
  const record = (address, name) => `<record><address>${address}</address><name>${name}</name><spec/>
    <allocation>2020-01</allocation><source>True</source><destination>True</destination>
    <forwardable>True</forwardable><global>False</global><reserved>False</reserved></record>`;
  assert.throws(() => parseRegistry(registry(record("10.0.0.0", "No length")), "v4"), /odd address block/);
  assert.throws(() => parseRegistry(registry(record("not-an-address/8", "Junk")), "v4"), /odd address block/);
  assert.throws(() => parseRegistry(registry(record("10.9.0.0/16", "")), "v4"), /missing name/);
});

test("refuses a registry that is suspiciously small", () => {
  assert.throws(() => parseRegistry(registry("", { filler: 3 }), "v4"), /suspicious/);
});

test("reports malformed XML instead of returning half a registry", () => {
  assert.throws(() => parseXml("<registry><record></registry>"));
  assert.throws(() => parseXml("not xml at all"));
});
