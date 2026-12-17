import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, RotateCcw, Activity, FileText, ShieldCheck, Send, Mail, MessageSquare, Smartphone, Power, CheckCircle2 } from 'lucide-react';
import { adminAPI } from '../../api/api.exports';
import AdminAuctionEmailOps from './AdminAuctionEmailOps';

const unwrap = (x) => x?.data ?? x;
const pct = (n) => (n === null || n === undefined || n === '' || !Number.isFinite(Number(n)) ? 'Unavailable' : `${Number(n).toFixed(1)}%`);

const asList = (value) => (Array.isArray(value) ? value : []);

export default function AdminCommunications() {
  const [templates, setTemplates] = useState([]);
  const [analytics, setAnalytics] = useState([]);
  const [health, setHealth] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [rollout, setRollout] = useState({ channels: [], events: [] });
  const [tab, setTab] = useState('email');
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true); setError('');
    try {
      const [t, a, h, r, ro] = await Promise.all([
        adminAPI.communicationTemplates(),
        adminAPI.communicationAnalytics({ hours: 24 }),
        adminAPI.communicationProviderHealth(),
        adminAPI.communicationHistory({ limit: 50 }),
        adminAPI.communicationRollout(),
      ]);
      if (sequence !== loadSequence.current) return;
      setTemplates(asList(unwrap(t))); setAnalytics(asList(unwrap(a))); setHealth(asList(unwrap(h))); setHistory(asList(unwrap(r))); { const rollout = unwrap(ro) || {}; setRollout({ channels: Array.isArray(rollout.channels) ? rollout.channels : [], events: Array.isArray(rollout.events) ? rollout.events : [] }); }
    } catch (e) { if (sequence === loadSequence.current) setError(e?.response?.data?.message || e?.message || 'Communications control plane could not be loaded.'); }
    finally { if (sequence === loadSequence.current) setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggleChannel = async (channel, enabled) => {
    setBusy(`channel:${channel}`); setError('');
    try { await adminAPI.updateCommunicationChannelControl(channel, enabled); await load(); }
    catch (e) { setError(e?.message || 'Channel control update failed.'); }
    finally { setBusy(''); }
  };

  const toggleEvent = async (eventType, channel, enabled) => {
    setBusy(`event:${eventType}:${channel}`); setError('');
    try { await adminAPI.updateCommunicationEventControl(eventType, channel, enabled); await load(); }
    catch (e) { setError(e?.message || 'Event control update failed.'); }
    finally { setBusy(''); }
  };

  const retry = async (id) => {
    setBusy(id); setError('');
    try { await adminAPI.retryCommunication(id); await load(); }
    catch (e) { setError(e?.message || 'Retry rejected by the server.'); }
    finally { setBusy(''); }
  };

  return <div className="p-6 space-y-6">
    <div className="flex items-start justify-between gap-4">
      <div><div className="text-xs uppercase tracking-[.18em] text-[#64748B] font-bold">Communications Control Plane</div><h1 className="text-2xl font-black text-[#0A3340] mt-1">Messaging Operations</h1><p className="text-sm text-[#64748B] mt-1">Templates, consent, delivery health, retries and the authoritative communication ledger.</p></div>
      <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border bg-white text-sm font-bold"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/>Refresh</button>
    </div>
    {error && <div className="p-3 rounded-lg border border-[#BDE5DE] bg-[#F3FAF9] text-[#0A3340] text-sm">{error}</div>}
    <section className="bg-white border rounded-xl overflow-hidden">
      <div className="p-5 border-b"><div className="text-xs uppercase tracking-[.18em] text-[#64748B] font-bold">Launch Controls</div><h2 className="text-lg font-black mt-1">What KAYARD.KE is allowed to send</h2><p className="text-sm text-[#64748B] mt-1">Roll communications out gradually. Email and SMS are launch channels; WhatsApp is built but remains off until you activate it.</p></div>
      <div className="p-4 flex flex-wrap gap-2 border-b">{[['email','Email',Mail],['sms','Kenya SMS',Smartphone],['whatsapp','WhatsApp',MessageSquare]].map(([key,label,Icon])=>{const c=rollout.channels.find(x=>x.channel===key); return <button key={key} onClick={()=>setTab(key)} className={`px-4 py-2 rounded-lg border text-sm font-black inline-flex items-center gap-2 ${tab===key?'bg-[#0A3340] text-white':'bg-white text-[#12576D]'}`}><Icon size={15}/>{label}<span className="text-xs opacity-90">{c?.canonicalProvider}</span></button>})}</div>
      <div className="p-5 space-y-4">
        {(() => { const c=rollout.channels.find(x=>x.channel===tab); const events=rollout.events.filter(x=>x.channel===tab); return <><div className="flex items-center justify-between p-4 rounded-xl border bg-[#F6FAF9]"><div><div className="font-black">{c?.canonicalProvider || tab}</div><div className="text-xs text-[#64748B]">Master switch for this channel</div></div><button onClick={()=>toggleChannel(tab,!c?.enabled)} disabled={busy===`channel:${tab}`} className={`px-3 py-2 rounded-lg text-xs font-black inline-flex items-center gap-2 ${c?.enabled?'bg-[#166534] text-white':'bg-[#DDF4F0] text-[#12576D]'}`}><Power size={14}/>{c?.enabled?'Active':'Off'}</button></div>
        <div className="grid md:grid-cols-2 gap-2">{events.map(e=><div key={e.id} className="flex items-center justify-between gap-3 p-3 border rounded-lg"><div><div className="text-sm font-bold">{e.eventType}</div><div className="text-xs text-[#64748B]">{e.enabled?'Allowed to send':'Suppressed at launch'}</div></div><button onClick={()=>toggleEvent(e.eventType,tab,!e.enabled)} disabled={!c?.enabled || busy===`event:${e.eventType}:${tab}`} className={`px-3 py-1.5 rounded-lg text-xs font-black ${e.enabled?'bg-emerald-50 text-emerald-700 border border-emerald-200':'bg-[#EEF7F5] text-[#4B5D6E] border'}`}>{e.enabled?'Enabled':'Disabled'}</button></div>)}</div></> })()}
      </div>
    </section>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="p-4 rounded-xl bg-white border"><div className="text-xs text-[#64748B]">Templates</div><div className="text-2xl font-black">{templates.length}</div></div>
      <div className="p-4 rounded-xl bg-white border"><div className="text-xs text-[#64748B]">24h delivery groups</div><div className="text-2xl font-black">{analytics.reduce((n,x)=>n+Number(x.total||0),0)}</div></div>
      <div className="p-4 rounded-xl bg-white border"><div className="text-xs text-[#64748B]">Providers observed</div><div className="text-2xl font-black">{health.length}</div></div>
      <div className="p-4 rounded-xl bg-white border"><div className="text-xs text-[#64748B]">Failed messages</div><div className="text-2xl font-black">{history.filter(x=>x.status==='failed').length}</div></div>
    </div>
    <div className="grid lg:grid-cols-2 gap-5">
      <section className="bg-white border rounded-xl overflow-hidden"><div className="p-4 border-b flex items-center gap-2 font-black"><FileText size={17}/> Templates</div><div className="divide-y">{templates.map(t=><div key={t.id} className="p-4 flex items-center justify-between gap-3"><div><div className="font-bold text-sm">{t.name}</div><div className="text-xs text-[#64748B]">{t.code} · {t.channel} · {t.category}</div></div><span className={`text-xs font-bold ${t.enabled?'text-emerald-600':'text-[#94A3B8]'}`}>{t.enabled?'Enabled':'Disabled'}</span></div>)}{!templates.length&&<div className="p-6 text-sm text-[#64748B]">No templates returned.</div>}</div></section>
      <section className="bg-white border rounded-xl overflow-hidden"><div className="p-4 border-b flex items-center gap-2 font-black"><Activity size={17}/> Provider Health Evidence</div><p className="px-4 pt-3 text-xs text-[#64748B]">Configuration and delivery-ledger evidence only; this panel does not send test messages or prove live provider connectivity.</p><div className="divide-y">{health.map(p=><div key={p.provider} className="p-4 flex flex-wrap items-center justify-between gap-3"><div><div className="font-bold text-sm">{p.provider}</div><div className="text-xs text-[#64748B]">{p.total} recorded attempts · {p.failed} failed · {p.bounced || 0} bounced · {p.deadLetter || 0} dead-letter · {p.delivered} delivered</div><div className="text-xs text-[#64748B] mt-1">Configuration: {p.configured === true ? 'configured' : p.configured === false ? 'not configured' : 'unknown'} · Evidence: {p.evidence || 'unknown'} · Status: {p.status || 'unknown'}</div>{p.checkedAt && <div className="text-xs text-[#64748B] mt-1">Last checked: {new Date(p.checkedAt).toLocaleString()}</div>}{!p.total && <div className="text-xs text-warning mt-1">No delivery attempts recorded; provider connectivity is unknown.</div>}</div><div className="font-black text-sm">{p.successRate == null ? 'N/A' : pct(p.successRate)}</div></div>)}{!health.length&&<div className="p-6 text-sm text-[#64748B]">Provider health evidence unavailable or no records returned. Refresh to retry; an empty result is not proof of healthy delivery.</div>}</div></section>
    </div>
    <section className="bg-white border rounded-xl overflow-hidden"><div className="p-4 border-b flex items-center gap-2 font-black"><Send size={17}/> Delivery Analytics — last 24 hours</div><div className="overflow-auto" tabIndex={0} role="region" aria-label="Scrollable table"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-[#64748B] border-b"><th className="p-3">Channel</th><th className="p-3">Category</th><th className="p-3">Total</th><th className="p-3">Delivered</th><th className="p-3">Failed</th><th className="p-3">Delivery</th></tr></thead><tbody>{analytics.map(x=><tr key={`${x.channel}-${x.category}`} className="border-b last:border-0"><td className="p-3 font-bold">{x.channel}</td><td className="p-3">{x.category}</td><td className="p-3">{x.total}</td><td className="p-3">{x.delivered}</td><td className="p-3">{x.failed}</td><td className="p-3 font-bold">{pct(x.deliveryRate)}</td></tr>)}</tbody></table></div></section>
    <section className="bg-white border rounded-xl overflow-hidden"><div className="p-4 border-b flex items-center gap-2 font-black"><ShieldCheck size={17}/> Recent Delivery Ledger</div><div className="overflow-auto" tabIndex={0} role="region" aria-label="Scrollable table"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-[#64748B] border-b"><th className="p-3">Time</th><th className="p-3">Channel</th><th className="p-3">Event</th><th className="p-3">Provider</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody>{history.map(x=><tr key={x.id} className="border-b last:border-0"><td className="p-3 text-xs">{x.createdAt ? new Date(x.createdAt).toLocaleString() : '—'}</td><td className="p-3">{x.channel}</td><td className="p-3">{x.eventType}</td><td className="p-3">{x.provider}</td><td className="p-3 font-bold">{x.status}</td><td className="p-3">{x.status==='failed'&&<button onClick={()=>void retry(x.id)} disabled={busy===x.id} className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-bold"><RotateCcw size={13}/>{busy===x.id?'Retrying':'Retry'}</button>}</td></tr>)}</tbody></table></div></section>
    <AdminAuctionEmailOps />
</div>;
}
