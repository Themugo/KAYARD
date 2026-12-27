// Typed, closed schemas for admin-managed public content (About, How it works, Footer).
// Everything is plain text: no HTML, no markup, no free-form URLs. Link targets come from an allow-list of internal destinations;
// social links must be https URLs on the platform's own domain list. Icons come from a closed key set. This is the single
// server-side validation authority; the admin form mirrors the limits only for convenience.
import { z } from "zod";

export const KINDS = Object.freeze(["about", "how_it_works", "footer", "partners", "auto_services"]);

export const ICON_KEYS = Object.freeze(["car", "search", "message", "plus", "landmark", "gavel", "shield", "clipboard", "user", "store", "wrench", "lock", "eye", "lifebuoy"]);

/** Internal destinations a content link may point to. Anything else is rejected. */
export const LINK_TARGETS = Object.freeze([
  "/?nav=marketplace", "/?nav=dealers", "/?nav=auctions", "/?nav=inspection-marketplace", "/?nav=kayardlive", "/?nav=escrow",
  "/?nav=financing", "/?nav=support", "/register", "/how-it-works", "/about", "/terms", "/privacy",
]);
export const LEGAL_TARGETS = Object.freeze(["/terms", "/privacy", "/?nav=support"]);

export const SOCIAL_HOSTS = Object.freeze({
  facebook: ["facebook.com", "www.facebook.com"],
  instagram: ["instagram.com", "www.instagram.com"],
  x: ["x.com", "twitter.com", "www.x.com", "www.twitter.com"],
  tiktok: ["tiktok.com", "www.tiktok.com"],
  youtube: ["youtube.com", "www.youtube.com", "youtu.be"],
  linkedin: ["linkedin.com", "www.linkedin.com"],
  whatsapp: ["wa.me", "api.whatsapp.com"],
});

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
/** Plain text only: trimmed, bounded, no angle brackets, no control characters, no script-style URLs. */
const text = (min, max) => z.string().trim().min(min).max(max)
  .refine((v) => !/[<>]/.test(v), "Markup characters are not allowed")
  .refine((v) => !CONTROL.test(v), "Control characters are not allowed")
  .refine((v) => !/(javascript|data|vbscript):/i.test(v), "Script-style links are not allowed");
const optionalText = (max) => z.string().trim().max(max)
  .refine((v) => !/[<>]/.test(v), "Markup characters are not allowed")
  .refine((v) => !CONTROL.test(v), "Control characters are not allowed")
  .refine((v) => !/(javascript|data|vbscript):/i.test(v), "Script-style links are not allowed");

const icon = z.enum(ICON_KEYS);
const target = z.enum(LINK_TARGETS);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);

const card = z.object({ icon, title: text(1, 80), body: text(1, 700) }).strict();

export const aboutSchema = z.object({
  eyebrow: text(1, 40), title: text(1, 100), intro: text(1, 400),
  brand: z.object({ heading: text(1, 80), body: text(1, 900) }).strict(),
  focus: z.object({ heading: text(1, 80), body: text(1, 900) }).strict(),
  mission: z.object({ heading: text(1, 80), body: text(1, 900) }).strict(),
  ecosystem: z.object({ heading: text(1, 100), intro: text(1, 300), items: z.array(card).min(1).max(8) }).strict(),
  trust: z.object({ heading: text(1, 120), items: z.array(card).min(1).max(6) }).strict(),
  primaryCta: z.object({ label: text(1, 40), target }).strict(),
  secondaryCta: z.object({ label: text(1, 40), target }).strict(),
}).strict();

const step = z.object({ icon, title: text(1, 90), body: text(1, 900), target: target.optional(), cta: text(1, 40).optional() }).strict()
  .refine((s) => (s.target === undefined) === (s.cta === undefined), "A step link needs both a target and a label");

export const howItWorksSchema = z.object({
  eyebrow: text(1, 40), title: text(1, 100), intro: text(1, 400),
  steps: z.array(step).min(1).max(12),
  goodToKnow: z.object({ heading: text(1, 60), before: text(1, 300), linkLabel: text(1, 40), linkTarget: target, after: optionalText(200) }).strict(),
}).strict();

const email = z.string().trim().max(120).refine((v) => v === "" || /^[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}$/.test(v), "Enter a valid email address");
const phone = z.string().trim().max(20).refine((v) => v === "" || /^\+?[0-9][0-9 ]{6,17}$/.test(v), "Enter digits with an optional leading +");

const socialLink = z.object({ platform: z.enum(Object.keys(SOCIAL_HOSTS)), url: z.string().trim().max(300), visible: z.boolean() }).strict()
  .superRefine((s, ctx) => {
    let u;
    try { u = new URL(s.url); } catch { ctx.addIssue({ code: "custom", message: "Enter a full https:// address", path: ["url"] }); return; }
    if (u.protocol !== "https:" || u.username || u.password) ctx.addIssue({ code: "custom", message: "Only plain https:// links are allowed", path: ["url"] });
    else if (!SOCIAL_HOSTS[s.platform].includes(u.hostname.toLowerCase())) ctx.addIssue({ code: "custom", message: `This is not a ${s.platform} address`, path: ["url"] });
  });

