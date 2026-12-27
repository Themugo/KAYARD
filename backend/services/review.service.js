import db from '../db/index.js';
import { getSupabase } from '../utils/supabase.js';
import { loadReputation } from './dealerReputationCentre.service.js';

const PUBLIC_STATUSES = ['approved'];
const ADMIN_STATUSES = ['pending', 'approved', 'rejected'];

const normalizeId = (value) => String(value || '').trim();

async function enrichReviews(rows) {
  if (!rows.length) return rows;
  const userIds = [...new Set(rows.map((r) => r.reviewerId || r.user).filter(Boolean))];
  const dealerIds = [...new Set(rows.map((r) => r.dealerId || r.dealer).filter(Boolean))];
  const carIds = [...new Set(rows.map((r) => r.carId || r.car).filter(Boolean))];
  const [users, dealers, cars] = await Promise.all([
    userIds.length ? db.findAll('users', { filters: { id: { $in: userIds } }, select: 'id name email avatar' }) : [],
    dealerIds.length ? db.findAll('users', { filters: { id: { $in: dealerIds } }, select: 'id name email businessName avatar' }) : [],
    carIds.length ? db.findAll('cars', { filters: { id: { $in: carIds } }, select: 'id title brand model' }) : [],
  ]);
  const byId = (list) => new Map(list.map((x) => [String(x.id), x]));
  const userMap = byId(users); const dealerMap = byId(dealers); const carMap = byId(cars);
  return rows.map((r) => ({
    ...r,
    _id: r.id,
    user: userMap.get(String(r.reviewerId || r.user)) || null,
    reviewer: userMap.get(String(r.reviewerId || r.user)) || null,
    dealer: dealerMap.get(String(r.dealerId || r.dealer)) || null,
    car: carMap.get(String(r.carId || r.car)) || null,
  }));
}

export async function recalculateDealerRating(dealerId) {
  const { error } = await getSupabase().rpc('kayard_review_rating_refresh', { p_dealer: normalizeId(dealerId) });
  if (error) throw error;
  const page = await loadReputation(normalizeId(dealerId), { limit: 1 });
  return { averageRating: page.overall.rating ?? 0, total: page.overall.totalReviews };
}

export async function createDealerReview({ reviewerId, dealerId, carId, rating, comment }) {
  const reviewer = normalizeId(reviewerId); const dealer = normalizeId(dealerId);
  if (!reviewer || !dealer) throw Object.assign(new Error('Reviewer and dealer are required'), { statusCode: 400 });
  if (reviewer === dealer) throw Object.assign(new Error('You cannot review your own dealership'), { statusCode: 400 });
  const { data: membership, error: membershipError } = await getSupabase().from('dealer_teams').select('id').eq('member',reviewer).eq('dealer',dealer).eq('status','active').limit(1);
  if (membershipError) throw membershipError;
  if (membership?.length) throw Object.assign(new Error('Dealership staff cannot review their own dealership'), { statusCode: 403 });
  const target = await db.findOne('dealers', { user: dealer, approved: true }, 'id isSuspended');
  if (!target || target.isSuspended === true) throw Object.assign(new Error('Dealer not found'), { statusCode: 404 });
  if (carId && !await db.findOne('cars', { id: normalizeId(carId), dealer: dealer }, 'id')) throw Object.assign(new Error('Vehicle not found for dealership'), { statusCode: 404 });
  const existing = await db.findOne('reviews', { reviewerId: reviewer, dealerId: dealer }, 'id status');
  if (existing) throw Object.assign(new Error('You have already reviewed this dealer'), { statusCode: 409 });
  let created;
  try { created = await db.create('reviews', {
    reviewerId: reviewer,
    dealerId: dealer,
    carId: carId ? normalizeId(carId) : null,
    rating: Number(rating),
    comment: String(comment).trim(),
    status: 'pending',
  }); } catch (err) { if (err?.code === '23505') throw Object.assign(new Error('You have already reviewed this dealer'), { statusCode: 409 }); throw err; }
  return (await enrichReviews([created]))[0];
}

export async function listDealerReviews(dealerId, { page = 1, limit = 20 } = {}) {
  const result = await loadReputation(normalizeId(dealerId), { page, limit });
  // Public API contract: approved reviews only, and never private reviewer contact details.
  const reviews = result.recentReviews.map(r => ({
    id:r.id,_id:r.id,rating:r.rating,comment:r.text,createdAt:r.date,status:r.status,
    user:{name:r.name,avatar:r.avatar},reviewer:{name:r.name,avatar:r.avatar},
    car:r.vehicle ? {title:r.vehicle}:null,verifiedPurchase:r.verifiedPurchase,
    dealerResponse:r.response,dealerResponseAt:r.responseAt,
  }));
  return { reviews, averageRating:result.overall.rating ?? 0,total:result.pagination.total,
    pages:result.pagination.pages,page:result.pagination.page,limit:result.pagination.limit };
}

