// CORE PLATFORM: read-only administrative visibility of businesses (ownership, membership, status) and a superadmin governance overview.
// Every figure is counted from the authoritative tables; nothing is estimated. It changes nothing: actions live on the audited endpoints.
import { getSupabase } from "../utils/supabase.js";
import { getOnboardingPolicy } from "./onboardingPolicy.service.js";

const sb = () => getSupabase();
const must = ({ data, error }) => { if (error) throw error; return data || []; };
const head = async (q) => { const { count, error } = await q; if (error) throw error; return count || 0; };
const LIMIT = 500;
const KINDS = ["dealer", "inspection_company", "garage_business"];

export async function listBusinesses({ kind, status, q, page = 1, limit = 20 }) {
  if (kind && kind !== "all" && !KINDS.includes(kind)) throw Object.assign(new Error("Unsupported business type."), { statusCode: 400 });
  const rows = [];
  if (!kind || kind === "all" || kind === "dealer") {
    const users = must(await sb().from("users").select("id,name,email,phone,status,business_name,location,created_at").eq("role", "dealer").order("created_at", { ascending: false }).limit(LIMIT));
    const ids = users.map((u) => u.id);
    const teams = ids.length ? must(await sb().from("dealer_teams").select("dealer,status").in("dealer", ids).in("status", ["active", "invited"])) : [];
    const verifs = ids.length ? must(await sb().from("dealer_verifications").select("user,verification_status").in("user", ids)) : [];
    const staff = {}; for (const t of teams) staff[t.dealer] = (staff[t.dealer] || 0) + 1;
    const vstat = Object.fromEntries(verifs.map((v) => [v.user, v.verification_status]));
    for (const u of users) rows.push({ kind: "dealer", id: u.id, businessName: u.business_name || u.name, ownerName: u.name, ownerEmail: u.email, status: vstat[u.id] || (u.status === "suspended" ? "suspended" : "registered"), location: u.location, staffCount: staff[u.id] || 0, createdAt: u.created_at, transferable: false });
  }
  if (!kind || kind === "all" || kind !== "dealer") {
    let pq = sb().from("inspection_providers").select("id,user_id,company_name,business_type,status,lifecycle_stage,town,created_at").order("created_at", { ascending: false }).limit(LIMIT);
    if (kind && kind !== "all") pq = pq.eq("business_type", kind);
    const provs = must(await pq);
    const owners = provs.length ? must(await sb().from("users").select("id,name,email").in("id", provs.map((p) => p.user_id))) : [];
    const staffRows = provs.length ? must(await sb().from("inspection_staff").select("provider_id,affiliation_status").in("provider_id", provs.map((p) => p.id)).in("affiliation_status", ["pending", "confirmed"])) : [];
    const open = provs.length ? must(await sb().from("business_ownership_transfers").select("business_id").in("business_id", provs.map((p) => p.id)).eq("status", "pending").gt("expires_at", new Date().toISOString())) : [];
    const om = Object.fromEntries(owners.map((o) => [o.id, o])); const sc = {}; for (const s of staffRows) sc[s.provider_id] = (sc[s.provider_id] || 0) + 1;
    const openSet = new Set(open.map((o) => o.business_id));
    for (const p of provs) rows.push({ kind: p.business_type, id: p.id, businessName: p.company_name, ownerName: om[p.user_id]?.name || null, ownerEmail: om[p.user_id]?.email || null, status: String(p.lifecycle_stage || p.status || "").toLowerCase(), location: p.town, staffCount: sc[p.id] || 0, createdAt: p.created_at, transferable: true, transferPending: openSet.has(p.id) });
  }
  const needle = String(q || "").trim().toLowerCase();
  let out = rows.filter((r) => (!status || status === "all" || r.status === status) && (!needle || [r.businessName, r.ownerName, r.ownerEmail].some((v) => String(v || "").toLowerCase().includes(needle))));
  out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const p = Math.max(1, Number(page) || 1), l = Math.min(100, Math.max(1, Number(limit) || 20));
  const byKind = Object.fromEntries(KINDS.map((k) => [k, rows.filter((r) => r.kind === k).length]));
  return { items: out.slice((p - 1) * l, p * l), byKind, pagination: { page: p, limit: l, total: out.length, pages: Math.ceil(out.length / l) } };
}

