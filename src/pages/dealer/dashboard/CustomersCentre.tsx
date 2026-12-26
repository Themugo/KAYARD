import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react';
import * as dealerApi from '../../../services/dealerPlatformApi';
import LeadConversation from './LeadConversation';

type Customer = { id: string; name: string | null; email: string | null; phone: string | null; purchases: number; totalSpent: number | null; firstPurchaseAt: string | null; lastPurchaseAt: string | null };
type Pagination = { page: number; limit: number; total: number; pages: number };
type Directory = { items: Customer[]; pagination: Pagination; stats: { total: number; repeat: number; newThisMonth: number | null; completedPurchases: number; unknownFirstPurchaseDates: number; lifetimeValue: number | null }; coverage: { releasedEscrows: number; marketplacePurchases: number; completedAuctions: number } };
type Kind = 'all' | 'purchase' | 'enquiry' | 'conversation' | 'feedback';
type HistoryEvent = { id: string; type: Exclude<Kind, 'all'>; date: string | null; title?: string; source?: string; stage?: string; amount?: number | null; vehicleReference?: string; vehicleId?: string; paymentId?: string; purchaseOutcomeId?: string; auctionOutcomeId?: string; leadId?: string; messageCount?: number | null; rating?: number; comment?: string };
type History = { customerId: string; customer: Customer; events: HistoryEvent[]; pagination: Pagination; counts: Record<Exclude<Kind,'all'>,number> };
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const amount = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const customer = (c: any) => c && typeof c.id === 'string' && count(c.purchases) && c.purchases > 0 && amount(c.totalSpent);
const pagination = (p: any) => p && ['page','limit','total','pages'].every(k => count(p[k])) && p.page > 0 && p.limit > 0 && p.limit <= 100;
export function parseCustomers(body: any): Directory {
  const d = body?.data;
  if (body?.success !== true || !d || !Array.isArray(d.items) || !d.items.every(customer) || !pagination(d.pagination) ||
      !d.stats || !['total','repeat','completedPurchases','unknownFirstPurchaseDates'].every(k => count(d.stats[k])) ||
      !(d.stats.newThisMonth === null || count(d.stats.newThisMonth)) || !amount(d.stats.lifetimeValue) ||
      !d.coverage || !['releasedEscrows','marketplacePurchases','completedAuctions'].every(k => count(d.coverage[k]))) throw new Error('Invalid customer directory');
  return d;
}
export function parseHistory(body: any, id: string): History {
  const d = body?.data;
  if (body?.success !== true || !d || d.customerId !== id || !customer(d.customer) || d.customer.id !== id ||
      !pagination(d.pagination) || !Array.isArray(d.events) || !d.events.every((e: any) => e && typeof e.id === 'string' && ['purchase','enquiry','conversation','feedback'].includes(e.type)) ||
      !d.counts || !['purchase','enquiry','conversation','feedback'].every(k => count(d.counts[k]))) throw new Error('Invalid customer history');
  return d;
}
const field = 'w-full min-w-0 rounded-lg border border-[#B9D3CF] bg-white px-3 py-2.5 text-sm text-[#0A3340] min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#B9D3CF] bg-white px-3 py-2 text-sm font-semibold text-[#176B87] hover:bg-[#F6FAF9] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]';
const primary = button + ' !bg-[#176B87] !text-white';
const money = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n) ? 'KES ' + n.toLocaleString('en-KE', { maximumFractionDigits: 2 }) : 'Unavailable';
const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeZone:'Africa/Nairobi'}).format(new Date(value)) : 'Date unavailable';
const number = (v: number | null | undefined) => count(v) ? v.toLocaleString('en-KE') : 'Unavailable';
const initials = (name: string | null) => (name || 'Buyer').trim().split(/\s+/).slice(0,2).map(w => w[0]?.toUpperCase()).join('') || 'B';
const sourceLabel = (s?: string) => ({released_escrow:'Released escrow',marketplace_purchase:'Completed marketplace purchase',completed_auction:'Completed auction (recorded settlement)'}[s || ''] || s || 'Source unavailable');
const kindLabel = { purchase:'Purchase', enquiry:'Enquiry', conversation:'Conversation', feedback:'Feedback' };
const failure = (error: any, fallback: string) => error?.response?.status === 403 ? 'Your dealership has not given you access to customers.' : error?.response?.status === 404 ? 'Customer no longer available in this dealership.' : fallback;

