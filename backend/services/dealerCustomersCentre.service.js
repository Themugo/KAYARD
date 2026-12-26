import { getSupabase } from '../utils/supabase.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = message => Object.assign(new Error(message), { statusCode: 400 });
const scalar = (value, max) => {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > max) throw bad('Invalid customer filter');
  return value.trim() || null;
};
const choice = (value, values, fallback) => {
  const s = scalar(value, 40);
  if (s && !values.includes(s)) throw bad('Invalid customer filter');
  return s || fallback;
};
const integer = (value, fallback, max) => {
  if (value === undefined) return fallback;
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^[0-9]+$/.test(String(value))) throw bad('Invalid customer page');
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw bad('Invalid customer page');
  return n;
};
const paging = q => ({ p_page: integer(q.page, 1, 1000000), p_limit: integer(q.limit, 20, 100) });

export function parseCustomerPage(q = {}) {
  return { p_search: scalar(q.search, 120), p_filter: choice(q.filter, ['all','repeat','new'], 'all'),
    p_sort: choice(q.sort, ['recent','name','spend','purchases'], 'recent'), ...paging(q) };
}
export function parseCustomerTimeline(customer, q = {}) {
  if (typeof customer !== 'string' || !uuid.test(customer)) throw bad('Invalid customer reference');
  return { p_buyer: customer, p_kind: choice(q.kind, ['all','purchase','enquiry','conversation','feedback'], 'all'), ...paging(q) };
}
const count = value => Number.isSafeInteger(value) && value >= 0;
const nullableAmount = value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
const pager = value => value && ['page','limit','total','pages'].every(k => count(value[k])) && value.page > 0 && value.limit > 0 && value.limit <= 100;
const customerShape = value => value && typeof value.id === 'string' && uuid.test(value.id) &&
  count(value.purchases) && value.purchases > 0 && nullableAmount(value.totalSpent);
export async function loadCustomerPage(dealer, q) {
  const { data, error } = await getSupabase().rpc('kayard_dealer_customers_page', { p_dealer: dealer, ...parseCustomerPage(q) });
  if (error) throw error;
  if (!data || !Array.isArray(data.items) || !data.items.every(customerShape) || !pager(data.pagination) ||
      !data.stats || !['total','repeat','completedPurchases','unknownFirstPurchaseDates'].every(k => count(data.stats[k])) ||
      !(data.stats.newThisMonth === null || count(data.stats.newThisMonth)) || !nullableAmount(data.stats.lifetimeValue) ||
      !data.coverage || !['releasedEscrows','marketplacePurchases','completedAuctions'].every(k => count(data.coverage[k]))) throw new Error('Invalid customer directory response');
  return data;
}
export async function loadCustomerTimeline(dealer, customer, q) {
  const { data, error } = await getSupabase().rpc('kayard_dealer_customer_timeline', { p_dealer: dealer, ...parseCustomerTimeline(customer, q) });
  if (error) throw error;
  if (data === null) throw Object.assign(new Error('Customer not found'), { statusCode: 404 });
  if (!data || data.customerId !== customer || !customerShape(data.customer) || data.customer.id !== customer ||
      !Array.isArray(data.events) || !data.events.every(e => e && typeof e.id === 'string' && ['purchase','enquiry','conversation','feedback'].includes(e.type)) ||
      !pager(data.pagination) || !data.counts || !['purchase','enquiry','conversation','feedback'].every(k => count(data.counts[k]))) throw new Error('Invalid customer history response');
  return data;
}
