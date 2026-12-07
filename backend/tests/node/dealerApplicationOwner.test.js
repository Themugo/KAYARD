import test from "node:test";
import assert from "node:assert/strict";
import { withdrawOwnApplication, ownApplicationHistory, mapOwnerApplicationError, OwnerApplicationError } from "../../services/dealerApplicationOwner.service.js";

const rpcClient = (result) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push({ name, args }); return result; } }; };

test("withdraw uses the signed-in owner id, a cleaned reason, and the owner-only database function", async () => {
  const client = rpcClient({ data: { changed: true, to: "withdrawn" }, error: null });
  const out = await withdrawOwnApplication({ ownerId: "u1", reason: "  changing\u0007 details  " }, { client });
  assert.equal(out.changed, true);
  assert.equal(client.calls[0].name, "gov_owner_withdraw_application");
  assert.deepEqual(client.calls[0].args, { p_owner: "u1", p_reason: "changing  details" });
});
test("withdraw without a session is refused before any database call", async () => {
  const client = rpcClient({ data: null, error: null });
  await assert.rejects(() => withdrawOwnApplication({ ownerId: undefined }, { client }), (e) => e instanceof OwnerApplicationError && e.status === 401);
  assert.equal(client.calls.length, 0);
});
test("database refusals map to stable codes", () => {
  assert.equal(mapOwnerApplicationError({ message: "GOV_NO_APPLICATION: none" }).code, "DEALER_APPLICATION_NOT_FOUND");
  assert.equal(mapOwnerApplicationError({ message: "GOV_INVALID_TRANSITION: an application that is approved cannot be withdrawn" }).status, 409);
  assert.equal(mapOwnerApplicationError({ message: "GOV_ACCOUNT_RESTRICTED: x" }).status, 403);
  assert.equal(mapOwnerApplicationError({ code: "PGRST202", message: "no function" }).code, "DATABASE_MIGRATION_REQUIRED");
  assert.equal(mapOwnerApplicationError({ message: "boom" }), null);
});
test("withdraw rethrows unknown database errors", async () => {
  const client = rpcClient({ data: null, error: { message: "connection reset" } });
  await assert.rejects(() => withdrawOwnApplication({ ownerId: "u1" }, { client }), (e) => e.message === "connection reset" && !(e instanceof OwnerApplicationError));
});
test("history lists attempts in order with revisions and withdrawability, no document contents", async () => {
  const table = (rows) => ({ select() { return this; }, eq() { return this; }, in() { return this; }, order() { return Promise.resolve({ data: rows, error: null }); } });
  const client = { from: (t) => t === "registration_applications"
    ? table([{ id: "a1", attempt_no: 1, state: "withdrawn", withdrawn_at: "t" }, { id: "a2", attempt_no: 2, state: "pending_review", submitted_at: "t2" }])
    : table([{ application_id: "a2", revision_no: 1, submitted_at: "t2", superseded_at: null, snapshot: { secret: 1 } }]) };
  const h = await ownApplicationHistory({ ownerId: "u1" }, { client });
  assert.equal(h.attempts.length, 2);
  assert.equal(h.current.state, "pending_review");
  assert.equal(h.canWithdraw, true);
  assert.deepEqual(h.current.revisions, [{ revisionNo: 1, submittedAt: "t2", current: true }]);
  assert.ok(!JSON.stringify(h).includes("secret"));
});