function Pager({ data, onPage, label }: { data: Pagination; onPage: (n: number) => void; label: string }) {
  return <div className="flex flex-wrap items-center justify-between gap-2" aria-label={label}>
    <button className={button} disabled={data.page<=1} onClick={()=>onPage(data.page-1)}><ChevronLeft size={16}/> Previous</button>
    <span className="text-xs text-[#475569]">Page {data.page} of {Math.max(1,data.pages)} · {number(data.total)} records</span>
    <button className={button} disabled={data.page>=data.pages} onClick={()=>onPage(data.page+1)}>Next <ChevronRight size={16}/></button>
  </div>;
}

function Profile({ id, onClose }: { id: string; onClose: () => void }) {
  const [kind,setKind] = useState<Kind>('all');
  const [page,setPage] = useState(1);
  const [retry,setRetry] = useState(0);
  const [chat,setChat] = useState<string|null>(null);
  const key = [id,kind,page,retry].join(':');
  const [result,setResult] = useState<{key:string;data?:History;error?:string}>({key:''});
  const ref = useRef<HTMLElement>(null);
  useEffect(()=>{ref.current?.focus({preventScroll:true});ref.current?.scrollIntoView?.({block:'start'});},[]);
  useEffect(()=>{
    let live=true;
    setChat(null);
    dealerApi.getCustomerTimeline(id,{kind,page,limit:20}).then(body=>{const data=parseHistory(body,id);if(live)setResult({key,data});})
      .catch(e=>{if(live)setResult({key,error:failure(e,'Could not load customer history.')});});
    return()=>{live=false;};
  },[id,kind,page,retry,key]);
  const d=result.key===key?result.data:undefined, error=result.key===key?result.error:undefined;
  return <section ref={ref} tabIndex={-1} className="scroll-mt-20 min-w-0 rounded-xl border border-[#B9D3CF] bg-white p-4 space-y-4 outline-none" aria-label="Customer profile">
    <div className="flex gap-3 items-start justify-between"><div className="min-w-0"><h3 className="text-lg font-bold break-words text-[#0A3340]">{d?.customer.name || 'Customer profile'}</h3>{d&&<div className="text-sm text-[#475569] break-all">{d.customer.email || 'Email unavailable'}<p>{d.customer.phone || 'Phone unavailable'}</p></div>}</div>
      <button className={button} onClick={onClose} aria-label="Close customer profile"><X size={18}/></button></div>
    {error?<div role="alert"><p>{error}</p><button className={button} onClick={()=>setRetry(n=>n+1)}>Try again</button></div>:!d?<p role="status">Loading customer history…</p>:<>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-[#F6FAF9] p-3"><p className="text-xs text-[#475569]">Completed purchases</p><p className="font-bold">{number(d.customer.purchases)}</p></div>
        <div className="rounded-lg bg-[#F6FAF9] p-3"><p className="text-xs text-[#475569]">Recorded spend</p><p className="font-bold break-words">{money(d.customer.totalSpent)}</p></div>
        <div className="rounded-lg bg-[#F6FAF9] p-3"><p className="text-xs text-[#475569]">First recorded purchase</p><p className="font-bold">{date(d.customer.firstPurchaseAt)}</p></div>
      </div>
      <h4 className="font-bold text-[#0A3340]">Relationship history</h4>
      <label className="block text-xs font-semibold">Activity type<select className={field} value={kind} onChange={e=>{setKind(e.target.value as Kind);setPage(1);}}>
        <option value="all">All activity</option>{Object.entries(kindLabel).map(([k,label])=><option key={k} value={k}>{label} ({number(d.counts[k as Exclude<Kind,'all'>])})</option>)}
      </select></label>
      {!d.events.length?<p className="py-6 text-sm text-[#475569]">No matching activity records.</p>:<ul className="space-y-2">{d.events.map(e=><li className="min-w-0 rounded-lg border border-[#D7E7E4] p-3 text-sm space-y-1" key={e.type+':'+e.id}>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-[#E6F4F1] px-2 py-1 text-xs font-semibold">{kindLabel[e.type]}</span><span className="text-xs text-[#475569]">{date(e.date)}</span></div>
        <h5 className="font-semibold break-words text-[#0A3340]">{e.title || 'Recorded activity'}</h5>
        {e.type==='purchase'&&<><p>{sourceLabel(e.source)} · {money(e.amount)}</p><p className="text-xs break-all text-[#475569]">Transaction reference: {e.id}</p>{e.vehicleReference&&<p className="text-xs break-all">Vehicle reference: {e.vehicleReference}</p>}{e.purchaseOutcomeId&&e.purchaseOutcomeId!==e.id&&<p className="text-xs break-all">Purchase outcome: {e.purchaseOutcomeId}</p>}{e.auctionOutcomeId&&e.auctionOutcomeId!==e.id&&<p className="text-xs break-all">Auction outcome: {e.auctionOutcomeId}</p>}{e.vehicleId&&<a className="block underline font-semibold text-[#176B87]" href={'/cars/'+encodeURIComponent(e.vehicleId)} target="_blank" rel="noreferrer">View vehicle</a>}</>}
        {e.type==='enquiry'&&<p className="break-words text-[#475569]">{e.stage || 'Stage unavailable'} · {e.source || 'Source unavailable'}</p>}
        {e.type==='conversation'&&<><p>{number(e.messageCount)} messages recorded</p>{e.leadId?<><button className={button} aria-expanded={chat===e.leadId} onClick={()=>setChat(chat===e.leadId?null:e.leadId!)}>{chat===e.leadId?'Close conversation':'Open conversation'}</button>{chat===e.leadId&&<LeadConversation key={e.leadId} leadId={e.leadId} buyerId={id} buyerName={d.customer.name || 'Buyer'}/>}</>:<p className="text-xs text-[#475569]">No linked lead conversation is available in this workspace.</p>}</>}
        {e.type==='feedback'&&<><p>{typeof e.rating==='number'?e.rating+'/5':'Rating unavailable'}</p>{e.comment&&<p className="break-words whitespace-pre-wrap">{e.comment}</p>}</>}
      </li>)}</ul>}
      <Pager data={d.pagination} onPage={setPage} label="Customer history pagination"/>
    </>}
  </section>;
}

function DirectoryPanel() {
  const [searchInput,setSearchInput]=useState(''),[search,setSearch]=useState('');
  const [filter,setFilter]=useState('all'),[sort,setSort]=useState('recent'),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
  const [selected,setSelected]=useState<string|null>(null);
  const key=JSON.stringify([search,filter,sort,page,retry]);
  const [result,setResult]=useState<{key:string;data?:Directory;error?:string}>({key:''});
  useEffect(()=>{
    let live=true;
    dealerApi.getCustomers({search,filter,sort,page,limit:20}).then(body=>{const data=parseCustomers(body);if(live)setResult({key,data});})
      .catch(e=>{if(live)setResult({key,error:failure(e,'Could not load customers.')});});
    return()=>{live=false;};
  },[key,search,filter,sort,page,retry]);
  const d=result.key===key?result.data:undefined,error=result.key===key?result.error:undefined;
  const reset=()=>{setPage(1);setSelected(null);};
  return <div data-testid="customers-centre" className="space-y-4 min-w-0">
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" aria-label="Customer totals">
      {[['Customers',d?.stats.total],['Repeat customers',d?.stats.repeat],['New this month',d?.stats.newThisMonth],['Completed purchases',d?.stats.completedPurchases]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-[#D7E7E4] bg-white p-3 min-w-0"><p className="text-xs text-[#475569] break-words">{label}</p><p className="text-lg font-bold break-words text-[#0A3340]">{number(value as number|null|undefined)}</p></div>)}
    </div>
    <p className="text-xs text-[#475569]">Recorded completed purchases only: released escrow, completed marketplace purchases and reconciled completed auctions. Off-platform or unverified sales are not included. Spend is recorded buyer purchase value, not dealership revenue.</p>
    {d&&d.stats.unknownFirstPurchaseDates>0&&<p className="text-xs text-[#475569]">New this month is unavailable because some first purchase dates are missing.</p>}
    {selected&&<Profile key={selected} id={selected} onClose={()=>setSelected(null)}/>}
    <section aria-label="Customer directory" className="rounded-xl border border-[#D7E7E4] bg-white p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold text-[#0A3340]">Customer directory</h3><button className={button} onClick={()=>{setSelected(null);setRetry(n=>n+1);}}><RefreshCw size={16}/> Refresh</button></div>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setSearch(searchInput.trim());reset();}}>
        <label className="min-w-[180px] flex-1"><span className="sr-only">Search customers</span><input className={field} value={searchInput} maxLength={120} onChange={e=>setSearchInput(e.target.value)} placeholder="Name, email, phone or vehicle reference"/></label><button className={primary}><Search size={16}/> Search</button>
      </form>
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
        <label className="text-xs font-semibold">Customer type<select className={field} value={filter} onChange={e=>{setFilter(e.target.value);reset();}}><option value="all">All customers</option><option value="repeat">Repeat customers</option><option value="new">Known new this month</option></select></label>
        <label className="text-xs font-semibold">Sort by<select className={field} value={sort} onChange={e=>{setSort(e.target.value);reset();}}><option value="recent">Recent purchase</option><option value="name">Buyer name</option><option value="spend">Recorded spend</option><option value="purchases">Completed purchases</option></select></label>
      </div>
      <button className={button} onClick={()=>{setSearchInput('');setSearch('');setFilter('all');setSort('recent');reset();}}>Clear filters</button>
      {error?<div role="alert"><p>{error}</p><button className={button} onClick={()=>setRetry(n=>n+1)}>Try Again</button></div>:!d?<p role="status" className="py-8 text-center text-sm">Loading customers…</p>:<>
        <p className="text-xs text-[#475569]">{number(d.pagination.total)} matching {d.pagination.total===1?'customer':'customers'}</p>
        {d.items.length===0?<p className="py-8 text-center text-sm text-[#475569]">No customers match these filters. Customers appear when a recorded purchase completes.</p>:<div className="space-y-2">{d.items.map(c=><button key={c.id} type="button" className="w-full min-w-0 rounded-lg border border-[#D7E7E4] p-3 text-left grid grid-cols-1 gap-2 sm:grid-cols-3 hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]" onClick={()=>setSelected(c.id)}>
          <div className="flex min-w-0 gap-2"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DDF4F0] text-sm font-bold">{initials(c.name)}</span><div className="min-w-0"><p className="font-bold text-sm break-words">{c.name||'Buyer unavailable'}</p><p className="text-xs text-[#475569] break-all">{c.email||'Email unavailable'}</p></div></div>
          <div className="text-sm"><p className="font-semibold">{number(c.purchases)} completed {c.purchases===1?'purchase':'purchases'}</p><p className="text-xs text-[#475569]">Last: {date(c.lastPurchaseAt)}</p></div>
          <div className="min-w-0 sm:text-right"><p className="font-bold text-[#0A3340] break-words">{money(c.totalSpent)}</p><p className="text-xs text-[#475569]">Recorded spend</p></div>
        </button>)}</div>}
        <Pager data={d.pagination} onPage={n=>{setSelected(null);setPage(n);}} label="Customer directory pagination"/>
      </>}
    </section>
  </div>;
}
/** A session change unmounts the entire projection, including pending profile/chat requests. */
export default function CustomersCentre({ sessionKey }: { sessionKey: string }) {
  return <DirectoryPanel key={sessionKey}/>;
}
