import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const title = html.match(/<title>(.*?)<\/title>/i)?.[1] ?? '';
const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"\s*\/>/i)?.[1] ?? '';
assert.match(title, /KAYARD/i, 'title identifies KAYARD.KE');
// R16B: the owner-approved title is pinned exactly by validate-kayard-brand-identity-phase2.mjs; it is not the older "Vehicle Marketplace" wording.
assert.equal(title, 'KAYARD.KE | Cars for Sale, Auction Cars & Trusted Car Dealers in Kenya', 'title is the approved KAYARD.KE SEO title');
assert.match(title, /Kenya/i, 'title names the market');
// R16B: the approved description speaks of "cars", "live auction cars" and "independent vehicle inspections"; it makes no escrow or financing promise.
assert.match(description, /cars for sale/i, 'description describes vehicle discovery');
assert.match(description, /live auction/i, 'description describes auction discovery');
assert.match(description, /independent vehicle inspections?/i, 'inspection is described as independent');
if (/escrow/i.test(description)) {
  assert.match(description, /eligible listings/i, 'escrow availability is qualified');
  assert.match(description, /applicable custody terms/i, 'escrow is tied to actual terms');
}
if (/financ|loan|credit/i.test(description)) assert.match(description, /not a lender/i, 'financing boundary is explicit');
for (const unsupported of [/150[- ]point/i, /NTSA\s+TIMS/i, /logbook clearance/i, /bank[- ]secured/i, /premier verified/i, /escrow vault protection/i]) {
  assert.doesNotMatch(`${title} ${description}`, unsupported, `removes unsupported claim ${unsupported}`);
}
console.log('Homepage search metadata contract: PASS (10 assertions)');
