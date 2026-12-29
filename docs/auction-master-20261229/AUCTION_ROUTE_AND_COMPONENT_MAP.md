# Canonical routes and component map (static inventory; incomplete functional audit)

|Surface group|Route|Component|Disposition|
|---|---|---|---|
|Public homepage / discovery & filters|/?nav=auctions; /?nav=discovery|src/features/AuctionsView.tsx|Redesigned; browser evidence pending|
|Vehicle details / rules / spectator / results|/auction/:id and canonical car detail|src/pages/AuctionLivePage.jsx; src/components/detail/AuctionDetailsPanel.tsx|Partially corrected; remaining layout review|
|Optional inspection|canonical vehicle detail|src/pages/AuctionLivePage.jsx|Entry link; provider journey not verified|
|Public winner awards|existing ended results|src/features/AuctionsView.tsx|Dedicated permission-filtered awards gallery not verified|
|Join, terms, deposit, pass, waiting, live, bid history, winner, certificate, balance|/auction/:id|src/pages/AuctionLivePage.jsx; src/components/auction/ManualAuctionDeposit.jsx; src/components/auction/AuctionBalanceMethodsCard.jsx; src/components/auction/WinnerHandoverPanel|Partial; no new account|
|Bidder centre, notifications, personal history|existing Personal Account shell|src/App.tsx|Dedicated canonical mapping and redesign incomplete|
|Refund request and status|/auction/:id|src/components/auction/AuctionRefundCard.jsx|Existing route; not fully tested|
|Dealer wizard, preview, publication|/dealer/auction-setup|src/pages/dealer/DealerAuctionSetupWizard.jsx|Route gate modified; wizard remaining|
|Operations, deposit review, monitoring, outcomes, refund|/dealer/auction-operations[/id]|src/pages/dealer/DealerAuctionOperations.jsx; DealerAuctionOperationCase.jsx|Existing; detailed redesign pending|
|Dealer balance methods, Paybill/Till/Daraja, fee ledger|/dealer/auction-money and existing account settings|src/pages/dealer/DealerAuctionMoney.jsx; src/components/auction/AuctionBalanceMethodsCard.jsx|Fee display corrected; settings and methods E2E pending|
|Admin policy and collection review, reporting & moderation|existing admin auction audience panel|src/pages/admin/AdminAuctionAudiencePanel.tsx|Fee form and truthful account-review message|
|Admin oversight, integrity, notification delivery, intervention|existing admin shell|src/pages/admin/AdminAuctions.jsx; src/pages/admin/AdminAuctionEmailOps.jsx|Not comprehensively re-designed or certified|

## Actual backend mount statements
```js
app.use("/api/bids", csrfProtection, bidRoutes); // Idempotency is route-local, after authentication/provider guards
app.use("/api/dealer", auctionSetupRoutes);
app.use("/api/dealer", dealerAuctionMoneyRoutes); // refund desk + success-fee statement; must also precede dealerRoutes' catch-all 404
app.use("/api/auctions", auctionRoutes);
app.use("/api/auctions", auctionRegistrationRoutes);
app.use("/api/auctions", auctionRefundRoutes);
app.use("/api/auctions", auctionEngagementRoutes);
app.use("/api/private-seller-auctions", privateSellerAuctionRoutes); // Stage 5F.10: proposal / verification / custody lifecycle
app.use("/api/auctions", auctionSettlementRoutes);
app.use("/api/auctions", auctionFulfilmentRoutes);
app.use("/api/auction-admin", auctionAdminRoutes);
app.use("/api/sms-bidding", smsBiddingRoutes);
app.use("/api/new-admin/auction-integrity", auctionIntegrityRoutes);
```
## Route declarations from auction/bid route files

### backend/routes/auctionAdminRoutes.js
```js
router.post(
  "/:carId/start",
router.post(
  "/:carId/end",
router.post(
  "/:carId/extend",
router.get(
  "/:carId/bids",
router.post(
  "/:carId/set-winner",
router.get("/fees", requirePermission(PERM.MANAGE_AUCTIONS), asyncHandler(async (req, res) => {
router.post("/fees/:feeId/:action", requirePermission(PERM.MANAGE_AUCTIONS), asyncHandler(async (req, res) => {
```

