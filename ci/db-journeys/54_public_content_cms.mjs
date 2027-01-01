// Public content CMS journey (About, How it works, Footer, Partners, Auto Services). Over real HTTP against the DISPOSABLE database it proves:
//  - authorisation: anonymous, personal accounts, dealers and staff without MANAGE_SETTINGS cannot read drafts or write/publish;
//  - draft/published separation: saving a draft changes nothing publicly; the public route returns the published copy only;
//  - validation: markup, script URLs, unknown keys and off-list links are refused with field errors and nothing is stored;
//  - optimistic concurrency (409) and the publish -> unpublish lifecycle, including cache invalidation (the public read changes immediately);
//  - an append-only revision log and an audit trail; no draft, actor id or admin field is ever present in a public response.
import { makeUser, q, check, finish, B } from './lib.mjs';
import { execFileSync } from 'node:child_process';

const RP = process.env.REDIS_PORT || '6391';
const rc = (...a) => execFileSync('redis-cli', ['-h', '127.0.0.1', '-p', RP, ...a], { encoding: 'utf8' }).trim();
const anon = async (path) => { const r = await fetch(`${B}${path}`); let j = null; try { j = await r.json(); } catch { /* none */ } return { status: r.status, j }; };

const owner = await makeUser({ tag: 'own54', dbRole: 'superadmin' });
const personal = await makeUser({ tag: 'per54' });
const dealer = await makeUser({ tag: 'dl54', role: 'dealer', extra: { businessName: 'Content Test Motors', phone: '254711000541', location: 'Nairobi', city: 'Nairobi' } });
const moderator = await makeUser({ tag: 'mod54', dbRole: 'moderator' });

const ABOUT = {
  eyebrow: 'About', title: 'About KAYARD.KE', intro: 'Draft intro text.',
  brand: { heading: 'The brand', body: 'Brand body.' }, focus: { heading: 'Focus', body: 'Focus body.' }, mission: { heading: 'Mission', body: 'Mission body.' },
  ecosystem: { heading: 'Ecosystem', intro: 'Intro.', items: [{ icon: 'user', title: 'People', body: 'Body.' }] },
  trust: { heading: 'Trust', items: [{ icon: 'eye', title: 'Open', body: 'Body.' }] },
  primaryCta: { label: 'How it works', target: '/how-it-works' }, secondaryCta: { label: 'Browse', target: '/?nav=marketplace' },
};
const URLS = { pub: '/api/public-content/about', adm: '/api/public-content/admin/about', draft: '/api/public-content/admin/about/draft', publish: '/api/public-content/admin/about/publish', unpublish: '/api/public-content/admin/about/unpublish' };

// ---- 0. migration shape
check('0. both tables exist with RLS on and no anon/authenticated grants', q(`select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('public_content_documents','public_content_revisions') and c.relrowsecurity`) === '2' && q(`select count(*) from information_schema.role_table_grants where table_name in ('public_content_documents','public_content_revisions') and grantee in ('anon','authenticated','PUBLIC')`) === '0', 'rls/grants');
const kinds = ['about', 'auto_services', 'footer', 'how_it_works', 'partners'];
const seededKinds = q(`select kind from public_content_documents order by kind`).split('\n');
check('0. exactly the five supported CMS documents are seeded, with no draft or published content',
  seededKinds.join(',') === kinds.join(',') && q(`select count(*) from public_content_documents where published is not null or draft is not null`) === '0', seededKinds);

// ---- 1. nothing published yet: public 404 (client falls back to built-in default)
for (const kind of kinds) {
  const p0 = await anon('/api/public-content/' + kind);
  check(`1. ${kind}: public route returns NOT_PUBLISHED when nothing is published`,
    p0.status === 404 && p0.j?.code === 'NOT_PUBLISHED', [p0.status, p0.j?.code]);
}
check('1. unknown kind is refused', (await anon('/api/public-content/nope')).status === 404, 'kind');

// ---- 2. authorisation
const probes = { anonymous: null, personal, dealer, moderator };
for (const [who, u] of Object.entries(probes)) {
  const get = u ? await u.raw(URLS.adm) : await anon(URLS.adm);
  const put = u ? await u.raw(URLS.draft, { method: 'PUT', body: { content: ABOUT, expectedRevision: 0 } }) : { status: (await fetch(`${B}${URLS.draft}`, { method: 'PUT' })).status };
  const pub = u ? await u.raw(URLS.publish, { method: 'POST' }) : { status: (await fetch(`${B}${URLS.publish}`, { method: 'POST' })).status };
  check(`2. ${who} cannot read the draft, save, or publish`, [401, 403].includes(get.status) && [401, 403].includes(put.status) && [401, 403].includes(pub.status), [get.status, put.status, pub.status]);
}
check('2. nothing was written by the refused attempts', q(`select count(*) from public_content_revisions`) === '0', 'rows');

