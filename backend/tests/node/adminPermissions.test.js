// E1 unit tests: governance permission registry + route guard. Pure (no database, no network). Run: node --test tests/node/adminPermissions.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { GOV_PERMISSIONS, GOV_PERMISSION_KEYS, hasAdminPermission, validateGovernanceInput } from "../../config/adminPermissions.js";
import { requireAdminPermission } from "../../middleware/requireAdminPermission.js";

const ROLES = ["user", "individual_seller", "dealer", "broker", "ghost_checker", "moderator", "ad_manager", "marketing", "escrow_officer", "technical_support", "hr", "accounts", "admin", "superadmin"];
const u = (role, extra = {}) => ({ id: `${role}-1`, role, ...extra });
const owner = u("superadmin", { effectiveRole: "webhoist" });

const call = (key, user, { method = "POST", body = {} } = {}) => {
  let status = 200, payload = null, nexted = false;
  const res = { status(c) { status = c; return this; }, json(p) { payload = p; return this; } };
  requireAdminPermission(key)({ user, method, body }, res, () => { nexted = true; });
  return { status, payload, nexted };
};

test("registry: every action has its own permission and every entry is well-formed", () => {
  const expected = ["registration.approve", "registration.reject", "registration.request_correction", "registration.reset", "account.suspend", "account.unsuspend", "account.ban", "account.ban_lift", "account.deactivate", "account.reactivate", "account.unlock", "account.deletion.request", "account.anonymise", "account.delete_permanent", "policy.manage", "permissions.grant", "permissions.revoke", "privileged.grant", "privileged.approve", "privileged.break_glass"];
  for (const k of expected) assert.ok(GOV_PERMISSIONS[k], `missing ${k}`);
  assert.equal(new Set(GOV_PERMISSION_KEYS).size, GOV_PERMISSION_KEYS.length);
  assert.ok(!GOV_PERMISSION_KEYS.includes("manage_users"), "no shared catch-all permission");
  for (const [k, e] of Object.entries(GOV_PERMISSIONS)) { assert.ok(e.label, k); assert.ok(Array.isArray(e.roles), k); }
  assert.ok(Object.isFrozen(GOV_PERMISSIONS));
});

test("role x permission matrix: only admin/superadmin roles ever qualify; hand-authored expectations", () => {
  const adminOnlyOrSuper = ["users.view", "account.history.view", "registration.approve", "registration.reject", "registration.request_correction", "registration.reset", "account.suspend", "account.unsuspend", "account.ban", "account.unlock", "account.deletion.request"];
  const superOnly = ["account.ban_lift", "account.deactivate", "account.reactivate", "account.anonymise", "account.delete_permanent", "permissions.grant", "permissions.revoke", "privileged.grant", "privileged.approve", "privileged.break_glass"];
  const ownerOnly = ["policy.manage"];
  let checked = 0;
  for (const role of ROLES) for (const k of GOV_PERMISSION_KEYS) {
    const want = (adminOnlyOrSuper.includes(k) && ["admin", "superadmin"].includes(role)) || (superOnly.includes(k) && role === "superadmin");
    assert.equal(hasAdminPermission(u(role), k), want, `${role} x ${k}`); checked++;
  }
  for (const k of ownerOnly) for (const role of ROLES) assert.equal(hasAdminPermission(u(role), k), false, `${role} must not hold ${k}`);
  assert.equal(adminOnlyOrSuper.length + superOnly.length + ownerOnly.length, GOV_PERMISSION_KEYS.length, "matrix covers every key");
  assert.equal(checked, ROLES.length * GOV_PERMISSION_KEYS.length);
});

test("platform owner passes every check; policy.manage is owner-only", () => {
  for (const k of GOV_PERMISSION_KEYS) assert.equal(hasAdminPermission(owner, k), true, k);
  assert.equal(hasAdminPermission(u("superadmin"), "policy.manage"), false);
});