export async function getBusiness(kind, id) {
  if (!KINDS.includes(kind)) throw Object.assign(new Error("Unsupported business type."), { statusCode: 400 });
  if (kind === "dealer") {
    const u = must(await sb().from("users").select("id,name,email,phone,status,business_name,location,created_at").eq("id", id).eq("role", "dealer"))[0];
    if (!u) throw Object.assign(new Error("Business not found."), { statusCode: 404 });
    const team = must(await sb().from("dealer_teams").select("member,role,status,invite_email,created_at").eq("dealer", id).order("created_at", { ascending: false }));
    const users = team.length ? must(await sb().from("users").select("id,name,email").in("id", team.map((t) => t.member).filter(Boolean))) : [];
    const um = Object.fromEntries(users.map((x) => [x.id, x]));
    const history = must(await sb().from("audit_logs").select("action,actor_name,actor_role,created_at").eq("entity_id", id).order("created_at", { ascending: false }).limit(30));
    return { kind, id, businessName: u.business_name || u.name, owner: { name: u.name, email: u.email, phone: u.phone }, status: u.status, location: u.location, createdAt: u.created_at, members: team.map((t) => ({ name: um[t.member]?.name || null, email: um[t.member]?.email || t.invite_email || null, role: t.role, status: t.status })), transfers: [], history: history.map((h) => ({ at: h.created_at, action: h.action, actor: h.actor_name, actorRole: h.actor_role })), ownershipNote: "A dealer business is its own account; ownership transfer is not available for dealers (see owner decision DEC-B2)." };
  }
  const p = must(await sb().from("inspection_providers").select("id,user_id,company_name,business_type,status,lifecycle_stage,town,created_at").eq("id", id).eq("business_type", kind))[0];
  if (!p) throw Object.assign(new Error("Business not found."), { statusCode: 404 });
  const [owner] = must(await sb().from("users").select("id,name,email,phone").eq("id", p.user_id));
  const staff = must(await sb().from("inspection_staff").select("user_id,access_role,affiliation_status,first_name,last_name").eq("provider_id", id));
  const transfers = must(await sb().from("business_ownership_transfers").select("id,status,from_user,to_user,initiated_at,expires_at,completed_at").eq("business_id", id).order("initiated_at", { ascending: false }).limit(20));
  const tu = [...new Set(transfers.flatMap((t) => [t.from_user, t.to_user]))];
  const tun = tu.length ? must(await sb().from("users").select("id,name,email").in("id", tu)) : [];
  const nm = Object.fromEntries(tun.map((x) => [x.id, x.email]));
  const history = must(await sb().from("audit_logs").select("action,actor_name,actor_role,created_at").eq("entity_id", id).order("created_at", { ascending: false }).limit(30));
  return { kind, id, businessName: p.company_name, owner: owner ? { name: owner.name, email: owner.email, phone: owner.phone } : null, status: String(p.lifecycle_stage || p.status || "").toLowerCase(), location: p.town, createdAt: p.created_at,
    members: staff.map((s) => ({ name: [s.first_name, s.last_name].filter(Boolean).join(" ") || null, role: s.access_role, status: s.affiliation_status })),
    transfers: transfers.map((t) => ({ id: t.id, status: t.status === "pending" && new Date(t.expires_at) <= new Date() ? "expired" : t.status, from: nm[t.from_user] || null, to: nm[t.to_user] || null, initiatedAt: t.initiated_at, completedAt: t.completed_at })),
    history: history.map((h) => ({ at: h.created_at, action: h.action, actor: h.actor_name, actorRole: h.actor_role })), ownershipNote: null };
}

export async function governanceOverview() {
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const [superadmins, admins, suspendedAccounts, pendingDealers, openTransfers, completed30, recent, policy] = await Promise.all([
    head(sb().from("users").select("id", { count: "exact", head: true }).eq("role", "superadmin").eq("status", "approved")),
    head(sb().from("users").select("id", { count: "exact", head: true }).eq("role", "admin").eq("status", "approved")),
    head(sb().from("users").select("id", { count: "exact", head: true }).eq("status", "suspended")),
    head(sb().from("dealer_verifications").select("id", { count: "exact", head: true }).eq("verification_status", "pending")),
    head(sb().from("business_ownership_transfers").select("id", { count: "exact", head: true }).eq("status", "pending").gt("expires_at", new Date().toISOString())),
    head(sb().from("business_ownership_transfers").select("id", { count: "exact", head: true }).eq("status", "completed").gte("completed_at", since30)),
    sb().from("audit_logs").select("action,actor_name,actor_role,entity_type,created_at").order("created_at", { ascending: false }).limit(20).then(must),
    getOnboardingPolicy(),
  ]);
  return {
    privilegedAccess: { activeSuperadmins: superadmins, activeAdmins: admins, lastSuperadminProtected: superadmins <= 1, note: superadmins <= 1 ? "Only one active superadmin: they cannot be suspended or demoted until another is active." : null },
    enforcement: { suspendedAccounts },
    onboardingAuthority: { dealerDecisionAuthority: policy?.dealerDecisionAuthority || "owner_only", policySource: policy?.source || "default", pendingDealerApplications: pendingDealers },
    ownershipTransfers: { open: openTransfers, completedLast30Days: completed30 },
    recentActivity: recent.map((r) => ({ at: r.created_at, action: r.action, actor: r.actor_name, actorRole: r.actor_role, target: r.entity_type })),
    generatedAt: new Date().toISOString(),
  };
}