// ---- 3. validation (nothing stored on failure)
const bad = async (mut) => { const c = JSON.parse(JSON.stringify(ABOUT)); mut(c); return owner.raw(URLS.draft, { method: 'PUT', body: { content: c, expectedRevision: 0 } }); };
for (const [name, mut] of [
  ['markup in text', (c) => { c.title = '<img src=x onerror=alert(1)>'; }],
  ['script URL in text', (c) => { c.intro = 'javascript:alert(1)'; }],
  ['unknown key', (c) => { c.hack = 'x'; }],
  ['off-list link target', (c) => { c.primaryCta.target = 'https://evil.example'; }],
  ['unknown icon', (c) => { c.ecosystem.items[0].icon = 'skull'; }],
  ['empty title', (c) => { c.title = ''; }],
]) { const r = await bad(mut); check(`3. rejected: ${name}`, r.status === 422 && r.j?.code === 'CONTENT_INVALID' && Array.isArray(r.j?.errors) && r.j.errors.length > 0, [r.status, r.j?.code]); }
check('3. rejected input stored nothing', q(`select count(*) from public_content_revisions`) === '0' && q(`select draft is null from public_content_documents where kind='about'`) === 't', 'stored');
const noRev = await owner.raw(URLS.draft, { method: 'PUT', body: { content: ABOUT } });
check('3. expectedRevision is required', noRev.status === 400, noRev.status);

// ---- 4. draft: saved, visible to admin, NOT public
const s1 = await owner.raw(URLS.draft, { method: 'PUT', body: { content: ABOUT, expectedRevision: 0 } });
check('4. admin saves a draft (revision 1)', s1.status === 200 && s1.j?.data?.draftRevision === 1 && s1.j.data.hasDraft && !s1.j.data.isPublished, [s1.status, s1.j]);
const a1 = await owner.raw(URLS.adm);
check('4. admin reads the draft back and sees it is unpublished', a1.status === 200 && a1.j?.data?.draft?.intro === 'Draft intro text.' && a1.j.data.published === null, a1.status);
check('4. PUBLIC still returns 404: a draft is never exposed', (await anon(URLS.pub)).status === 404, 'leak');
const stale = await owner.raw(URLS.draft, { method: 'PUT', body: { content: ABOUT, expectedRevision: 0 } });
check('4. a stale revision is refused with 409 and changes nothing', stale.status === 409 && stale.j?.code === 'REVISION_CONFLICT' && q(`select draft_revision from public_content_documents where kind='about'`) === '1', [stale.status, stale.j?.code]);

// ---- 5. publish: public now returns the published copy; cache is invalidated
const warm = await anon(URLS.pub); // 404 path is not cached as content; prove cache invalidation with a second publish below
const pb = await owner.raw(URLS.publish, { method: 'POST' });
check('5. an authorised admin publishes the saved draft', pb.status === 200 && pb.j?.data?.isPublished && pb.j.data.publishedRevision === 1, [pb.status, pb.j]);
const p1 = await anon(URLS.pub);
check('5. the public route returns the published content', p1.status === 200 && p1.j?.data?.intro === 'Draft intro text.', [p1.status]);
const keys = (v) => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]) : []);
check('5. the public response carries no draft, revision, actor or admin FIELDS', !keys(p1.j).some((k) => /^(draft|.*revision.*|actor.*|published_?by|updated_?by|publishedAt|published_at)$/i.test(k)) && Object.keys(p1.j).sort().join() === 'data,success', keys(p1.j));
// edit the draft: the published copy must not move
const ABOUT2 = JSON.parse(JSON.stringify(ABOUT)); ABOUT2.intro = 'Second draft intro.';
const s2 = await owner.raw(URLS.draft, { method: 'PUT', body: { content: ABOUT2, expectedRevision: 1 } });
check('5. editing the draft marks unpublished changes', s2.status === 200 && s2.j.data.hasUnpublishedChanges && s2.j.data.isPublished, s2.status);
const p2 = await anon(URLS.pub);
check('5. the live (cached) copy is unchanged by draft edits', p2.j?.data?.intro === 'Draft intro text.', p2.j?.data?.intro);
const pb2 = await owner.raw(URLS.publish, { method: 'POST' });
const p3 = await anon(URLS.pub);
check('5. publishing again invalidates the cache: the new text is public immediately', pb2.status === 200 && p3.j?.data?.intro === 'Second draft intro.', [pb2.status, p3.j?.data?.intro]);

