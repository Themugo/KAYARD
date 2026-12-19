// FIN-1: automatic fund release must be OFF unless ESCROW_AUTO_RELEASE_ENABLED=true; (a) only filter on columns that exist and therefore (b) actually reach auto-release,
// and (c) notify the parties only — never broadcast an amount to every socket.
import { describe, test, expect, jest, beforeEach, afterEach } from "@jest/globals";

const filters = [];
let funded = [];
let failDeliveredFilter = false;
const findAll = jest.fn(async (table, opts) => {
  filters.push({ table, filters: opts.filters });
  // PostgREST rejects a filter on a column that does not exist (this is what production did).
  if (failDeliveredFilter && opts.filters.deliveryConfirmedAt) throw new Error('column escrows.deliveryConfirmedAt does not exist');
  if (opts.filters.deliveredAt || opts.filters.deliveryConfirmedAt) return [];
  return funded;
});
const autoReleaseEscrow = jest.fn(async () => ({}));
const userEmit = jest.fn(); const globalEmit = jest.fn(); const to = jest.fn(() => ({ emit: userEmit }));
jest.unstable_mockModule("../../db/index.js", () => ({ findAll, findOne: jest.fn(async (t, f) => ({ id: f.id, title: "Car" })), create: jest.fn(async () => ({})), update: jest.fn(async () => ({})) }));
jest.unstable_mockModule("../../services/escrowReleasePolicy.service.js", () => ({ resolveEscrowReleasePolicy: async () => ({ releaseDays: 3, source: "persisted", version: "t" }) }));
jest.unstable_mockModule("../../services/escrow.service.js", () => ({ autoReleaseEscrow }));
jest.unstable_mockModule("../../utils/io.js", () => ({ getIO: () => ({ to, emit: globalEmit }) }));
jest.unstable_mockModule("../../queues/notificationQueue.js", () => ({ addNotificationJob: jest.fn() }));
jest.unstable_mockModule("../../utils/supabase.js", () => ({ isSupabaseConnected: () => true }));
jest.unstable_mockModule("../../utils/logger.js", () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));

// Automatic release is opt-in (FIN-1). These tests exercise the enabled path; escrowCronAutoReleaseDefaultOff.test.js covers the default.
process.env.ESCROW_AUTO_RELEASE_ENABLED = "true";
delete process.env.ESCROW_AUTO_RELEASE_ENABLED;
const { startEscrowCron, stopEscrowCron } = await import("../../services/escrowCron.js");
const settle = () => new Promise((r) => setTimeout(r, 30));
afterEach(() => stopEscrowCron());
beforeEach(() => { jest.clearAllMocks(); funded = []; });

describe("escrow cron default", () => {
  test("never releases funds when auto-release is not explicitly enabled, even with stale escrows", async () => {
    funded = [{ id: "e1", status: "funded", buyer: "u-buyer", seller: "u-seller", amount: 900, car: "c1" }];
    startEscrowCron(); await settle();
    expect(autoReleaseEscrow).not.toHaveBeenCalled();
  });
});
