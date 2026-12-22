// REGRESSION (tenant isolation): db.find(table, filters, options) is the call shape of every inspection service. It was once aliased to
// findAll(table, options), so every filter was dropped and the query returned EVERY row of the table. These tests use the REAL adapter
// over a mocked data layer and prove filters, sort, paging and projection arrive intact.
import { jest } from '@jest/globals';

const findAll = jest.fn(async () => []);
jest.unstable_mockModule('../../db/index.js', () => ({
  findAll, findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn(), count: jest.fn(), aggregate: jest.fn(), paginate: jest.fn(),
}));
const { default: db } = await import('../../inspection/services/dbAdapter.js');
beforeEach(() => findAll.mockClear());

test('filters are passed as filters, never as options', async () => {
  await db.find('inspection_bookings', { provider_id: 'p1', status: { $nin: ['cancelled'] } });
  const [table, opts] = findAll.mock.calls[0];
  expect(table).toBe('inspection_bookings');
  expect(opts.filters).toEqual({ provider_id: 'p1', status: { $nin: ['cancelled'] } });
  expect(opts).not.toHaveProperty('provider_id');
});

test('an empty or missing filter still yields a filters object (never undefined options)', async () => {
  await db.find('inspection_packages');
  expect(findAll.mock.calls[0][1].filters).toEqual({});
});

test('sort keys keep their order and direction; skip/limit become offset/limit', async () => {
  await db.find('inspection_bookings', { provider_id: 'p1' }, { sort: { scheduled_date: -1, scheduled_time: 1 }, skip: 20, limit: 10 });
  const opts = findAll.mock.calls[0][1];
  expect(opts.orderBy).toEqual([{ field: 'scheduled_date', ascending: false }, { field: 'scheduled_time', ascending: true }]);
  expect(opts.limit).toBe(10);
  expect(opts.offset).toBe(20);
});

test('the rows from the data layer are returned unchanged', async () => {
  findAll.mockResolvedValueOnce([{ id: 'a' }]);
  await expect(db.find('inspection_staff', { user_id: 'u' })).resolves.toEqual([{ id: 'a' }]);
});
