import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyPublicListingContacts } from './verify-public-listing-contacts.mjs';

const id = '00000000-0000-4000-8000-000000000001';
const seller = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const makeFetcher = ({ missingRoute = false, missingNumber = false, wrongSeller = false, cacheable = false, missingReal = false, mismatchedNumber = false, empty = false } = {}) => async (url) => {
  const path = new URL(url).pathname;
  const json = (body, status = 200, noStore = true) => new Response(JSON.stringify(body), { status, headers: { 'cache-control': noStore ? 'no-store' : 'public' } });
  if (path === '/api/cars') return json({ success: true, data: empty ? [] : [{ id, dealer: { id: seller } }], pagination: { pages: 1 } });
  if (path !== `/api/cars/${id}/contact-options`) return json({ success: false, message: missingRoute ? `Route not found: ${path}` : 'Car not found' }, 404);
  if (missingReal) return json({ success: false, message: 'Vehicle contact is not available' }, 404);
  const phone = missingNumber ? null : '254712345678';
  return json({ success: true, data: { sellerId: wrongSeller ? other : seller, phone, whatsapp: mismatchedNumber ? '254700000000' : phone } }, 200, !cacheable);
};
const run = (options) => verifyPublicListingContacts('https://example.test', makeFetcher(options));
test('validates authorized registered number without logging or contacting it', async () => assert.deepEqual(await run(), { checked: 1, withNumber: 1, withoutNumber: 0 }));
test('accepts a real no-number listing', async () => assert.deepEqual(await run({ missingNumber: true }), { checked: 1, withNumber: 0, withoutNumber: 1 }));
test('checks route even when inventory is empty', async () => assert.deepEqual(await run({ empty: true }), { checked: 0, withNumber: 0, withoutNumber: 0 }));
for (const options of [{ missingRoute: true, empty: true }, { wrongSeller: true }, { cacheable: true }, { missingReal: true }, { mismatchedNumber: true }]) {
  test(`blocks release for ${Object.keys(options).join(', ')}`, async () => assert.rejects(run(options)));
}