// ── Superadmin governance: privileged roster, governance audit history, security signals (read-only, real tables) ──
const SAFE_TEXT = /[^\w .:@-]/g;
const DETAIL_KEYS = ["outcome", "targetUserId", "targetRole", "businessId", "kind", "from", "to", "status", "decision", "reason"];
const GOVERNANCE_ACTIONS = ["verification_%", "ownership_transfer_%", "dealer_suspend%", "dealer_reinstate%", "User ban%", "User unban%", "%role%", "%settings%", "%staff%", "%permission%", "%policy%", "%superadmin%", "%governance%"];

export async function privilegedAccounts() {
  const rows = must(await sb().from("users").select("id,name,email,role,status,is_banned,last_active,created_at").in("role", ["admin", "superadmin"]).order("role", { ascending: false }).order("created_at", { ascending: true }).limit(LIMIT));
  return rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, status: u.is_banned ? "banned" : u.status, lastActive: u.last_active || null, createdAt: u.created_at }));
}

export async function governanceAudit({ q, actor, category = "governance", from, to, page = 1, limit = 25 } = {}) {
  const lim = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100), pg = Math.max(parseInt(page, 10) || 1, 1);
  if (!["governance", "all"].includes(category)) throw Object.assign(new Error("Unsupported category."), { statusCode: 400 });
  let qb = sb().from("audit_logs").select("id,actor_id,actor_name,actor_role,action,entity_type,entity_id,details,created_at", { count: "exact" }).order("created_at", { ascending: false }).range((pg - 1) * lim, pg * lim - 1);
  if (category === "governance") qb = qb.or(GOVERNANCE_ACTIONS.map((a) => `action.ilike.${a}`).join(","));
  if (q) { const s = String(q).replace(SAFE_TEXT, "").slice(0, 60); if (s) qb = qb.ilike("action", `%${s}%`); }
  if (actor) { if (!/^[0-9a-f-]{36}$/i.test(String(actor))) throw Object.assign(new Error("Invalid actor."), { statusCode: 400 }); qb = qb.eq("actor_id", actor); }
  for (const [v, op] of [[from, "gte"], [to, "lte"]]) if (v) { const d = new Date(v); if (Number.isNaN(d.getTime())) throw Object.assign(new Error("Invalid date."), { statusCode: 400 }); qb = qb[op]("created_at", d.toISOString()); }
  const { data, error, count } = await qb; if (error) throw error;
  const items = (data || []).map((r) => ({ id: r.id, at: r.created_at, action: r.action, actorId: r.actor_id, actorName: r.actor_name, actorRole: r.actor_role, entityType: r.entity_type, entityId: r.entity_id, details: Object.fromEntries(DETAIL_KEYS.filter((k) => r.details && r.details[k] != null).map((k) => [k, r.details[k]])) }));
  return { items, total: count || 0, page: pg, limit: lim };
}

export async function securitySignals(days = 7) {
  const d = Math.min(Math.max(parseInt(days, 10) || 7, 1), 90), since = new Date(Date.now() - d * 86400000).toISOString();
  const refused = must(await sb().from("audit_logs").select("action").gte("created_at", since).or("action.ilike.%refused%,action.ilike.%failed%,action.ilike.%denied%,action.ilike.%blocked%").limit(5000));
  const by = {}; for (const r of refused) by[r.action] = (by[r.action] || 0) + 1;
  const [bannedNow, bansInWindow, suspendedDealers] = await Promise.all([
    head(sb().from("users").select("id", { count: "exact", head: true }).eq("is_banned", true)),
    head(sb().from("audit_logs").select("id", { count: "exact", head: true }).eq("action", "User banned").gte("created_at", since)),
    head(sb().from("users").select("id", { count: "exact", head: true }).eq("role", "dealer").eq("status", "suspended")),
  ]);
  return { windowDays: d, since, refusedActions: Object.entries(by).map(([action, count]) => ({ action, count })).sort((a, b) => b.count - a.count).slice(0, 15), bannedAccounts: bannedNow, bansInWindow, suspendedDealers, generatedAt: new Date().toISOString() };
}