test("revocation is honoured; individual GRANTS never confer governance powers", () => {
  assert.equal(hasAdminPermission(u("admin", { revokedPermissions: ["account.ban"] }), "account.ban"), false);
  assert.equal(hasAdminPermission(u("moderator", { grantedPermissions: ["account.ban", "registration.reset", "privileged.grant"] }), "account.ban"), false);
  assert.equal(hasAdminPermission(u("admin", { grantedPermissions: ["account.deactivate"] }), "account.deactivate"), false);
});

test("banned, deactivated or restricted staff hold no governance permission", () => {
  for (const extra of [{ isBanned: true }, { deactivatedAt: new Date() }, { accessState: "suspended" }, { accessState: "banned" }]) {
    assert.equal(hasAdminPermission(u("superadmin", extra), "account.suspend"), false, JSON.stringify(extra));
  }
  assert.equal(hasAdminPermission(null, "account.suspend"), false);
  assert.equal(hasAdminPermission(u("admin"), "account.does_not_exist"), false);
});

test("guard: 401 without a user, 403 for the wrong role, next() for the right one", () => {
  assert.equal(call("account.ban", null).status, 401);
  const denied = call("account.ban", u("moderator"), { body: { reason: "long enough reason", evidenceRef: "CASE-1", confirm: true } });
  assert.equal(denied.status, 403); assert.equal(denied.payload.code, "ADMIN_PERMISSION_DENIED"); assert.equal(denied.nexted, false);
  const ok = call("account.ban", u("admin"), { body: { reason: "long enough reason", evidenceRef: "CASE-1", confirm: true } });
  assert.equal(ok.nexted, true);
});

test("guard: permission is checked BEFORE input validation (no information leak to unauthorised callers)", () => {
  assert.equal(call("account.ban", u("user"), { body: {} }).status, 403);
});

test("guard: mandatory reason, evidence, confirmation and second confirmation are enforced server-side", () => {
  assert.equal(call("registration.reject", u("admin"), { body: { reason: "short" } }).payload.code, "REASON_REQUIRED");
  assert.equal(call("account.ban", u("admin"), { body: { reason: "long enough reason", confirm: true } }).payload.code, "EVIDENCE_REQUIRED");
  assert.equal(call("account.ban", u("admin"), { body: { reason: "long enough reason", evidenceRef: "CASE-1" } }).payload.code, "CONFIRMATION_REQUIRED");
  assert.equal(call("registration.reset", u("admin"), { body: { reason: "long enough reason" } }).payload.code, "CONFIRMATION_REQUIRED");
  assert.equal(call("account.delete_permanent", u("superadmin"), { body: { reason: "long enough reason", confirm: true } }).payload.code, "SECOND_CONFIRMATION_REQUIRED");
  assert.equal(call("account.delete_permanent", u("superadmin"), { body: { reason: "long enough reason", confirm: true, confirmPermanent: true } }).nexted, true);
});

test("guard: GET requests are not subject to reason/confirmation, but still need the permission", () => {
  assert.equal(call("users.view", u("admin"), { method: "GET" }).nexted, true);
  assert.equal(call("users.view", u("hr"), { method: "GET" }).status, 403);
});

test("guard: unknown permission key fails at route-definition time, not at request time", () => {
  assert.throws(() => requireAdminPermission("account.nonexistent"), /unknown governance permission/);
});

test("second-approver / re-auth actions are flagged in the registry (flow lands in E5; E1 never lets one actor self-approve)", () => {
  for (const k of ["account.ban_lift", "privileged.grant"]) assert.equal(GOV_PERMISSIONS[k].secondApprover, true, k);
  for (const k of ["privileged.grant", "privileged.approve", "privileged.break_glass"]) assert.equal(GOV_PERMISSIONS[k].reauth, true, k);
  assert.equal(GOV_PERMISSIONS["privileged.break_glass"].retrospectiveReview, true);
  assert.equal(validateGovernanceInput("account.ban", { reason: "x".repeat(12), evidenceRef: "REF-1", confirm: true }), null);
});