### backend/routes/auctionEngagementRoutes.js
```js
router.get("/:id/engagement", validateObjectId, optionalAuth, asyncHandler(async (req, res) =>
router.post("/:id/visit", validateObjectId, optionalAuth, asyncHandler(async (req, res) =>
req.get("user-agent") })) })));
router.post("/:id/follow", validateObjectId, protect, asyncHandler(async (req, res) => res.json({ success: true, engagement: await setFollow({ auctionId: req.params.id, userId: req.user.id, on: true }) })));
router.delete("/:id/follow", validateObjectId, protect, asyncHandler(async (req, res) => res.json({ success: true, engagement: await setFollow({ auctionId: req.params.id, userId: req.user.id, on: false }) })));
router.post("/:id/like", validateObjectId, protect, asyncHandler(async (req, res) => res.json({ success: true, engagement: await setLike({ auctionId: req.params.id, userId: req.user.id, on: true }) })));
router.delete("/:id/like", validateObjectId, protect, asyncHandler(async (req, res) => res.json({ success: true, engagement: await setLike({ auctionId: req.params.id, userId: req.user.id, on: false }) })));
router.get("/:id/comments", validateObjectId, asyncHandler(async (req, res) =>
router.post("/:id/comments", validateObjectId, protect, asyncHandler(async (req, res) =>
router.delete("/:id/comments/:commentId", validateObjectId, protect, asyncHandler(async (req, res) =>
router.post("/:id/comments/:commentId/report", validateObjectId, protect, asyncHandler(async (req, res) => res.json({ success: true, ...(await reportComment({ auctionId: req.params.id, commentId: req.params.commentId, user: req.user, reason: req.body?.reason })) })));
router.get("/admin/reported-comments", protect, asyncHandler(async (req, res) => res.json({ success: true, comments: await listReportedComments({ user: req.user }) })));
router.get("/:id/insights", validateObjectId, protect, asyncHandler(async (req, res) => res.json({ success: true, insights: await getInsights({ auctionId: req.params.id, user: req.user }) })));
```

### backend/routes/auctionFulfilmentRoutes.js
```js
router.get("/operations", protect, asyncHandler(async (req, res) => {
router.get("/:id/operations", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/collection", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/transfer", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/escrow/release", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/cancel", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/dispute", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/reaward", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
```

### backend/routes/auctionIntegrityRoutes.js
```js
router.get("/dashboard", asyncHandler(getDashboard));
router.get("/", asyncHandler(listFlags));
router.get("/risk-profiles", asyncHandler(listRiskProfiles));
router.get("/:id", asyncHandler(getFlag));
router.patch("/:id/status", requirePermission(PERMISSIONS.MANAGE_AUCTIONS), idempotencyCheck, validateWritePayload, asyncHandler(updateFlagStatus));
router.post("/scan", requirePermission(PERMISSIONS.MANAGE_AUCTIONS), idempotencyCheck, validateWritePayload, asyncHandler(triggerScan));
```

### backend/routes/auctionMoneyRoutes.js
```js
auctionRefundRoutes.get("/:id/balance-payment-methods", protect, validateObjectId, asyncHandler(async (req, res) => {
auctionRefundRoutes.get("/:id/manual-deposit", protect, validateObjectId, asyncHandler(async (req,res)=>{
auctionRefundRoutes.post("/:id/manual-deposit", protect, validateObjectId, asyncHandler(async (req,res)=>{
auctionRefundRoutes.post("/:id/manual-balance", protect, validateObjectId, asyncHandler(async (req,res)=>{
auctionRefundRoutes.post("/:id/refund-request", protect, validateObjectId, asyncHandler(async (req, res) => {
dealerAuctionMoneyRoutes.get("/auction-payment-reviews", ...guard, asyncHandler(async (req,res)=>{
dealerAuctionMoneyRoutes.post("/auction-payment-reviews/:kind/:id", ...guard, validateObjectId, asyncHandler(async (req,res)=>{
dealerAuctionMoneyRoutes.get("/auction-refunds", ...guard, asyncHandler(async (req, res) => {
dealerAuctionMoneyRoutes.post("/auction-refunds/:holdId/mark-refunded", ...guard, asyncHandler(async (req, res) => {
dealerAuctionMoneyRoutes.get("/auction-fees", ...guard, asyncHandler(async (req, res) => {
dealerAuctionMoneyRoutes.get("/balance-payment-methods", ...methodGuard, asyncHandler(async (req, res) => {
dealerAuctionMoneyRoutes.put("/balance-payment-methods/:type", ...methodGuard, asyncHandler(async (req, res) => {
```

