import { Router } from "express";
import { authLimiter } from "../middleware/rateLimiter.js";
import { csrfProtection } from "../middleware/csrf.js";
import { idempotencyCheck } from "../middleware/idempotency.js";

import authRoutes from "./authRoutes.js";
import carRoutes from "./carRoutes.js";
import bidRoutes from "./bidRoutes.js";
import dealerRoutes from "./dealerRoutes.js";
import auctionSetupRoutes from "./auctionSetupRoutes.js";
import auctionRegistrationRoutes from "./auctionRegistrationRoutes.js";
import walletRoutes from "./walletRoutes.js";
import auctionEngagementRoutes from "./auctionEngagementRoutes.js";
import auctionSettlementRoutes from "./auctionSettlementRoutes.js";
import auctionFulfilmentRoutes from "./auctionFulfilmentRoutes.js";
import adminRoutes from "./adminRoutes.js";
import { ownerRouter, ownerAccessRouter } from "./ownerRoutes.js"; // STAGE 5B
import paymentRoutes from "./paymentRoutes.js";
import escrowRoutes from "./escrowRoutes.js";
import chatRoutes from "./chatRoutes.js";
import favoriteRoutes from "./favoriteRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import reviewRoutes from "./reviewRoutes.js";
import transactionRoutes from "./transactionRoutes.js";
import auctionRoutes from "./auctionRoutes.js";
import auctionAdminRoutes from "./auctionAdminRoutes.js";
import adSlotRoutes from "./adSlotRoutes.js";
import userRoutes from "./userRoutes.js";
import savedSearchRoutes from "./savedSearchRoutes.js";
import ntsaVerificationRoutes from "./ntsaVerificationRoutes.js";
import inspectionRoutes from "./inspectionRoutes.js";
import providerMarketplaceRoutes from "../inspection/routes/providerMarketplaceRoutes.js";
import securityLogRoutes from "./securityLogRoutes.js";
import smsBiddingRoutes from "./smsBiddingRoutes.js";
import inspectorApplicationRoutes from "./inspectorApplicationRoutes.js";
import referralRoutes from "./referralRoutes.js";
import contactRoutes from "./contactRoutes.js";
import marketRoutes from "./marketRoutes.js";
import bidLogRoutes from "./bidLogRoutes.js";
import localizationRoutes from "./localizationRoutes.js";
import userPreferenceRoutes from "./userPreferenceRoutes.js";
import regionalConfigurationRoutes from "./regionalConfigurationRoutes.js";
import marketplaceFulfilmentRoutes from "./marketplaceFulfilmentRoutes.js";

const router = Router();

// Mirrors the unversioned mounts in server.js: state-changing resources get
// CSRF protection (cookie-based auth) and financial flows get idempotency.
router.use("/auth", authLimiter, authRoutes);
router.use("/cars", carRoutes);
router.use("/bids", idempotencyCheck, csrfProtection, bidRoutes);
router.use("/dealer", dealerRoutes);
router.use("/dealer", auctionSetupRoutes);
router.use("/admin", adminRoutes);
router.use("/owner-access", authLimiter, ownerAccessRouter); // STAGE 5B
router.use("/owner", ownerRouter); // STAGE 5B
router.use("/payments", paymentRoutes);
router.use("/escrow", idempotencyCheck, csrfProtection, escrowRoutes);
router.use("/chat", chatRoutes);
router.use("/favorites", csrfProtection, favoriteRoutes);
router.use("/notifications", notificationRoutes);
router.use("/reviews", csrfProtection, reviewRoutes);
router.use("/transactions", transactionRoutes);
router.use("/marketplace/purchases", marketplaceFulfilmentRoutes);
router.use("/auction-admin", auctionAdminRoutes);
router.use("/auctions", auctionRoutes);
router.use("/auctions", auctionRegistrationRoutes);
router.use("/auctions", auctionEngagementRoutes);
router.use("/wallet", csrfProtection, walletRoutes);
router.use("/auctions", auctionSettlementRoutes);
router.use("/auctions", auctionFulfilmentRoutes);
router.use("/ads", adSlotRoutes);
router.use("/users", csrfProtection, userRoutes);
router.use("/saved-searches", csrfProtection, savedSearchRoutes);
router.use("/ntsa-verification", ntsaVerificationRoutes);
router.use("/inspections", inspectionRoutes);
router.use("/inspection-marketplace", providerMarketplaceRoutes);
// Deprecated alias: the route was originally mounted under a phase-numbered path. Kept so older frontend bundles keep working; remove after one full release.
router.use("/phase22", providerMarketplaceRoutes);
router.use("/security-logs", securityLogRoutes);
router.use("/sms-bidding", smsBiddingRoutes);
router.use("/inspector-applications", inspectorApplicationRoutes);
router.use("/referral", referralRoutes);
router.use("/contact", contactRoutes);
router.use("/market", marketRoutes);

// Bidding Security & Deposits

// Bid Logs
router.use("/bid-logs", bidLogRoutes);


// Localization / i18n
router.use("/localization", localizationRoutes);

// User Preferences (Dark Mode, etc.)
router.use("/preferences", userPreferenceRoutes);
router.use("/countries", regionalConfigurationRoutes);

export default router;