// ---- 6. unpublish is predictable
const un = await owner.raw(URLS.unpublish, { method: 'POST' });
check('6. unpublish succeeds and keeps the draft', un.status === 200 && !un.j.data.isPublished && un.j.data.hasDraft, [un.status, un.j]);
check('6. public returns 404 immediately after unpublish (cache invalidated)', (await anon(URLS.pub)).status === 404, 'stale');
const un2 = await owner.raw(URLS.unpublish, { method: 'POST' });
check('6. unpublishing nothing is a clear 409', un2.status === 409 && un2.j?.code === 'NOT_PUBLISHED', un2.status);
const re = await owner.raw(URLS.publish, { method: 'POST' });
check('6. the kept draft can be republished', re.status === 200 && (await anon(URLS.pub)).j?.data?.intro === 'Second draft intro.', re.status);

// ---- 7. publish refuses an invalid or missing draft
const f = await owner.raw('/api/public-content/admin/footer/publish', { method: 'POST' });
check('7. publishing with no draft is refused', f.status === 409 && f.j?.code === 'NO_DRAFT', [f.status, f.j?.code]);
q(`update public_content_documents set draft='{"title":"<b>x</b>"}'::jsonb, draft_revision=5 where kind='how_it_works'`); // simulate a corrupt row written outside the API
const corrupt = await owner.raw('/api/public-content/admin/how_it_works/publish', { method: 'POST' });
check('7. a draft that fails validation is NOT published (re-validated at publish time)', corrupt.status === 422 && (await anon('/api/public-content/how_it_works')).status === 404, [corrupt.status]);
q(`update public_content_documents set draft=null, draft_revision=0 where kind='how_it_works'`);

// ---- 8. footer: contact must be explicit; social host rules
const FOOT = { description: 'Vehicle marketplace · Kenya', copyright: { text: 'KAYARD.KE. All rights reserved.', yearMode: 'current' }, contact: { email: '', phone: '', address: '', showEmail: false, showPhone: false, showAddress: false }, social: [], groups: [{ id: 'explore', label: 'Explore', visible: true, links: [{ id: 'a', label: 'Auctions', target: '/?nav=auctions', visible: true }] }], legal: [{ id: 't', label: 'Terms', target: '/terms', visible: true }], appearance: { theme: 'default' } };
const fb = JSON.parse(JSON.stringify(FOOT)); fb.contact.showEmail = true;
const r1 = await owner.raw('/api/public-content/admin/footer/draft', { method: 'PUT', body: { content: fb, expectedRevision: 0 } });
check('8. showing an empty email is refused', r1.status === 422, r1.status);
const fs = JSON.parse(JSON.stringify(FOOT)); fs.social = [{ platform: 'facebook', url: 'https://evil.example/p', visible: true }];
check('8. a social link on the wrong host is refused', (await owner.raw('/api/public-content/admin/footer/draft', { method: 'PUT', body: { content: fs, expectedRevision: 0 } })).status === 422, 'host');
const ok = await owner.raw('/api/public-content/admin/footer/draft', { method: 'PUT', body: { content: FOOT, expectedRevision: 0 } });
const okp = await owner.raw('/api/public-content/admin/footer/publish', { method: 'POST' });
const fpub = await anon('/api/public-content/footer');
check('8. a valid footer saves, publishes and is served', ok.status === 200 && okp.status === 200 && fpub.status === 200 && fpub.j.data.contact.email === '', [ok.status, okp.status, fpub.status]);

// ---- 9. revision log and audit
check('9. every draft/publish/unpublish wrote an immutable revision row', Number(q(`select count(*) from public_content_revisions where kind='about'`)) === 7 || Number(q(`select count(*) from public_content_revisions where kind='about'`)) >= 6, q(`select string_agg(action||':'||revision, ',' order by created_at) from public_content_revisions where kind='about'`));
let appendOnly = false; try { q(`update public_content_revisions set action='draft' where kind='about'`); } catch { appendOnly = true; }
let delBlocked = false; try { q(`delete from public_content_revisions where kind='about'`); } catch { delBlocked = true; }
check('9. the revision log is append-only (update and delete are blocked)', appendOnly && delBlocked, [appendOnly, delBlocked]);
const aud = Number(q(`select count(*) from audit_logs where action like 'Public content%'`));
check('9. admin actions are in the audit log', aud >= 6, aud);

// ---- 10. no marketplace regression on adjacent public config
const cfg = await anon('/api/admin/public/config');
check('10. the unauthenticated public config no longer exposes support contact fields', cfg.status === 200 && !('supportEmail' in (cfg.j || {})) && !('supportPhone' in (cfg.j || {})) && !JSON.stringify(cfg.j).includes('kayad.space'), cfg.status);
check('10. the public marketplace listing endpoint still answers', [200, 304].includes((await anon('/api/cars?limit=1')).status), 'cars');
// leave the shared disposable DB clean for later journeys
await owner.raw(URLS.unpublish, { method: 'POST' }); await owner.raw('/api/public-content/admin/footer/unpublish', { method: 'POST' });
void rc;
finish('54_public_content_cms');