### backend/routes/auctionRegistrationRoutes.js
```js
router.get("/:id/room", validateObjectId, asyncHandler(async (req, res) => {
router.get("/:id/registration", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/registration", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/registration/refresh-eligibility", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/registration/commitment", protect, validateObjectId, asyncHandler(async (req, res) => {
router.get("/:id/registration/security-policy", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/registration/high-value-deposit", protect, validateObjectId, asyncHandler(async (req, res) => {
router.get("/:id/registration/authorization", protect, validateObjectId, asyncHandler(async (req, res) => {
```

### backend/routes/auctionRoutes.js
```js
router.get("/", asyncHandler(listAuctions));
router.get("/active", asyncHandler(getActiveAuctions));
router.get("/my", protect, asyncHandler(getMyAuctions));
router.get("/:id/bids", validateObjectId, asyncHandler(getPublicAuctionBids));
router.get("/:id", validateObjectId, asyncHandler(getAuction));
```

### backend/routes/auctionSettlementRoutes.js
```js
router.get("/:id/outcome", protect, validateObjectId, asyncHandler(async (req, res) => {
router.get("/:id/certificate", protect, validateObjectId, asyncHandler(async (req, res) => {
router.get("/:id/handover", protect, validateObjectId, asyncHandler(async (req, res) => {
router.get("/:id/settlement-capabilities", protect, requireDealerVerification, asyncHandler(async (req, res) => {
router.post("/:id/outcome/payment", protect, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/outcome/escrow", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
router.post("/:id/outcome/default", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
router.get("/platform/policy", protect, adminOnly, asyncHandler(async (req, res) => {
router.put("/platform/policy", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), asyncHandler(async (req, res) => {
```

### backend/routes/auctionSetupRoutes.js
```js
router.get("/cars/:id/auction/setup", ...dealerGuard, asyncHandler(async (req, res) => {
router.put("/cars/:id/auction/setup", ...dealerGuard, asyncHandler(async (req, res) => {
router.post("/cars/:id/auction/publish", ...dealerGuard, asyncHandler(async (req, res) => {
router.post("/cars/:id/auction/amendments", ...dealerGuard, asyncHandler(async (req, res) => {
router.get("/personal-auction/status", protect, allowRoles("user"), asyncHandler(async (req, res) => {
router.get("/cars/:id/auction/personal-setup", protect, allowRoles("user"), asyncHandler(async (req, res) => {
router.put("/cars/:id/auction/personal-setup", ...personalGuard, asyncHandler(async (req, res) => {
router.post("/cars/:id/auction/personal-publish", ...personalGuard, asyncHandler(async (req, res) => {
```

### backend/routes/bidLogRoutes.js
```js
router.get("/my", protect, asyncHandler(getUserBidHistory));
router.get("/:logId", protect, asyncHandler(getBidLogDetail));
router.get("/car/:carId", asyncHandler(getActiveBidLogs));
router.get("/car/:carId/winning", asyncHandler(getWinningBidInfo));
router.get("/car/:carId/stats", asyncHandler(getBidActivityStats));
router.get("/admin/all", protect, adminOnly, asyncHandler(getAllBidLogs));
router.get("/admin/stats", protect, adminOnly, asyncHandler(getBidLogStats));
```

### backend/routes/bidRoutes.js
```js
router.get("/my", protect, validateQuery(bidListQuerySchema), asyncHandler(getMyBids));
router.post(
  "/:id/bid",
router.get("/:id/bids", protect, validateObjectId, validateQuery(bidListQuerySchema), asyncHandler(getAuctionBids));
router.post(
  "/mpesa/callback",
router.post("/:id/end", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_BIDS), validateObjectId, requireAuctionInterventionReason("end"), idempotencyCheck, asyncHandler(endAuction));
router.get(
  "/admin/all",
router.get(
  "/admin/suspicious",
router.post(
  "/admin/:bidId/set-winner",
```

