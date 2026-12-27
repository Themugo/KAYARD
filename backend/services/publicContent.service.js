// Admin-managed public content (About, How it works, Footer) with separate DRAFT and PUBLISHED copies.
// The public read path returns ONLY the published copy. Draft writes never touch it. Publishing validates again, copies the
// draft to published, appends an immutable revision row and invalidates the cache. Concurrency is compare-and-swap on draft_revision.
import { getSupabase } from "../utils/supabase.js";
import { auditAfterCommit } from "../utils/auditAfterCommit.js";
import { cacheGet, cacheSet, cacheDel } from "../utils/cache.js";
import { KINDS, validatePublicContent } from "../schemas/publicContent.schema.js";

import { validatePartnerLogos } from "./partnerLogo.service.js";

const db = () => getSupabase();
const fail = (status, code, message, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });
const cacheKey = (kind) => `public-content:${kind}`;
const TTL = 300;

export const assertKind = (kind) => { if (!KINDS.includes(kind)) throw fail(404, "CONTENT_KIND_UNKNOWN", "Unknown content kind."); };
const check = ({ data, error }, what) => {
  if (error) throw fail(500, "CONTENT_STORE_ERROR", `Could not ${what}.`, { cause: error.message });
  return data;
};
async function row(kind) {
  const rows = check(await db().from("public_content_documents").select("*").eq("kind", kind).limit(1), "read content");
  return rows?.[0] || null;
}
const statusOf = (r) => ({
  kind: r.kind,
  hasDraft: r.draft != null,
  draftRevision: r.draft_revision,
  isPublished: r.published != null,
  publishedRevision: r.published_revision ?? null,
  publishedAt: r.published_at ?? null,
  hasUnpublishedChanges: r.draft != null && (r.published == null || JSON.stringify(r.draft) !== JSON.stringify(r.published)),
  updatedAt: r.updated_at ?? null,
});

/** PUBLIC. Published copy only; null when nothing is published (the client then uses its built-in default). Never returns draft or actor ids. */
export async function getPublished(kind) {
  assertKind(kind);
  // Partner publicity is checked against the current published snapshot, never stale cached drafts.
  if (kind === "partners") {
    const content = (await row(kind))?.published ?? null;
    return content ? {...content, partners: content.enabled ? content.partners.filter(p=>p.published && p.active !== false).map(({id,name,logoUrl,websiteUrl,order,published,altText,description,featured})=>({id,name,logoUrl,websiteUrl,order,published,altText,description,featured})) : []} : null;
  }
  const hit = await cacheGet(cacheKey(kind));
  if (hit) return hit.content === undefined ? null : hit.content;
  const r = await row(kind);
  const content = r?.published ?? null;
  await cacheSet(cacheKey(kind), { content }, TTL);
  return content;
}

export async function getAdminView(kind) {
  assertKind(kind);
  const r = (await row(kind)) || { kind, draft: null, draft_revision: 0, published: null };
  return { ...statusOf(r), draft: r.draft ?? null, published: r.published ?? null };
}

async function appendRevision(kind, revision, action, content, actorId) {
  check(await db().from("public_content_revisions").insert({ kind, revision, action, content, actor_id: actorId ?? null }), "record the revision");
}

export async function saveDraft(kind, content, expectedRevision, actor) {
  assertKind(kind);
  const v = validatePublicContent(kind, content);
  if (!v.ok) throw fail(422, "CONTENT_INVALID", "The content is not valid.", { errors: v.errors });
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) throw fail(400, "REVISION_REQUIRED", "expectedRevision is required.");
  const next = expectedRevision + 1;
  const now = new Date().toISOString();
  if (kind === "partners") {
    await validatePartnerLogos(v.value);
    const previous = (await row(kind))?.draft?.partners || [];
    v.value.partners = v.value.partners.map(p => {
      const old = previous.find(o=>o.id===p.id);
      const same = old && ["name","logoUrl","websiteUrl","order","published","active","altText","description","featured"].every(k=>old[k]===p[k]);
      return {...p, createdAt: old?.createdAt || now, updatedAt: same ? old.updatedAt : now};
    });
  }
  const rows = check(await db().from("public_content_documents")
    .update({ draft: v.value, draft_revision: next, updated_at: now, updated_by: actor?.id ?? null })
    .eq("kind", kind).eq("draft_revision", expectedRevision).select("*"), "save the draft");
  if (!rows?.length) throw fail(409, "REVISION_CONFLICT", "Someone else changed this draft. Reload and try again.");
  await appendRevision(kind, next, "draft", v.value, actor?.id);
  await auditAfterCommit({ action: `Public content draft saved (${kind})`, admin: actor?.id, adminId: actor?.id, details: `kind=${kind} revision=${next}` });
  return { ...statusOf(rows[0]), draft: rows[0].draft, published: rows[0].published ?? null };
}

export async function publish(kind, actor, expectedRevision) {
  assertKind(kind);
  const r = await row(kind);
  if (!r || r.draft == null) throw fail(409, "NO_DRAFT", "Save a draft before publishing.");
  if ((kind === "partners" || kind === "auto_services") && expectedRevision !== r.draft_revision) throw fail(409, "REVISION_CONFLICT", "Reload the draft before publishing.");
  const v = validatePublicContent(kind, r.draft);
  if (!v.ok) throw fail(422, "CONTENT_INVALID", "The draft is not valid and was not published.", { errors: v.errors });
  if (kind === "partners") await validatePartnerLogos(v.value);
  const now = new Date().toISOString();
  const rows = check(await db().from("public_content_documents")
    .update({ published: v.value, published_revision: r.draft_revision, published_at: now, published_by: actor?.id ?? null, updated_at: now })
    .eq("kind", kind).eq("draft_revision", r.draft_revision).select("*"), "publish");
  if (!rows?.length) throw fail(409, "REVISION_CONFLICT", "The draft changed while publishing. Review and publish again.");
  await appendRevision(kind, r.draft_revision, "publish", v.value, actor?.id);
  await cacheDel(cacheKey(kind));
  await auditAfterCommit({ action: `Public content published (${kind})`, admin: actor?.id, adminId: actor?.id, details: `kind=${kind} revision=${r.draft_revision}` });
  return { ...statusOf(rows[0]), draft: rows[0].draft, published: rows[0].published };
}

export async function unpublish(kind, actor) {
  assertKind(kind);
  const r = await row(kind);
  if (!r || r.published == null) throw fail(409, "NOT_PUBLISHED", "Nothing is published.");
  const now = new Date().toISOString();
  const rows = check(await db().from("public_content_documents")
    .update({ published: null, published_revision: null, published_at: null, published_by: null, updated_at: now })
    .eq("kind", kind).select("*"), "unpublish");
  await appendRevision(kind, r.published_revision ?? r.draft_revision, "unpublish", r.published, actor?.id);
  await cacheDel(cacheKey(kind));
  await auditAfterCommit({ action: `Public content unpublished (${kind})`, admin: actor?.id, adminId: actor?.id, details: `kind=${kind}` });
  return { ...statusOf(rows[0]), draft: rows[0].draft ?? null, published: null };
}
