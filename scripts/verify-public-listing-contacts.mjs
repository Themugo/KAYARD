// Read-only, no authentication, no interest events, no calls/messages and no phone values in logs.
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const canonicalPhone = (p) => typeof p === 'string' && /^[1-9]\d{7,14}$/.test(p) && (!p.startsWith('254') || /^254[71]\d{8}$/.test(p));
const sellerId = (car) => car.dealer_id || (typeof car.dealer === 'string' ? car.dealer : car.dealer?.id || car.dealer?._id);

export async function verifyPublicListingContacts(base, fetcher = fetch) {
  const origin = new URL(base).origin;
  async function get(path) {
    const response = await fetcher(origin + path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000), cache: 'no-store' });
    let body;
    try { body = await response.json(); } catch { throw new Error(`${path}: HTTP ${response.status}, invalid JSON`); }
    return { response, body };
  }
  // Even an empty marketplace must have the route. An unmatched router 404 is not a valid eligibility response.
  const missing = await get(`/api/cars/${randomUUID()}/contact-options`);
  if (missing.response.status !== 404 || missing.body?.success !== false || missing.body?.message !== 'Car not found') {
    throw new Error(`Contact route missing or invalid rejection: HTTP ${missing.response.status}`);
  }
  let page = 1, pages = 1, checked = 0, withNumber = 0;
  const seen = new Set();
  do {
    const { response, body } = await get(`/api/cars?limit=50&page=${page}`);
    if (!response.ok || body?.success !== true || !Array.isArray(body.data) || !Number.isInteger(body.pagination?.pages) || body.pagination.pages < 0) {
      throw new Error(`Inventory page ${page}: invalid response (HTTP ${response.status})`);
    }
    pages = body.pagination.pages;
    for (const car of body.data) {
      const id = car.id || car._id;
      if (!uuid.test(id || '') || !sellerId(car) || seen.has(id)) throw new Error(`Inventory page ${page}: invalid/duplicate listing identity`);
      seen.add(id);
      const contact = await get(`/api/cars/${encodeURIComponent(id)}/contact-options`);
      const data = contact.body?.data;
      if (!contact.response.ok || contact.body?.success !== true || !data || data.sellerId !== sellerId(car)) {
        throw new Error(`Listing ${id}: contact lookup failed or seller mismatch (HTTP ${contact.response.status})`);
      }
      if (!(contact.response.headers.get('cache-control') || '').toLowerCase().includes('no-store')) throw new Error(`Listing ${id}: contact response is cacheable`);
      if (data.phone !== data.whatsapp || (data.phone !== null && !canonicalPhone(data.phone))) throw new Error(`Listing ${id}: registered number contract invalid`);
      if (data.phone) withNumber++;
      checked++;
    }
    page++;
  } while (page <= pages);
  return { checked, withNumber, withoutNumber: checked - withNumber };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await verifyPublicListingContacts(process.argv[2] || 'https://api.kayard.co.ke');
    console.log(`Public contact verification PASS: ${result.checked} listings; ${result.withNumber} with a registered number, ${result.withoutNumber} without.`);
  } catch (error) {
    console.error(`Public contact verification FAIL: ${error.message}`);
    process.exitCode = 1;
  }
}