### backend/routes/privateSellerAuctionRoutes.js
```js
router.post("/seller/proposals", protect, personalAuctionsOpen, asyncHandler(async (req, res) => {
router.get("/seller/proposals", protect, asyncHandler(async (req, res) => res.json({ success: true, proposals: await listSellerProposals(req.user.id) })));
router.get("/seller/proposals/:id", protect, validId, asyncHandler(async (req, res) => {
router.post("/seller/proposals/:id/events/:event", protect, validId, asyncHandler(async (req, res, next) => {
router.get("/provider/proposals", protect, asyncHandler(async (req, res) => res.json({ success: true, proposals: await listProviderProposals(req.user.id) })));
router.post("/provider/proposals/:id/events/:event", protect, validId, run("provider"));
router.post("/provider/capabilities/:providerId/request", protect, validId, asyncHandler(async (req, res) => {
router.get("/admin/proposals", protect, requireRole("admin", "superadmin"), requirePermission(PERMISSIONS.MANAGE_AUCTIONS), asyncHandler(async (req, res) => res.json({ success: true, proposals: await listAdminQueue({ status: req.query.status ? String(req.query.status) : undefined }) })));
router.get("/admin/proposals/:id", protect, requireRole("admin", "superadmin"), requirePermission(PERMISSIONS.MANAGE_AUCTIONS), validId, asyncHandler(async (req, res) => {
router.post("/admin/proposals/:id/events/:event", protect, requireRole("admin", "superadmin"), requirePermission(PERMISSIONS.MANAGE_AUCTIONS), validId, run("admin"));
router.post("/admin/capabilities/:providerId/:action", protect, requireRole("admin", "superadmin"), requirePermission(PERMISSIONS.MANAGE_AUCTIONS), validId, asyncHandler(async (req, res) => {
```

### backend/routes/smsBiddingRoutes.js
```js
router.post("/webhook/inbound", [requireWebhookApiKey, webhookLimiter], asyncHandler(handleInboundSms));
router.post("/register", protect, createLimiter, asyncHandler(registerSmsBidder));
router.get("/my", protect, asyncHandler(getMySmsProfile));
router.post("/subscribe", protect, createLimiter, asyncHandler(subscribeToCar));
router.delete("/unsubscribe/:carId", protect, validateObjectId, asyncHandler(unsubscribeFromCar));
```

## Related migration source files (filename inventory; not a schema certification)
- supabase/migrations/20260907140000_auction_lifecycle_atomicity.sql
- supabase/migrations/20260907143000_auction_settlement_reserve_rules.sql
- supabase/migrations/20260909080841_auction_payment_escrow_e2e.sql
- supabase/migrations/20260909091000_auction_payment_escrow_e2e.sql
- supabase/migrations/20261002190000_auction_setup_publication_contract.sql
- supabase/migrations/20261002193000_auction_bidder_registration_eligibility.sql
- supabase/migrations/20261002210000_auction_bidding_room_lock.sql
- supabase/migrations/20261002220000_auction_settlement_platform_policy.sql
- supabase/migrations/20261002230000_auction_post_fulfilment_exception_engine.sql
- supabase/migrations/20261007120000_auction_rule_authority_convergence.sql
- supabase/migrations/20261007170000_auction_bid_mutation_boundary.sql
- supabase/migrations/20261007180000_auction_financial_integrity_phase_a.sql
- supabase/migrations/20261007190000_auction_winner_payment_deadline_lock.sql
- supabase/migrations/20261020160000_private_seller_auction_custody_contract.sql
- supabase/migrations/20261020170000_private_seller_auction_gate_enforcement.sql
- supabase/migrations/20261104120000_auction_wallet_refunds_dealer_custody.sql
- supabase/migrations/20261104150000_auction_engagement.sql
- supabase/migrations/20261114130000_auction_atomic_reaward.sql
- supabase/migrations/20261115120000_auction_financial_reaward_integrity.sql
- supabase/migrations/20261129100000_auction_flow_completion.sql
- supabase/migrations/20261218150000_personal_auction_grants.sql
- supabase/migrations/20261224180000_dealer_commitment_only_auction_bids.sql
- supabase/migrations/20261225090000_dealer_auction_minimum_fifteen_minutes.sql
- supabase/migrations/20261225100000_manual_dealer_auction_collection.sql
- supabase/migrations/20261228100000_personal_auction_dual_control.sql
- supabase/migrations/20261229180000_dealer_auction_fee_policy.sql
