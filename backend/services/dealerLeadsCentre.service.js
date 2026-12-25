import { getSupabase } from "../utils/supabase.js";

const stages = ["new","contacted","negotiating","test_drive","inspectionBooked","reserved","escrow_started","sold","lost"];
const editable = ["new","contacted","negotiating","test_drive","inspectionBooked","lost"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const scalar = (v, max) => { if (v === undefined || v === "") return null; if (typeof v !== "string" || v.length > max) throw bad("Invalid lead filter"); return v.trim() || null; };
const choice = (v, options) => { const s=scalar(v,40); if (s && !options.includes(s)) throw bad("Invalid lead filter"); return s; };
const integer = (v, fallback, max) => { if (v === undefined) return fallback; if (typeof v !== "string" && typeof v !== "number") throw bad("Invalid page"); const n=Number(v); if (!Number.isInteger(n)||n<1||n>max) throw bad("Invalid page"); return n; };
const date = (v) => { const s=scalar(v,10); if (s && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s)) throw bad("Invalid date"); return s; };
export function parseLeadPage(q={}) {
  const from=date(q.from), to=date(q.to);
  if (from && to && from>to) throw bad("Start date must precede end date");
  return { p_stage:choice(q.stage,stages),p_source:scalar(q.source,80),p_search:scalar(q.search,120),p_from:from,p_to:to,
    p_follow_up:choice(q.followUp,["none","due","upcoming"]),p_sort:choice(q.sort,["newest","oldest","activity"])||"newest",
    p_page:integer(q.page,1,1000000),p_limit:integer(q.limit,20,100) };
}
export async function loadLeadPage(dealer, q) {
  const {data,error}=await getSupabase().rpc("kayard_dealer_leads_page",{p_dealer:dealer,...parseLeadPage(q)});
  if(error) throw error;
  if(!data || !Array.isArray(data.items) || !data.pagination || !data.stats) throw new Error("Invalid lead page");
  return data;
}
export function parseLeadEdit(body) {
  if(!body || typeof body!=="object" || Array.isArray(body)) throw bad("Lead changes required");
  const {expectedRevision,...input}=body;
  if(!Number.isSafeInteger(expectedRevision) || expectedRevision<0) throw bad("Refresh this lead before editing");
  if(!Object.keys(input).length || Object.keys(input).some(k=>!["stage","closure_reason","assigned_membership_id","follow_up_at"].includes(k))) throw bad("Invalid lead changes");
  if("stage" in input && !editable.includes(input.stage)) throw bad("This stage is controlled by the transaction workflow");
  if("closure_reason" in input && (input.stage!=="lost" || typeof input.closure_reason!=="string" || !input.closure_reason.trim() || input.closure_reason.length>1000)) throw bad("A valid closure reason is required");
  if(input.stage==="lost" && !input.closure_reason) throw bad("A closure reason is required");
  if("assigned_membership_id" in input && input.assigned_membership_id!==null && (typeof input.assigned_membership_id!=="string" || !uuid.test(input.assigned_membership_id))) throw bad("Invalid assignee");
  if("follow_up_at" in input && input.follow_up_at!==null && (typeof input.follow_up_at!=="string" || !Number.isFinite(Date.parse(input.follow_up_at)))) throw bad("Invalid follow-up time");
  return {expectedRevision,patch:input};
}
export async function editDealerLead(dealer, lead, actor, body) {
  if(!uuid.test(lead)) throw bad("Invalid lead reference");
  const {expectedRevision,patch}=parseLeadEdit(body);
  const {data,error}=await getSupabase().rpc("kayard_dealer_lead_edit",{p_dealer:dealer,p_lead:lead,p_actor:actor,p_expected_revision:expectedRevision,p_patch:patch});
  if(error) {
    const messages={LEAD_NOT_FOUND:[404,"Lead not found"],LEAD_CONFLICT:[409,"This lead has changed. Refresh before editing."],LEAD_STAGE_FORBIDDEN:[409,"This stage is controlled by the transaction workflow"],LEAD_REASON_REQUIRED:[400,"A closure reason is required"],LEAD_ASSIGNEE_INVALID:[409,"Choose an active team member authorised to handle leads"],LEAD_CLOSED:[409,"Closed leads cannot have scheduled follow-ups"]};
    const match=messages[error.message] || (String(error.message).startsWith("Invalid lead stage transition") ? [409,"That stage transition is not allowed"] : null);
    if(match) throw Object.assign(new Error(match[1]),{statusCode:match[0]});
    throw error;
  }
  if (!data || data.id!==lead) throw new Error("Invalid lead update");
  return data;
}
