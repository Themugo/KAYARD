import { findAll } from "../db/index.js";
import { publicAuctionListing } from "./auctionWindow.js";
import { evaluateEligibilityBatch } from "./privateSellerAuctionEligibility.service.js";

const BASE_URL = "https://kayard.co.ke";

export const generateVehicleSitemap = async () => {
  try {
    const cars = await findAll("cars", {
      // Phase C.1: soft-deleted vehicles keep status "available"; never advertise them.
      filters: { status: "available", deletedAt: { $exists: false } },
      select: "id,updatedAt",
    });

    const urls = cars.map((car) => ({
      loc: `${BASE_URL}/cars/${car.id}`,
      lastmod: car.updatedAt ? new Date(car.updatedAt).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
      changefreq: "weekly",
      priority: 0.8,
    }));

    return generateXMLSitemap(urls);
  } catch (err) {
    console.error("Error generating vehicle sitemap:", err);
    return generateXMLSitemap([]);
  }
};

export const generateDealerSitemap = async () => {
  try {
    // Only dealerships whose public storefront exists: approved and not suspended (same rule as GET /dealer-platform/profile/:id).
    const dealers = await findAll("dealers", {
      filters: { approved: true, isSuspended: { $ne: true } },
      select: "user,updatedAt",
      limit: 5000,
    });

    const urls = dealers.filter((dealer) => dealer.user).map((dealer) => ({
      loc: `${BASE_URL}/showroom/${dealer.user}`,
      lastmod: dealer.updatedAt ? new Date(dealer.updatedAt).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
      changefreq: "weekly",
      priority: 0.7,
    }));

    return generateXMLSitemap(urls);
  } catch (err) {
    console.error("Error generating dealer sitemap:", err);
    return generateXMLSitemap([]);
  }
};

export const generateAuctionSitemap = async () => {
  try {
    const [auctions, setups] = await Promise.all([
      findAll("cars", {
        filters: { deletedAt: { $exists: false }, auctionStatus: { $in: ["draft", "live", "ended"] } },
        select: "id,updatedAt,auctionStatus,status,deletedAt", limit: 5000,
      }),
      findAll("auction_setups", { filters: { publication_status: "published" }, limit: 5000 }),
    ]);
    const byCar = new Map(setups.map(s => [String(s.car_id), s]));
    const candidates = auctions.filter(a => {
      const setup = byCar.get(String(a.id));
      if (!setup || !publicAuctionListing(a)) return false;
      return a.auctionStatus !== "draft" || Date.parse(setup.config?.startsAt) > Date.now();
    });
    const open = candidates.filter(a => a.auctionStatus !== "ended");
    let verdicts = new Map();
    if (open.length) { try { verdicts = await evaluateEligibilityBatch(open.map(a => a.id)); } catch { verdicts = new Map(); } }
    const visible = candidates.filter(a => a.auctionStatus === "ended" || verdicts.get(String(a.id))?.eligible === true);

    const urls = visible.map((auction) => ({
      loc: `${BASE_URL}/auction/${auction.id}`,
      lastmod: auction.updatedAt
        ? new Date(auction.updatedAt).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0],
      changefreq: "hourly",
      priority: 0.9,
    }));

    return generateXMLSitemap(urls);
  } catch (err) {
    console.error("Error generating auction sitemap:", err);
    return generateXMLSitemap([]);
  }
};

export const generateSitemapIndex = async () => {
  const sitemaps = [
    { loc: `${BASE_URL}/sitemap-pages.xml`, lastmod: new Date().toISOString().split("T")[0] },
    { loc: `${BASE_URL}/sitemap-cars.xml`, lastmod: new Date().toISOString().split("T")[0] },
    { loc: `${BASE_URL}/sitemap-dealers.xml`, lastmod: new Date().toISOString().split("T")[0] },
    { loc: `${BASE_URL}/sitemap-auctions.xml`, lastmod: new Date().toISOString().split("T")[0] },
  ];
  return generateXMLSitemapIndex(sitemaps);
};

const generateXMLSitemap = (urls) => {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url>
    <loc>${url.loc}</loc>
    <lastmod>${url.lastmod}</lastmod>
    <changefreq>${url.changefreq}</changefreq>
    <priority>${url.priority}</priority>
  </url>`).join("\n")}
</urlset>`;
};

const generateXMLSitemapIndex = (sitemaps) => {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps.map((sitemap) => `  <sitemap>
    <loc>${sitemap.loc}</loc>
    <lastmod>${sitemap.lastmod}</lastmod>
  </sitemap>`).join("\n")}
</sitemapindex>`;
};
