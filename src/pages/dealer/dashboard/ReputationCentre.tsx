import React, {useEffect,useState} from 'react';
import {getReputation,respondToReview,reportReview} from '../../../services/dealerPlatformApi';
import {Star} from 'lucide-react';

type Review={id:string;name:string;rating:number;text:string|null;vehicle:string|null;date:string|null;verifiedPurchase:boolean;response:string|null;reportPending:boolean|null};
type Result={overall:{rating:number|null;totalReviews:number;verifiedReviews:number};distribution:{stars:number;count:number}[];trends:{month:string;count:number;rating:number|null}[];recentReviews:Review[];pagination:{page:number;limit:number;total:number;pages:number};moderation:{pending:number;rejected:number}|null};
const panel='rounded-xl border border-[#D7E7E4] bg-white p-4';
const field='min-h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[#0A3340]';
const button='min-h-11 rounded-lg border border-[#D7E7E4] px-3 py-2 text-sm font-semibold text-[#12576D] disabled:opacity-50';
const format=(date:string|null)=>date?new Date(date).toLocaleDateString('en-KE'):'Date unavailable';

export default function ReputationCentre(){
  const [search,setSearch]=useState('');const [rating,setRating]=useState('');const [verified,setVerified]=useState('all');
  const [page,setPage]=useState(1);const [version,reload]=useState(0);
  const [data,setData]=useState<Result|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  const [editor,setEditor]=useState<{review:string;action:'respond'|'report';text:string}|null>(null);
  const [saving,setSaving]=useState(false);const [notice,setNotice]=useState('');
  useEffect(()=>{let live=true;setLoading(true);setError('');setData(null);
    getReputation({page,limit:20,search,rating:rating||undefined,verified}).then(r=>{
      if(!live)return;if(!r?.success||!r.data?.overall||!Array.isArray(r.data?.recentReviews)||!r.data?.pagination)throw Error('Invalid review response');
      setData(r.data);
    }).catch(()=>{if(live)setError('Could not load reviews. Your review records have not changed.');}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[page,search,rating,verified,version]);
  const save=async()=>{if(!editor||saving||!editor.text.trim())return;setSaving(true);setNotice('');
    try{const r=await(editor.action==='respond'?respondToReview(editor.review,editor.text):reportReview(editor.review,editor.text));
      if(!r?.success)throw Error();setNotice(editor.action==='respond'?'Response saved.':'Review reported for moderation.');setEditor(null);reload(n=>n+1);
    }catch{setNotice('Could not save this action. Please retry.');}finally{setSaving(false);}
  };
  return <section aria-label="Reputation Centre" className="dcc-operation-panel min-w-0 space-y-4 text-[#0A3340]">
    <header><h2 className="text-xl font-bold">Reputation Centre</h2><p className="text-sm text-[#64748B]">Manage published customer reviews and dealer responses.</p></header>
    {notice&&<p role="status" className={panel}>{notice}</p>}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className={panel}><p className="text-sm text-[#64748B]">Average rating</p><p className="text-2xl font-bold">{data?.overall.rating?.toFixed(1)??'—'} <Star className="inline text-amber-500" size={20}/></p></div>
      <div className={panel}><p className="text-sm text-[#64748B]">Approved reviews</p><p className="text-2xl font-bold">{data?.overall.totalReviews??'—'}</p></div>
      <div className={panel}><p className="text-sm text-[#64748B]">Verified purchases</p><p className="text-2xl font-bold">{data?.overall.verifiedReviews??'—'}</p></div>
    </div>
    {data&&<div className="grid gap-3 lg:grid-cols-2">
      <div className={panel}><h3 className="mb-3 font-bold">Rating distribution</h3>{data.distribution.map(d=><div key={d.stars} className="mb-2 flex items-center gap-3 text-sm"><span className="w-10">{d.stars} ★</span><div className="h-2 flex-1 rounded bg-[#D7E7E4]"><div className="h-2 rounded bg-[#176B87]" style={{width:`${data.overall.totalReviews?d.count/data.overall.totalReviews*100:0}%`}}/></div><span className="w-12 text-right">{d.count}</span></div>)}</div>
      <div className={panel}><h3 className="mb-3 font-bold">Review trends · Last 6 months</h3><div className="space-y-2 text-sm">{data.trends.map(t=><div key={t.month} className="flex justify-between gap-2"><span>{t.month}</span><span>{t.count} reviews · {t.rating===null?'—':t.rating.toFixed(1)+' ★'}</span></div>)}</div></div>
      {data.moderation&&<p className="text-sm text-[#64748B] lg:col-span-2">{data.moderation.pending} awaiting moderation · {data.moderation.rejected} rejected. These reviews are not public.</p>}
    </div>}
    <div className={panel}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px_180px]">
        <label className="text-sm font-semibold">Search reviews<input className={field} value={search} maxLength={120} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Buyer, vehicle or review"/></label>
        <label className="text-sm font-semibold">Rating<select className={field} value={rating} onChange={e=>{setRating(e.target.value);setPage(1);}}><option value="">All ratings</option>{[5,4,3,2,1].map(s=><option key={s} value={s}>{s} stars</option>)}</select></label>
        <label className="text-sm font-semibold">Purchase status<select className={field} value={verified} onChange={e=>{setVerified(e.target.value);setPage(1);}}><option value="all">All reviews</option><option value="true">Verified purchase</option><option value="false">Not verified</option></select></label>
      </div>
      {loading?<p role="status" className="py-5">Loading reviews…</p>:error?<div role="alert" className="py-5"><p>{error}</p><button className={button} onClick={()=>reload(n=>n+1)}>Retry</button></div>:data&&<>
        {data.recentReviews.length===0?<p className="py-5 text-sm text-[#64748B]">No approved reviews match these filters.</p>:<ul className="mt-4 divide-y divide-[#D7E7E4]">{data.recentReviews.map(r=><li key={r.id} className="space-y-2 py-4 break-words">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{r.name}</strong><span className="text-sm">{r.rating} ★ · {format(r.date)}</span></div>
          {r.verifiedPurchase&&<p className="text-xs font-semibold text-[#176B87]">Verified purchase</p>}{r.vehicle&&<p className="text-sm text-[#64748B]">{r.vehicle}</p>}
          <p className="whitespace-pre-wrap text-sm">{r.text||'No written comment'}</p>
          {r.response&&<div className="rounded-lg bg-[#EEF8F6] p-3 text-sm"><strong>Dealer response</strong><p className="whitespace-pre-wrap">{r.response}</p></div>}
          <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>setEditor({review:r.id,action:'respond',text:r.response||''})}>{r.response?'Edit response':'Respond'}</button><button className={button} disabled={!!r.reportPending} onClick={()=>setEditor({review:r.id,action:'report',text:''})}>{r.reportPending?'Reported':'Report review'}</button></div>
          {editor?.review===r.id&&<form onSubmit={e=>{e.preventDefault();void save();}} className="space-y-2">
            <label className="block text-sm font-semibold">{editor.action==='respond'?'Public dealer response':'Reason for reporting'}<textarea className={field} rows={4} required maxLength={editor.action==='respond'?2000:1000} value={editor.text} onChange={e=>setEditor({...editor,text:e.target.value})}/></label>
            <button type="submit" className={button} disabled={saving||!editor.text.trim()}>{saving?'Saving…':'Save'}</button> <button type="button" className={button} disabled={saving} onClick={()=>setEditor(null)}>Cancel</button>
          </form>}
        </li>)}</ul>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#D7E7E4] pt-3"><span className="text-sm">{data.pagination.total} matching reviews · Page {data.pagination.page} of {Math.max(1,data.pagination.pages)}</span><div className="flex gap-2"><button className={button} disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className={button} disabled={page>=data.pagination.pages} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
      </>}
    </div>
  </section>;
}