const footerLink = z.object({ id: slug, label: text(1, 40), target, visible: z.boolean() }).strict();
const legalLink = z.object({ id: slug, label: text(1, 40), target: z.enum(LEGAL_TARGETS), visible: z.boolean() }).strict();

export const footerSchema = z.object({
  description: optionalText(160),
  copyright: z.object({ text: text(1, 120), yearMode: z.enum(["current", "fixed"]), fixedYear: z.number().int().min(2000).max(2100).optional() }).strict()
    .refine((c) => c.yearMode !== "fixed" || c.fixedYear !== undefined, "Enter the year to show"),
  contact: z.object({ email, phone, address: optionalText(200), showEmail: z.boolean(), showPhone: z.boolean(), showAddress: z.boolean() }).strict()
    .refine((c) => !c.showEmail || c.email !== "", "Add an email address or hide it")
    .refine((c) => !c.showPhone || c.phone !== "", "Add a phone number or hide it")
    .refine((c) => !c.showAddress || c.address !== "", "Add an address or hide it"),
  social: z.array(socialLink).max(7).refine((a) => new Set(a.map((s) => s.platform)).size === a.length, "Each platform can appear once"),
  groups: z.array(z.object({ id: slug, label: text(1, 40), visible: z.boolean(), links: z.array(footerLink).max(10) }).strict()).max(5)
    .refine((g) => new Set(g.map((x) => x.id)).size === g.length, "Group ids must be unique"),
  legal: z.array(legalLink).max(6),
  appearance: z.object({ theme: z.enum(["default", "midnight"]) }).strict(),
}).strict().superRefine((f, ctx) => {
  // One destination, one link: the same target may not appear twice anywhere in the footer (no duplicate public links).
  const seen = new Map();
  const note = (target, path) => {
    if (seen.has(target)) ctx.addIssue({ code: "custom", path, message: `This destination is already linked at ${seen.get(target)}` });
    else seen.set(target, path.join("."));
  };
  f.groups.forEach((g, gi) => g.links.forEach((l, li) => note(l.target, ["groups", gi, "links", li, "target"])));
  f.legal.forEach((l, li) => note(l.target, ["legal", li, "target"]));
});

const partnerWebsite = z.string().trim().max(300).refine(v => {
  if (!v) return true;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) && /[a-z]{2,}$/i.test(u.hostname) &&
      !/\.(local|localhost|internal|test|invalid)$/i.test(u.hostname);
  } catch { return false; }
}, "Enter a public HTTPS website or leave blank");
const partner = z.object({
  id: z.string().uuid(), name: optionalText(100),
  logoUrl: z.string().regex(/^(?:|\/api\/public-content\/partners\/logo\/[a-f0-9]{64}\.(?:png|jpg|webp))$/),
  websiteUrl: partnerWebsite, altText: optionalText(150).optional(), description: optionalText(180).optional(), active: z.boolean().optional(), featured: z.boolean().optional(), order: z.number().int().min(0).max(999), published: z.boolean(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict().refine(p => !p.published || (!!p.name && !!p.logoUrl), "Published partners require a name and uploaded logo");
export const partnersSchema = z.object({
  enabled: z.boolean(), heading: text(1, 80), showDesktop: z.boolean(), showMobile: z.boolean(),
  partners: z.array(partner).max(24).refine(a => new Set(a.map(p => p.id)).size === a.length, "Partner identifiers must be unique"),
}).strict();
const autoServiceAsset = z.enum(['/auto-services/hero-inspection.webp','/auto-services/hero.webp','/auto-services/inspection.webp','/auto-services/garage.webp','/auto-services/provider.webp','/auto-services/roadside.webp']);
const autoServiceCard = z.object({title:text(1,60),description:text(1,180),image:autoServiceAsset}).strict();
const autoServiceGroup = z.object({heading:text(1,90),intro:text(1,180)}).strict();
export const autoServicesSchema = z.object({
  headline:text(1,72),subheadline:text(1,100),intro:text(1,180),heroImage:autoServiceAsset,heroPosition:z.enum(['center','right']),
  inspection:autoServiceGroup,garage:autoServiceGroup,
  cards:z.object({match:autoServiceCard,browse:autoServiceCard,garage:autoServiceCard,roadside:autoServiceCard}).strict(),
  showPartners:z.boolean(),showJourney:z.boolean(),
  journey:z.object({first:text(1,48),second:text(1,48),third:text(1,48),fourth:text(1,48),fifth:text(1,48)}).strict(),
}).strict();
const SCHEMAS = { auto_services: autoServicesSchema, about: aboutSchema, how_it_works: howItWorksSchema, footer: footerSchema, partners: partnersSchema };

/** Validate content for a kind. Never throws. Returns { ok: true, value } or { ok: false, errors: [{path, message}] }. */
export function validatePublicContent(kind, input) {
  const schema = SCHEMAS[kind];
  if (!schema) return { ok: false, errors: [{ path: "kind", message: "Unknown content kind" }] };
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, errors: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
}