export async function listMyReviews(reviewerId, { page = 1, limit = 20 } = {}) {
  const safePage = Math.max(Number(page) || 1, 1); const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const result = await db.findAll('reviews', { filters: { reviewerId: normalizeId(reviewerId) }, orderBy: 'createdAt', ascending: false, limit: safeLimit, offset: (safePage - 1) * safeLimit, count: true });
  return { reviews: await enrichReviews(result.data), total: result.count || 0, pages: Math.ceil((result.count || 0) / safeLimit), page: safePage, limit: safeLimit };
}

export async function listAdminReviews({ status, dealerId, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = {}) {
  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const filters = {};
  if (status && ADMIN_STATUSES.includes(status)) filters.status = status;
  if (dealerId) filters.dealerId = normalizeId(dealerId);
  const orderBy = sortBy === 'rating' ? 'rating' : 'createdAt';
  const ascending = sortOrder === 'asc';
  const [result, allResult, pendingResult, approvedResult, rejectedResult] = await Promise.all([
    db.findAll('reviews', { filters, orderBy, ascending, limit: safeLimit, offset: (safePage - 1) * safeLimit, count: true }),
    db.findAll('reviews', { filters: dealerId ? { dealerId: normalizeId(dealerId) } : {}, select: 'id', limit: 1, count: true }),
    db.findAll('reviews', { filters: { ...(dealerId ? { dealerId: normalizeId(dealerId) } : {}), status: 'pending' }, select: 'id', limit: 1, count: true }),
    db.findAll('reviews', { filters: { ...(dealerId ? { dealerId: normalizeId(dealerId) } : {}), status: 'approved' }, select: 'id', limit: 1, count: true }),
    db.findAll('reviews', { filters: { ...(dealerId ? { dealerId: normalizeId(dealerId) } : {}), status: 'rejected' }, select: 'id', limit: 1, count: true }),
  ]);
  const total = Number(result.count) || 0;
  const reviews = await enrichReviews(result.data);
  // Moderation context is private to the existing admin endpoint; bounded by its page.
  if (reviews.length) {
    const { data: context, error } = await getSupabase().rpc('kayard_review_moderation_context', { p_reviews: reviews.map(r => r.id) });
    if (error) throw error;
    for (const review of reviews) review.moderationContext = context?.[review.id] || null;
  }
  return {
    reviews,
    total,
    pages: Math.ceil(total / safeLimit),
    page: safePage,
    limit: safeLimit,
    statusCounts: {
      total: Number(allResult.count) || 0,
      pending: Number(pendingResult.count) || 0,
      approved: Number(approvedResult.count) || 0,
      rejected: Number(rejectedResult.count) || 0,
    },
  };
}

export async function moderateReview(reviewId, status, moderatorId) {
  if (!ADMIN_STATUSES.includes(status)) throw Object.assign(new Error('Invalid review status'), { statusCode: 400 });
  const review = await db.findById('reviews', normalizeId(reviewId));
  if (!review) throw Object.assign(new Error('Review not found'), { statusCode: 404 });
  const updated = await db.update('reviews', normalizeId(reviewId), {
    status,
    moderatedBy: moderatorId,
    moderatedAt: new Date().toISOString(),
  });
  // reviews rows map dealer_id -> `dealer` (fieldMap alias), so `dealerId` is undefined on the returned row.
  // Rating cache and moderation audit are updated atomically by the review trigger.
  return (await enrichReviews([updated]))[0];
}

export async function deleteReview(reviewId, actorId, isAdmin = false) {
  const review = await db.findById('reviews', normalizeId(reviewId));
  if (!review) throw Object.assign(new Error('Review not found'), { statusCode: 404 });
  if (!isAdmin && String(review.reviewerId || review.reviewer || review.user) !== String(actorId)) throw Object.assign(new Error('Not authorized'), { statusCode: 403 });
  const dealerId = review.dealerId || review.dealer;
  const { error } = await getSupabase().from('reviews').delete().eq('id', normalizeId(reviewId));
  if (error) throw error;
  // The database trigger refreshes the rating cache in the delete transaction.
  return { id: normalizeId(reviewId), dealerId };
}

export { ADMIN_STATUSES };
