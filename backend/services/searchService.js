import db from '../db/index.js';
import { expandBodyTypeFilter } from "../utils/bodyTypeAliases.js";
import { cacheGet, cacheSet } from '../utils/cache.js';

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;
const MAX_AUTOCOMPLETE = 8;
const levenshtein = (a, b) => {
  const aa = String(a).toLowerCase();
  const bb = String(b).toLowerCase();
  const row = Array.from({ length: bb.length + 1 }, (_, i) => i);
  for (let i = 1; i <= aa.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= bb.length; j++) {
      const next = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (aa[i - 1] === bb[j - 1] ? 0 : 1));
      prev = next;
    }
  }
  return row[bb.length];
};

// Phase C.1: suggestion sources use the same public-inventory definition as search.
const PUBLIC_INVENTORY = Object.freeze({ status: 'available', deletedAt: { $exists: false } });
const clean = (value) => typeof value === 'string' ? value.trim() : value;
const arrayValue = (value) => Array.isArray(value) ? value : String(value || '').split(',').map(v => v.trim()).filter(Boolean);

const buildFilters = (params = {}) => {
  // Phase C.1: soft-deleted vehicles keep status 'available'; public search and facets must exclude them.
  const filters = { status: 'available', deletedAt: { $exists: false } };
  const keyword = clean(params.keyword || params.q);
  if (keyword) {
    const safe = keyword.replace(/[%_]/g, '').slice(0, 80);
    filters.$or = [
      { title: { $ilike: `%${safe}%` } },
      { brand: { $ilike: `%${safe}%` } },
      { model: { $ilike: `%${safe}%` } },
      { description: { $ilike: `%${safe}%` } },
    ];
  }
  const inFilter = (key, value) => {
    const values = arrayValue(value);
    if (values.length) filters[key] = { $in: values };
  };
  inFilter('brand', params.brand);
  inFilter('model', params.model);
  { const bodies = arrayValue(params.bodyType || params.body).flatMap(expandBodyTypeFilter); if (bodies.length) filters.bodyType = { $in: [...new Set(bodies)] }; }
  inFilter('fuel', params.fuelType || params.fuel);
  inFilter('transmission', params.transmission);
  inFilter('condition', params.condition);
  if (params.city) filters.city = clean(params.city);
  if (params.dealerId) filters.dealer = params.dealerId;
  if (params.yearMin || params.yearMax) filters.year = { ...(params.yearMin ? { $gte: Number(params.yearMin) } : {}), ...(params.yearMax ? { $lte: Number(params.yearMax) } : {}) };
  if (params.minPrice || params.maxPrice) filters.price = { ...(params.minPrice ? { $gte: Number(params.minPrice) } : {}), ...(params.maxPrice ? { $lte: Number(params.maxPrice) } : {}) };
  if (params.mileageMax) filters.mileage = { $lte: Number(params.mileageMax) };
  return filters;
};

const sortMap = {
  price_asc: { field: 'price', ascending: true }, price_desc: { field: 'price', ascending: false },
  year_asc: { field: 'year', ascending: true }, year_desc: { field: 'year', ascending: false },
  mileage_asc: { field: 'mileage', ascending: true }, newest: { field: 'createdAt', ascending: false },
};

export async function searchVehicles(params = {}) {
  const page = Math.max(Number(params.page) || 1, 1);
  const limit = Math.min(Math.max(Number(params.limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const offset = (page - 1) * limit;
  const filters = buildFilters(params);
  const sort = sortMap[params.sort] || { field: 'createdAt', ascending: false };
  const result = await db.findAll('cars', { filters, orderBy: sort.field, ascending: sort.ascending, limit, offset, count: true });
  const total = result.count || 0;
  return { data: result.data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasMore: offset + result.data.length < total } };
}


export async function getSearchFacets(params = {}) {
  const filters = buildFilters(params);
  const cacheKey = `kayard:search:facets:${JSON.stringify(Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))))}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  // Do not derive facets from an arbitrary first page. A 500-row cap made
  // facet values disappear as inventory grew. The canonical DB adapter has a
  // distinct() primitive, so each facet is now calculated across the full
  // filtered result set while the count is obtained independently.
  const [total, brands, models, locations, bodyTypes, fuels, transmissions, colors, conditions] = await Promise.all([
    db.count('cars', filters),
    db.distinct('cars', 'brand', filters),
    db.distinct('cars', 'model', filters),
    db.distinct('cars', 'locationCity', filters),
    db.distinct('cars', 'bodyType', filters),
    db.distinct('cars', 'fuel', filters),
    db.distinct('cars', 'transmission', filters),
    db.distinct('cars', 'color', filters),
    db.distinct('cars', 'condition', filters),
  ]);

  const unique = (values) => [...new Set(values.filter(Boolean).map((value) => String(value).trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value }));

  const result = {
    total: total || 0,
    brands: unique(brands),
    models: unique(models),
    locations: unique(locations),
    bodyTypes: unique(bodyTypes),
    fuels: unique(fuels),
    transmissions: unique(transmissions),
    colors: unique(colors),
    conditions: unique(conditions),
  };

  await cacheSet(cacheKey, result, 60);
  return result;
}

export async function getSearchSuggestions(query, limit = MAX_AUTOCOMPLETE) {
  const q = clean(query);
  if (!q || q.length < 2) return [];
  const cacheKey = `kayard:search:suggestions:${q.toLowerCase()}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;
  // Use full-dataset distinct values instead of an arbitrary first 500 rows,
  // so a dealer's newly listed make/model can become discoverable without an
  // administrator maintaining a second, manually curated brand list.
  const [brands, models, cities, bodyTypes] = await Promise.all([
    db.distinct('cars', 'brand', PUBLIC_INVENTORY),
    db.distinct('cars', 'model', PUBLIC_INVENTORY),
    db.distinct('cars', 'locationCity', PUBLIC_INVENTORY),
    db.distinct('cars', 'bodyType', PUBLIC_INVENTORY),
  ]);
  const candidates = new Map();
  for (const [type, values] of [['make', brands], ['model', models], ['city', cities], ['bodyType', bodyTypes]]) {
    for (const value of values || []) {
      if (!value) continue;
      const text = String(value).trim();
      const key = `${type}:${text.toLowerCase()}`;
      if (!candidates.has(key)) candidates.set(key, { type, text });
    }
  }
  const scored = [...candidates.values()].map(item => {
    const lower = item.text.toLowerCase();
    const prefix = lower.startsWith(q.toLowerCase()) ? 100 : lower.includes(q.toLowerCase()) ? 80 : 0;
    const distance = levenshtein(q.toLowerCase(), lower.slice(0, Math.min(lower.length, q.length + 2)));
    return { ...item, score: prefix || (distance <= Math.max(1, Math.floor(q.length / 4)) ? 60 - distance * 10 : 0) };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.text.localeCompare(b.text)).slice(0, limit).map(({ type, text }) => ({ type, text }));
  await cacheSet(cacheKey, scored, 600);
  return scored;
}
