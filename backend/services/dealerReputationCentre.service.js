import { getSupabase } from '../utils/supabase.js';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = message => Object.assign(new Error(message), { statusCode: 400 });
const integer = (v, fallback, max) => {
  if (v === undefined) return fallback;
  if (!['number','string'].includes(typeof v) || !/^\d+$/.test(String(v)) || Number(v)<1 || Number(v)>max) throw bad('Invalid review page or rating');
  return Number(v);
};
export function parseReputationQuery(q={}) {
  const search = q.search === undefined ? null : q.search;
  if (search !== null && (typeof search !== 'string' || search.length>120)) throw bad('Invalid review search');
  if (q.verified !== undefined && !['true','false','all'].includes(q.verified)) throw bad('Invalid verification filter');
  return { p_search:search?.trim() || null,p_rating:integer(q.rating,null,5),
    p_verified:q.verified === 'true' ? true : q.verified === 'false' ? false : null,
    p_page:integer(q.page,1,1000000),p_limit:integer(q.limit,20,100) };
}
export async function loadReputation(dealer,q={},workspace=false) {
  if (typeof dealer!=='string'||!uuid.test(dealer)) throw bad('Invalid dealership reference');
  const {data,error}=await getSupabase().rpc('kayard_dealer_reputation_page',{p_dealer:dealer,...parseReputationQuery(q),p_workspace:workspace});
  if(error)throw error;
  const n=v=>Number.isSafeInteger(v)&&v>=0;
  if(!data?.overall || !n(data.overall.totalReviews)||!n(data.overall.verifiedReviews)||data.overall.verifiedReviews>data.overall.totalReviews||
    !(data.overall.rating===null || (typeof data.overall.rating==='number'&&data.overall.rating>=1&&data.overall.rating<=5))||
    !Array.isArray(data.distribution)||data.distribution.length!==5||
    !data.distribution.every((d,i)=>d.stars===5-i&&n(d.count))||data.distribution.reduce((sum,v)=>sum+v.count,0)!==data.overall.totalReviews||
    !Array.isArray(data.trends)||!Array.isArray(data.recentReviews)||!data.recentReviews.every(r=>r.status==='approved'&&uuid.test(r.id)&&Number.isInteger(r.rating)&&r.rating>=1&&r.rating<=5)||
    !data.pagination||!['page','limit','total','pages'].every(k=>n(data.pagination[k]))) throw new Error('Invalid reputation projection');
  return data;
}
export async function actOnReview(dealer,actor,review,action,text) {
  if (![dealer,actor,review].every(id=>typeof id==='string'&&uuid.test(id))) throw bad('Invalid review reference');
  if (!['respond','report'].includes(action)||typeof text!=='string'||!text.trim()||text.trim().length>(action==='respond'?2000:1000)) throw bad('Invalid review action');
  const {data,error}=await getSupabase().rpc('kayard_dealer_review_action',{p_dealer:dealer,p_actor:actor,p_review:review,p_action:action,p_text:text.trim()});
  if(error)throw error;
  if(!data)throw Object.assign(new Error('Review not found'),{statusCode:404});
  return data;
}
