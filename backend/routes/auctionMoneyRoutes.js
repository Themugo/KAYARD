// Auction money that is NOT the bid itself: the loser's refund request, the dealer's refund desk, and the dealer's success-fee statement.
import express from "express";
import { protect, allowRoles } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { requireDealerVerification } from "../middleware/dealerVerification.js";
import { validateObjectId } from "../middleware/validate.js";
import { requestDealerRefund, listDealerRefunds, markDealerRefunded } from "../services/auctionDealerRefund.service.js";
import { listDealerFees } from "../services/auctionSuccessFee.service.js";
import { dealerOrgAccess } from "../middleware/dealerOrgAccess.js";
import { manualSecurityInstructions, submitManualSecurity, listManualReviews, reviewManualPayment, submitManualBalance } from "../services/auctionManualCollection.service.js";
import { listForDealer, saveMethod, listForAuctionWinner } from "../services/dealerBalancePaymentMethods.service.js";

/** Mounted at /api/auctions */
export const auctionRefundRoutes = express.Router();
// Winner-only: the organising dealer's enabled, complete balance methods (never anyone else's).
auctionRefundRoutes.get("/:id/balance-payment-methods", protect, validateObjectId, asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ success: true, ...(await listForAuctionWinner({ auctionId: req.params.id, userId: req.user.id })) });
}));
auctionRefundRoutes.get("/:id/manual-deposit", protect, validateObjectId, asyncHandler(async (req,res)=>{
  res.set("Cache-Control","no-store");
  res.json({success:true,...await manualSecurityInstructions({auctionId:req.params.id,userId:req.user.id,holdType:req.query.type||"commitment"})});
}));
auctionRefundRoutes.post("/:id/manual-deposit", protect, validateObjectId, asyncHandler(async (req,res)=>{
  res.json({success:true,...await submitManualSecurity({auctionId:req.params.id,userId:req.user.id,holdType:req.body?.type||"commitment",body:req.body})});
}));
auctionRefundRoutes.post("/:id/manual-balance", protect, validateObjectId, asyncHandler(async (req,res)=>{
  res.json({success:true,...await submitManualBalance({auctionId:req.params.id,userId:req.user.id,body:req.body})});
}));
auctionRefundRoutes.post("/:id/refund-request", protect, validateObjectId, asyncHandler(async (req, res) => {
  res.json({ success: true, refund: await requestDealerRefund({ auctionId: req.params.id, userId: req.user.id, holdType: req.body?.type || "commitment" }) });
}));

/** Mounted at /api/dealer, BEFORE dealerRoutes (which ends in a catch-all 404). Owner-only: refunds and fees are the dealership owner's. */
export const dealerAuctionMoneyRoutes = express.Router();
const guard = [protect, allowRoles("dealer"), requireDealerVerification];
dealerAuctionMoneyRoutes.get("/auction-payment-reviews", ...guard, asyncHandler(async (req,res)=>{
  res.set("Cache-Control","no-store");
  res.json({success:true,reviews:await listManualReviews(req.user.id)});
}));
dealerAuctionMoneyRoutes.post("/auction-payment-reviews/:kind/:id", ...guard, validateObjectId, asyncHandler(async (req,res)=>{
  res.json({success:true,...await reviewManualPayment({id:req.params.id,kind:req.params.kind,dealerId:req.user.id,body:req.body})});
}));
dealerAuctionMoneyRoutes.get("/auction-refunds", ...guard, asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await listDealerRefunds(req.user.id)) });
}));
dealerAuctionMoneyRoutes.post("/auction-refunds/:holdId/mark-refunded", ...guard, asyncHandler(async (req, res) => {
  const holdId = String(req.params.holdId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(holdId)) return res.status(400).json({ success: false, message: "Invalid refund id" });
  res.json({ success: true, refund: await markDealerRefunded({ holdId, dealerId: req.user.id, method: String(req.body?.method || ""), reference: req.body?.reference }) });
}));
dealerAuctionMoneyRoutes.get("/auction-fees", ...guard, asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await listDealerFees(req.user.id)) });
}));

// Dealer balance payment methods: the owner, or a team member holding canEditSettings. The dealership is resolved server-side from the
// authorised organisation; a dealerId in the body, query or headers is never read.
const methodGuard = [protect, dealerOrgAccess("canEditSettings")];
dealerAuctionMoneyRoutes.get("/balance-payment-methods", ...methodGuard, asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ success: true, methods: await listForDealer(req.dealerId) });
}));
dealerAuctionMoneyRoutes.put("/balance-payment-methods/:type", ...methodGuard, asyncHandler(async (req, res) => {
  const method = await saveMethod({ dealerId: req.dealerId, actor: req.user, type: String(req.params.type || "").toLowerCase(), enabled: req.body?.enabled, details: req.body?.details, instructions: req.body?.instructions, req });
  res.json({ success: true, method });
}));
