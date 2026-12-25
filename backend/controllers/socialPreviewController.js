// Link-preview HTML for social crawlers (WhatsApp, Facebook, X, LinkedIn, Telegram, Slack, Discord).
// The SPA cannot serve per-vehicle Open Graph tags (crawlers do not run JavaScript), so Vercel rewrites ONLY those user agents
// from /cars/:id to GET /og/cars/:id. Humans and search engines never reach this route.
// Public data only: title/price/first image of an AVAILABLE, non-deleted listing. Anything else gets the generic site card.
import { isPublicListing } from "../middleware/publicListingVisibility.js";
import { evaluateEligibilityBatch } from "../services/privateSellerAuctionEligibility.service.js";
import { findById } from "../db/index.js";

const ORIGIN = "https://www.kayard.co.ke";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kes = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? `KES ${Math.round(Number(n)).toLocaleString("en-KE")}` : "");

export function renderPreview({ id, title, description, image }) {
  const url = `${ORIGIN}/cars/${id}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="KAYARD.KE"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(image)}">
</head><body><h1>${esc(title)}</h1><p>${esc(description)}</p><p><a href="${esc(url)}">View on KAYARD.KE</a></p></body></html>`;
}

export async function getVehicleSocialPreview(req, res) {
  const id = String(req.params.id || "");
  res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" });
  const generic = { id: UUID_RE.test(id) ? id : "", title: "KAYARD.KE | Cars for Sale in Kenya", description: "Browse verified cars, dealers and auctions on KAYARD.KE.", image: `${ORIGIN}/opengraph.jpg` };
  if (!UUID_RE.test(id)) return res.status(404).send(renderPreview({ ...generic, id: "" }));
  let car;
  try { car = await findById("cars", id, "id,title,brand,model,year,price,mileage,transmission,city,status,deletedAt,images,auctionStatus"); } catch {
    // Database/PostgREST error: tell the crawler to retry (never cache a false "not found").
    res.set({ "Cache-Control": "no-store" });
    return res.status(503).send(renderPreview(generic));
  }
  if (!car) return res.status(404).send(renderPreview(generic));
  if (!isPublicListing(car)) return res.status(404).send(renderPreview(generic));
  if (car.auctionStatus === "live") {
    try {
      const verdicts = await evaluateEligibilityBatch([id]);
      if (verdicts.get(id)?.eligible !== true) return res.status(404).send(renderPreview(generic));
    } catch {
      res.set("Cache-Control", "no-store");
      return res.status(503).send(renderPreview(generic));
    }
  }
  const name = [car.year, car.brand, car.model].filter(Boolean).join(" ") || car.title || "Vehicle";
  const first = Array.isArray(car.images) ? car.images.map((i) => (typeof i === "string" ? i : i?.url)).find((u) => typeof u === "string" && /^https:\/\//i.test(u)) : null;
  const facts = [car.status === "sold" ? "Sold" : kes(car.price), car.mileage ? `${Number(car.mileage).toLocaleString("en-KE")} km` : "", car.transmission, car.city].filter(Boolean).join(" · ");
  return res.status(200).send(renderPreview({ id, title: `${name}${car.status === "sold" ? " — Sold" : kes(car.price) ? ` — ${kes(car.price)}` : ""} | KAYARD.KE`, description: facts ? `${name}. ${facts}. View photos and contact the seller on KAYARD.KE.` : `${name} on KAYARD.KE.`, image: first || generic.image }));
}
