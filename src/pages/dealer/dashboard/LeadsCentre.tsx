import React, { useEffect, useRef, useState } from 'react';
import { Search, Clock, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import * as api from '../../../services/dealerPlatformApi';
import LeadConversation from './LeadConversation';

export const STAGES = [
  ['new','New enquiry'],['contacted','Contacted'],['negotiating','Negotiating'],
  ['test_drive','Test drive'],['inspectionBooked','Inspection booked'],['reserved','Reserved'],
  ['escrow_started','Escrow started'],['sold','Sold (recorded)'],['lost','Lost'],
] as const;
const labels: Record<string,string> = Object.fromEntries(STAGES);
const transitions: Record<string,string[]> = {
  new:['contacted','negotiating','lost'], contacted:['negotiating','test_drive','inspectionBooked','lost'],
  negotiating:['test_drive','inspectionBooked','lost'],test_drive:['negotiating','inspectionBooked','lost'],
  inspectionBooked:['negotiating','lost'],lost:['new','contacted','negotiating'],
};
export type Lead = { id:string; stage:string; source?:string; created_at?:string; updated_at?:string;
  lead_revision?:number; last_activity_at?:string; closure_reason?:string; follow_up_at?:string; assigned_membership_id?:string;
  assignee_name?:string; buyer?:{id?:string;name?:string;email?:string}; vehicle?:{id?:string;title?:string;price?:number;reference?:string}; sale_verified?:boolean };
type Page = { items:Lead[]; stats:Record<string,number>; sources:string[]; assignees:{id:string;name:string}[];
  pagination:{page:number;limit:number;total:number;pages:number} };
const dateText = (v?:string) => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('en-KE',{timeZone:'Africa/Nairobi',dateStyle:'medium',timeStyle:'short'}) : '—';
const nullableText=(v:unknown)=>v==null||typeof v==='string';
const validEntity=(v:any,keys:string[])=>v==null||(typeof v==='object'&&!Array.isArray(v)&&keys.every(k=>nullableText(v[k])));
const count = (v:unknown) => typeof v==='number' && Number.isSafeInteger(v) && v>=0;
export function parseLeadPage(body:any):Page {
  const d=body?.data;
  if(body?.success!==true || !d || !Array.isArray(d.items) || d.items.some((l:any)=>!l || typeof l.id!=='string' || typeof l.stage!=='string' || !count(l.lead_revision) || !validEntity(l.buyer,['id','name','email']) || !validEntity(l.vehicle,['id','title','reference']) || !['source','assignee_name','assigned_membership_id','follow_up_at','closure_reason','last_activity_at','updated_at'].every(k=>nullableText(l[k]))) ||
    new Set(d.items.map((l:Lead)=>l.id)).size!==d.items.length || !d.stats ||
    !['total','open','completed',...STAGES.map(([s])=>s)].every(s=>count(d.stats[s])) ||
    !Array.isArray(d.sources)||d.sources.some((s:any)=>typeof s!=='string')||
    !Array.isArray(d.assignees)||d.assignees.some((a:any)=>!a || typeof a.id!=='string'||typeof a.name!=='string')||
    !d.pagination || !['page','limit','total','pages'].every(k=>count(d.pagination[k])) ||
    d.pagination.page<1 || d.pagination.limit<1 || d.items.length>d.pagination.limit ||
    d.pagination.pages!==Math.ceil(d.pagination.total/d.pagination.limit)) throw new Error('Invalid leads response');
  return d;
}
const field='min-h-11 min-w-0 w-full rounded-lg border border-[#B9D3CF] bg-white px-3 py-2 text-sm text-[#0A3340] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]';
const button='min-h-11 rounded-lg border border-[#B9D3CF] px-3 py-2 text-sm font-semibold text-[#176B87] hover:bg-[#EEF7F5] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]';
const primary=button+' bg-[#176B87] !text-white hover:!bg-[#12576D]';
const errorText=(e:any)=> e?.response?.status===403||e?.status===403?'You do not have permission to view your leads.': 'Could not load your leads. Please try again.';
const actionText=(e:any)=>e?.response?.status===409||e?.status===409?'This lead changed or the action is no longer valid. Refresh and try again.':'Could not save the lead change. Please try again.';
const stageLabel=(stage:string)=>labels[stage]||'Other stage';
const status=(l:Lead)=> !l.follow_up_at||['sold','lost'].includes(l.stage)?null:Date.parse(l.follow_up_at)<=Date.now()?'Due':'Scheduled';
const initials=(s?:string)=>s?.trim().split(/\s+/).slice(0,2).map(x=>x.charAt(0).toUpperCase()).join('')||'?';
const emptyFilters={search:'',stage:'',source:'',from:'',to:'',followUp:'',sort:'newest'};

function LeadDetails({lead,assignees,busy,onClose,onEdit,onReply}: {lead:Lead;assignees:Page['assignees'];busy:boolean;onClose:()=>void;onEdit:(patch:Record<string,unknown>)=>Promise<boolean>;onReply:()=>void}) {
  const [next,setNext]=useState('');
  const [reason,setReason]=useState('');
  const [assignee,setAssignee]=useState(lead.assigned_membership_id||'');
  const [follow,setFollow]=useState('');
  const [activities,setActivities]=useState<any[]|null>(null);
  const [historyError,setHistoryError]=useState(false);
  const [historyRev,setHistoryRev]=useState(0);
  const [reply,setReply]=useState(false);
  useEffect(()=>{let active=true;setActivities(null);setHistoryError(false);
    Promise.resolve().then(()=>api.getLeadActivities(lead.id)).then(b=>{if(!Array.isArray(b?.data?.items)||b.success!==true) throw new Error('Invalid history');if(active)setActivities(b.data.items);}).catch(()=>{if(active)setHistoryError(true);});
    return()=>{active=false};
  },[lead.id,lead.lead_revision,historyRev]);
  useEffect(()=>{setAssignee(lead.assigned_membership_id||'');setNext('');setReason('');},[lead.lead_revision,lead.assigned_membership_id]);
  const refreshHistory=()=>{setHistoryRev(v=>v+1);onReply();};
  const options=transitions[lead.stage]||[];
  return <section aria-label="Lead details" data-testid="lead-details" className="min-w-0 rounded-xl border border-[#B9D3CF] bg-white p-4 space-y-4">
    <div className="flex items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#DDF4F0] font-bold text-[#12576D]">{initials(lead.buyer?.name)}</div>
      <div className="min-w-0 flex-1"><h3 className="text-lg font-bold break-words text-[#0A3340]">{lead.buyer?.name||'Buyer unavailable'}</h3><p className="text-sm break-words text-[#475569]">{lead.buyer?.email||'Email unavailable'}</p></div>
      <button type="button" className={button} onClick={onClose} aria-label="Close lead details"><X className="h-4 w-4"/></button>
    </div>
    <div className="rounded-lg bg-[#F6FAF9] p-3 text-sm space-y-1"><p className="font-bold break-words">{lead.vehicle?.title||'Vehicle unavailable'}</p>
      {lead.vehicle?.price!=null && Number.isFinite(Number(lead.vehicle.price)) && <p className="font-semibold">KES {Number(lead.vehicle.price).toLocaleString('en-KE')}</p>}
      {lead.vehicle?.id && <p className="break-all text-xs text-[#475569]">Vehicle reference: {lead.vehicle.reference||lead.vehicle.id}</p>}
      <p>{stageLabel(lead.stage)} · {lead.source||'Source unavailable'}</p>
      {lead.stage==='sold'&&<p>{lead.sale_verified?'Released escrow verified':'Released escrow not verified'}</p>}
      {lead.vehicle?.id&&<a className="inline-block font-semibold text-[#176B87] underline" href={'/cars/'+encodeURIComponent(lead.vehicle.id)} target="_blank" rel="noreferrer">View vehicle</a>}<p className="text-xs">Last activity: {dateText(lead.last_activity_at)}</p>
      {lead.closure_reason&&<p className="break-words">Closure reason: {lead.closure_reason}</p>}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <form onSubmit={async e=>{e.preventDefault();if(await onEdit({stage:next,...(next==='lost'?{closure_reason:reason.trim()}:{})})){setNext('');setReason('');}}} className="space-y-2">
        <label className="block text-sm font-semibold">Update stage<select className={field} value={next} onChange={e=>setNext(e.target.value)} disabled={!options.length||busy}><option value="">Choose stage</option>{options.map(s=><option key={s} value={s}>{stageLabel(s)}</option>)}</select></label>
        {next==='lost'&&<label className="block text-sm font-semibold">Closure reason<textarea required maxLength={1000} className={field} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
        <button className={primary} disabled={busy||!next||(next==='lost'&&!reason.trim())}>Save stage</button>
        {!options.length&&<p className="text-xs text-[#475569]">This stage is controlled by the authorised transaction workflow.</p>}
      </form>
      <form onSubmit={e=>{e.preventDefault();void onEdit({assigned_membership_id:assignee||null});}} className="space-y-2">
        <label className="block text-sm font-semibold">Responsible team member<select className={field} value={assignee} onChange={e=>setAssignee(e.target.value)} disabled={busy}><option value="">Unassigned</option>{lead.assigned_membership_id&&!assignees.some(a=>a.id===lead.assigned_membership_id)&&<option disabled value={lead.assigned_membership_id}>Former / unavailable assignee</option>}{assignees.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <button className={button} disabled={busy||assignee===(lead.assigned_membership_id||'')}>Save assignment</button>
      </form>
      <form onSubmit={e=>{e.preventDefault();if(follow)void onEdit({follow_up_at:new Date(follow+(follow.length===16?':00':'')+'+03:00').toISOString()});}} className="space-y-2 sm:col-span-2">
        <p className="text-sm font-semibold">Follow-up: {dateText(lead.follow_up_at)} {status(lead)&&'· '+status(lead)}</p>
        <label className="block text-sm font-semibold">Schedule follow-up (Nairobi time)<input type="datetime-local" className={field} value={follow} onChange={e=>setFollow(e.target.value)} disabled={busy||['sold','lost'].includes(lead.stage)}/></label>
        <div className="flex flex-wrap gap-2"><button className={button} disabled={busy||!follow||['sold','lost'].includes(lead.stage)}>Save follow-up</button>{lead.follow_up_at&&<button type="button" className={button} disabled={busy} onClick={()=>void onEdit({follow_up_at:null})}>Clear follow-up</button>}</div>
        <p className="text-xs text-[#475569]">Follow-up dates appear in this workspace; no external reminder delivery is implied.</p>
      </form>
    </div>
    {lead.source==='chat' ? <><button type="button" className={button} aria-expanded={reply} onClick={()=>setReply(v=>!v)}>{reply?'Close conversation':'Reply to enquiry'}</button>{reply&&<LeadConversation key={lead.id} leadId={lead.id} buyerId={lead.buyer?.id} buyerName={lead.buyer?.name} onReplied={refreshHistory}/>}</>:<p className="text-sm text-[#475569]">No linked chat conversation.</p>}
    <h4 className="font-bold text-[#0A3340]">Activity and follow-up history</h4>
    {historyError?<p role="alert" className="text-sm">History unavailable. <button type="button" className={button} onClick={()=>setHistoryRev(v=>v+1)}>Retry</button></p>:activities===null?<p role="status" className="text-sm">Loading history…</p>:activities.length===0?<p className="text-sm">No recorded activity.</p>:<ol className="max-h-64 overflow-auto space-y-2">{activities.map((a,i)=><li key={a.id||i} className="border-l-2 border-[#B9D3CF] pl-3 text-sm break-words"><p className="font-medium">{a.description||'Lead activity'}</p><p className="text-xs text-[#475569]">{dateText(a.created_at||a.createdAt)}</p>{a.metadata?.closureReason&&<p>{a.metadata.closureReason}</p>}{a.metadata?.dueAt&&<p>Due: {dateText(a.metadata.dueAt)}</p>}</li>)}</ol>}
    {activities?.length===100&&<p className="text-xs text-[#475569]">Showing the 100 most recent recorded activities.</p>}
  </section>;
}

export default function LeadsCentre({view,onView,sessionKey}:{view:'list'|'pipeline';onView:(v:'list'|'pipeline')=>void;sessionKey:string}) {
  const [filters,setFilters]=useState(emptyFilters);
  const [searchInput,setSearchInput]=useState('');
  const [page,setPage]=useState(1);
  const [data,setData]=useState<Page|null>(null);
  const [error,setError]=useState('');
  const [actionError,setActionError]=useState('');
  const [selected,setSelected]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [rev,setRev]=useState(0);
  const live=useRef(true);const lock=useRef(false);const request=useRef(0);
  useEffect(()=>{live.current=true;return()=>{live.current=false;request.current+=1;};},[sessionKey]);
  useEffect(()=>{
    const token=++request.current;
    setLoading(true);setError('');
    Promise.resolve().then(()=>api.getLeads({...Object.fromEntries(Object.entries(filters).filter(([,v])=>v!=='')),page,limit:25})).then(body=>{
      const next=parseLeadPage(body);
      if(!live.current||token!==request.current)return;
      if(next.pagination.page!==page)throw new Error('Invalid page');
      if(page>Math.max(1,next.pagination.pages)){setPage(Math.max(1,next.pagination.pages));return;}
      setData(next);
    }).catch(e=>{if(live.current&&token===request.current){setError(errorText(e));setData(null);}}).finally(()=>{if(live.current&&token===request.current)setLoading(false);});
    return()=>{request.current+=1;};
  },[filters,page,rev,sessionKey]);
  const updateFilter=(key:keyof typeof filters,value:string)=>{setLoading(true);setSelected(null);setPage(1);setFilters(f=>({...f,[key]:value}));};
  const refresh=()=>setRev(v=>v+1);
  const lead=data?.items.find(l=>l.id===selected);
  const detailRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(selected&&detailRef.current){detailRef.current.focus({preventScroll:true});detailRef.current.scrollIntoView?.({block:'start'});}},[selected]);
  const edit=async(patch:Record<string,unknown>)=>{
    if(loading||!lead||!count(lead.lead_revision)||lock.current)return false;
    lock.current=true;setBusy(true);setActionError('');
    try{
      const body=await api.updateLead(lead.id,{...patch,expectedRevision:lead.lead_revision});
      if(body?.success!==true||body?.data?.id!==lead.id||!count(body?.data?.lead_revision)||body.data.lead_revision<=lead.lead_revision!)throw new Error('Invalid update');
      if(live.current)refresh();
      return true;
    }catch(e){if(live.current){setActionError(actionText(e));refresh();}return false;}
    finally{lock.current=false;if(live.current)setBusy(false);}
  };
  const card=(l:Lead)=> <button type="button" key={l.id} onClick={()=>{setSelected(l.id);setActionError('');}} className="w-full min-w-0 rounded-lg border border-[#D7E7E4] bg-white p-3 text-left hover:border-[#176B87] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]"><p className="font-semibold text-sm break-words">{l.buyer?.name||'Buyer unavailable'}</p><p className="text-xs text-[#475569] break-words">{l.vehicle?.title||'Vehicle unavailable'}</p><p className="mt-1 text-xs">{l.assignee_name||'Unassigned / unavailable'}{status(l)&&' · '+status(l)}</p></button>;
  return <div className="space-y-4 min-w-0" data-testid="leads-centre">
    <section aria-label="Lead totals" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{[['open','Open leads'],['new','New enquiries'],['contacted','Contacted'],['negotiating','Negotiating'],['reserved','Reserved'],['completed','Completed sales (released escrow)']].map(([k,label])=><div key={k} className="rounded-xl border border-[#D7E7E4] bg-white p-3"><p className="text-xs font-medium text-[#475569]">{label}</p><p className="text-xl font-bold text-[#0A3340]">{data?.stats[k]??'—'}</p></div>)}</section>
    {lead&&!error&&<div ref={detailRef} tabIndex={-1} className="outline-none scroll-mt-20"><LeadDetails key={lead.id} lead={lead} assignees={data!.assignees} busy={busy||loading} onClose={()=>setSelected(null)} onEdit={edit} onReply={refresh}/></div>}
    <section className="rounded-xl border border-[#D7E7E4] bg-white p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div role="tablist" aria-label="Leads view" className="inline-flex rounded-lg bg-[#EEF7F5] p-1" data-testid="lead-view-switch">{([['list','List view'],['pipeline','Sales pipeline']] as const).map(([v,label])=><button type="button" role="tab" aria-selected={view===v} data-testid={'lead-view-'+v} key={v} onClick={()=>onView(v)} className={view===v?primary:button}>{label}</button>)}</div><button type="button" className={button} onClick={refresh}><RefreshCw className="mr-1 inline h-4 w-4"/> Refresh</button></div>
      <form onSubmit={e=>{e.preventDefault();updateFilter('search',searchInput.trim());}} className="flex flex-wrap gap-2"><label className="min-w-[180px] flex-1"><span className="sr-only">Search leads</span><input className={field} maxLength={120} value={searchInput} onChange={e=>setSearchInput(e.target.value)} placeholder="Buyer, email, vehicle or reference"/></label><button className={button}><Search className="mr-1 inline h-4 w-4"/> Search</button></form>
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-3">
        {([['stage','Stage',[['','All stages'],...STAGES]],['source','Source',[['','All sources'],...(data?.sources||[]).map(x=>[x,x])]],['followUp','Follow-up',[['','All follow-ups'],['due','Due'],['upcoming','Upcoming'],['none','Not scheduled']]],['sort','Sort',[['newest','Newest'],['oldest','Oldest'],['activity','Last activity']]]] as [keyof typeof filters,string,readonly (readonly string[])[]][]).map(([key,label,opts])=><label key={key} className="min-w-0 text-xs font-semibold">{label}<select className={field} value={filters[key]} onChange={e=>updateFilter(key,e.target.value)}>{opts.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>)}
        {(['from','to'] as const).map(k=><label key={k} className="min-w-0 text-xs font-semibold">{k==='from'?'Enquiry date from':'Enquiry date to'}<input type="date" className={field} value={filters[k]} onChange={e=>updateFilter(k,e.target.value)}/></label>)}
      </div>
      <button type="button" className={button} onClick={()=>{setFilters(emptyFilters);setSearchInput('');setPage(1);setSelected(null);}}>Clear filters</button>
      {actionError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
      {loading?<p role="status" className="py-10 text-center text-sm">Loading leads…</p>:error?<p role="alert" className="py-5 text-sm">{error} <button type="button" className={button} onClick={refresh}>Try Again</button></p>:data&&<>
        <p className="text-sm text-[#475569]">{data.pagination.total} matching leads · Page {page} of {Math.max(1,data.pagination.pages)}</p>
        {data.items.length===0?<p className="py-10 text-center text-sm">No leads match these filters.</p>:view==='list'?<div className="grid gap-2" aria-label="Lead list">{data.items.map(l=><button type="button" key={l.id} onClick={()=>{setSelected(l.id);setActionError('');}} className="grid w-full min-w-0 grid-cols-1 gap-2 rounded-lg border border-[#D7E7E4] p-3 text-left hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87] sm:grid-cols-2 xl:grid-cols-4"><div className="flex min-w-0 gap-2"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DDF4F0] text-sm font-bold">{initials(l.buyer?.name)}</span><div className="min-w-0"><p className="font-bold text-sm break-words">{l.buyer?.name||'Buyer unavailable'}</p><p className="text-xs text-[#475569] break-all">{l.buyer?.email||'Email unavailable'}</p></div></div><div className="min-w-0"><p className="text-sm font-semibold break-words">{l.vehicle?.title||'Vehicle unavailable'}</p><p className="text-xs text-[#475569]">{l.source||'Source unavailable'}</p></div><div><span className="inline-block rounded-full bg-[#DDF4F0] px-2 py-1 text-xs font-semibold">{stageLabel(l.stage)}</span>{l.stage==='sold'&&<p className="text-xs">{l.sale_verified?'Released escrow verified':'Completion unverified'}</p>}<p className="mt-1 text-xs">{l.assignee_name||'Unassigned / unavailable'}</p></div><div className="text-xs text-[#475569]"><Clock className="inline h-3 w-3"/> {dateText(l.last_activity_at)}{status(l)&&<p className="font-semibold">{status(l)} follow-up</p>}</div></button>)}</div>:<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Sales pipeline">{[...STAGES,...(data.items.some(l=>!labels[l.stage])?[['other','Other stage']] as const:[])].map(([k,label])=>{const rows=data.items.filter(l=>k==='other'?!labels[l.stage]:l.stage===k);return <section key={k} className="rounded-lg bg-[#F6FAF9] p-3 min-w-0"><h4 className="font-semibold text-sm flex justify-between gap-2">{label}<span className="text-xs">{rows.length} on page</span></h4><div className="mt-2 space-y-2">{rows.length?rows.map(card):<p className="text-xs text-[#475569]">No matching leads on this page.</p>}</div></section>;})}</div>}
        <div className="flex justify-between gap-2"><button type="button" className={button} disabled={busy||page<=1} onClick={()=>{setSelected(null);setPage(p=>p-1);}}><ChevronLeft className="inline h-4 w-4"/> Previous</button><button type="button" className={button} disabled={busy||page>=data.pagination.pages} onClick={()=>{setSelected(null);setPage(p=>p+1);}}>Next <ChevronRight className="inline h-4 w-4"/></button></div>
      </>}
    </section>
  </div>;
}
