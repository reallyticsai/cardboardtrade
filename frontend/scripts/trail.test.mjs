// Run: node --test scripts/trail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { arrive, rename } from "../lib/trade/trail.ts";
import { cleanEmail, cleanQuote, formatPhone } from "../lib/trade/contact.ts";

const walk = (...stops) => stops.reduce((trail, [url, label = "", name]) => {
  const [path, query = ""] = url.split("?");
  const next = arrive(trail, path, query, label);
  return name ? rename(next, path, name) : next;
}, { from: {} });

test("Back returns to the list with its search, filter and page, without old messages", () => {
  const trail = walk(["/console/supplier-enquiries?q=box&status=New&page=2&ok=sealed", "Enquiries"], ["/console/vendors/7"]);
  assert.deepEqual(trail.from["/console/vendors/7"], { path: "/console/supplier-enquiries", url: "/console/supplier-enquiries?q=box&status=New&page=2", label: "Enquiries" });
});

test("a page below a record, a save and a second record do not lose the way back", () => {
  const trail = walk(["/console/vendors?page=3", "Directory"], ["/console/vendors/7", "", "Sultan"], ["/console/vendors/7/management"], ["/console/vendors/7/management?saved=1"], ["/console/vendors/7", "", "Sultan"]);
  assert.equal(trail.from["/console/vendors/7"].url, "/console/vendors?page=3");
  assert.equal(trail.from["/console/vendors/7/management"].label, "Sultan");
  const round = walk(["/console/supplier-enquiries?page=2", "Enquiries"], ["/console/supplier-enquiries/a", "", "A"], ["/console/vendors/7", "", "Sultan"], ["/console/supplier-enquiries/a", "", "A"]);
  assert.equal(round.from["/console/supplier-enquiries/a"].url, "/console/supplier-enquiries?page=2");
  assert.equal(round.from["/console/vendors/7"].label, "A");
});

test("contact details from old records read cleanly", () => {
  for (const [value, want] of [["['+923001234567']", "+92 300 1234567"], ["['+923001234567', '+92421234567']", "+92 300 1234567"], ["{'@value': '+923001234567'}", "+92 300 1234567"], ["0300-1234567", "+92 300 1234567"],
    ["+92411234567", "+92 41 1234567"], ["+971 4 123 4567", "+971 4 123 4567"], ["", ""], [null, ""], [["+923001234567"], "+92 300 1234567"]]) assert.equal(formatPhone(value), want, String(value));
  assert.equal(cleanEmail("['a@x.pk', 'b@x.pk']"), "a@x.pk");
  assert.equal(cleanEmail("mailto:a@x.pk?subject=hi"), "a@x.pk");
});

test("menu words leave a quote, sentences stay", () => {
  const quote = cleanQuote("Corrugated Boxes Manufacturer in Lahore | Sultan Packages Skip to main content Home About Products Capabilities Industries Contact Us WhatsApp Call 0310");
  assert.match(quote, /^Corrugated Boxes Manufacturer in Lahore \| Sultan Packages/);
  assert.doesNotMatch(quote, /Skip to|Capabilities|WhatsApp/);
  assert.equal(cleanQuote("Our products and services reach every industry."), "Our products and services reach every industry.");
  assert.equal(cleanQuote("Home About Products"), "Home About Products");
});
