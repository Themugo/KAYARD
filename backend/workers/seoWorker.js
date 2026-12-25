// backend/workers/seoWorker.js - Production Hardened v7.0
// ─────────────────────────────────────────────────────────────
// SEO generation worker
// Processes SEO generation jobs from the queue
// ─────────────────────────────────────────────────────────────

import { invalidatePublicListingCaches } from "../utils/publicListingCache.js";
import { getWorker } from "../config/queue.js";
import {
  generateVehicleSitemap,
  generateDealerSitemap,
  generateAuctionSitemap,
  generateSitemapIndex,
} from "../services/sitemapService.js";
import { logInfo, logError } from "../utils/logger.js";
import { sendToDeadLetterQueue } from "../infrastructure/queues/deadLetterQueue.js";

// =============================
// 🔍 SEO GENERATION PROCESSOR
// =============================

const processSEOGeneration = async (job) => {
  const startTime = Date.now();
  const { type, carId, dealerId, auctionId } = job.data;

  try {
    let result;

    switch (type) {
      case "vehicle_sitemap":
        result = await generateVehicleSitemap();
        break;
      case "dealer_sitemap":
        result = await generateDealerSitemap();
        break;
      case "auction_sitemap":
        result = await generateAuctionSitemap();
        break;
      case "sitemap_index":
        result = await generateSitemapIndex();
        break;
      case "public_listing_reconcile":
        await invalidatePublicListingCaches({ strict: true, enqueueSEO: false });
        result = { reconciled: true };
        break;
      case "vehicle_metadata":
        // Generate metadata for specific vehicle
        await invalidatePublicListingCaches({ strict: true, enqueueSEO: false });
        result = { reconciled: true, carId };
        break;
      case "dealer_metadata":
        // Generate metadata for specific dealer
        await invalidatePublicListingCaches({ strict: true, enqueueSEO: false });
        result = { reconciled: true, dealerId };
        break;
      case "auction_metadata":
        // Generate metadata for specific auction
        await invalidatePublicListingCaches({ strict: true, enqueueSEO: false });
        result = { reconciled: true, auctionId };
        break;
      default:
        throw new Error(`Unknown SEO generation type: ${type}`);
    }

    const processingTime = Date.now() - startTime;
    logInfo("SEO generation processed successfully", { type, processingTime });
    return { result, processingTime };
  } catch (err) {
    const processingTime = Date.now() - startTime;
    logError("Failed to process SEO generation", err, { type, processingTime });

    // Send to dead letter queue if max retries exceeded
    if (job.attemptsMade + 1 >= (job.opts.attempts || 1)) {
      await sendToDeadLetterQueue(job, err);
    }

    throw err;
  }
};

// =============================
// 👷 CREATE WORKER
// =============================

export const createSEOWorker = () => {
  const worker = getWorker("seo", processSEOGeneration, 2);

  worker.on("completed", (job) => {
    logInfo("SEO worker completed", { jobId: job.id });
  });

  worker.on("failed", (job, err) => {
    logError("SEO worker failed", err, { jobId: job?.id });
  });

  return worker;
};

export default createSEOWorker;
