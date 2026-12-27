import { useState, type ChangeEvent } from 'react';
import { api } from '../../api/api';
import type { PartnersContent, PartnerEntry } from '../../content/publicContentDefaults';
import { PartnersStripView } from '../../components/home/PartnersStrip';
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
export function PartnersPreview({content}:{content:PartnersContent}) {
  const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');
  return <><div className="flex gap-2 p-2">{(['desktop','mobile'] as const).map(d=><button key={d} type="button" aria-pressed={device===d} className="rounded border px-3 py-2 text-sm" onClick={()=>setDevice(d)}>{d}</button>)}</div><div style={{maxWidth:device==='mobile'?390:undefined}}><PartnersStripView content={content} preview device={device}/></div></>;
}
export default function PartnersFields({content,onChange,onUploading}:{content:PartnersContent;onChange:(v:PartnersContent)=>void;onUploading:(busy:boolean)=>void}) {
  const [uploading,setUploading]=useState('');
  const [error,setError]=useState('');
  const update=(id:string,patch:Partial<PartnerEntry>)=>onChange({...content,partners:content.partners.map(p=>p.id===id?{...p,...patch}:p)});
  const add=()=>{const now=new Date().toISOString();onChange({...content,partners:[...content.partners,{id:crypto.randomUUID(),name:'',logoUrl:'',websiteUrl:'',altText:'',description:'',active:true,featured:false,published:false,order:Math.min(999,Math.max(-1,...content.partners.map(p=>p.order))+1),createdAt:now,updatedAt:now}]});};
  const upload=async(id:string,e:ChangeEvent<HTMLInputElement>)=>{
    const file=e.target.files?.[0]; e.target.value=''; if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1024*1024){setError('Choose a PNG, JPEG or WebP image no larger than 1 MB.');return;}
    setError('');setUploading(id);onUploading(true);
    try{const form=new FormData();form.append('logo',file);const r=await api.post('/public-content/admin/partners/logo',form);const url=r.data?.data?.url;if(typeof url!=='string')throw Error('Missing logo URL');update(id,{logoUrl:url});}
    catch{setError('Logo upload failed. The previous logo has been retained. Try again.');}
    finally{setUploading('');onUploading(false);}
  };
  return <fieldset disabled={!!uploading} className="space-y-3">
    <label className="block text-sm">Strip heading<input className={input} maxLength={80} value={content.heading} onChange={e=>onChange({...content,heading:e.target.value})}/></label>
    {([['enabled','Enable partner strip'],['showDesktop','Show on desktop and tablet'],['showMobile','Show on mobile']] as const).map(([key,label])=><label key={key} className="flex gap-2 text-sm"><input type="checkbox" checked={content[key]} onChange={e=>onChange({...content,[key]:e.target.checked})}/>{label}</label>)}
    <p className="text-xs text-slate-600">Select only approved partners for inclusion. Changes are not public until the saved draft is explicitly published.</p>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    {content.partners.map((p,i)=><section key={p.id} className="space-y-2 rounded-xl border p-3">
      <label className="block text-sm">Partner {i+1} name<input className={input} maxLength={100} value={p.name} onChange={e=>update(p.id,{name:e.target.value})}/></label>
      <label className="block text-sm">Website (optional)<input className={input} type="url" maxLength={300} value={p.websiteUrl} onChange={e=>update(p.id,{websiteUrl:e.target.value})} placeholder="https://"/></label>
      <label className="block text-sm">Logo alternative text<input className={input} maxLength={150} value={p.altText || ''} onChange={e=>update(p.id,{altText:e.target.value})}/></label>
      <label className="block text-sm">Description or category<input className={input} maxLength={180} value={p.description || ''} onChange={e=>update(p.id,{description:e.target.value})}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={p.active!==false} onChange={e=>update(p.id,{active:e.target.checked})}/> Active partner</label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={!!p.featured} onChange={e=>update(p.id,{featured:e.target.checked})}/> Featured partner</label>
      <label className="block text-sm">Partner logo (PNG, JPEG or WebP, max 1 MB)<input type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-xs" onChange={e=>void upload(p.id,e)}/></label>
      <p className="text-xs">{uploading===p.id?'Uploading…':p.logoUrl?'Logo uploaded':'No logo uploaded'}</p>
      {p.logoUrl&&<button type="button" className="text-xs underline" onClick={()=>update(p.id,{logoUrl:'',published:false})}>Remove logo</button>}
      <label className="block text-sm">Display order<input className={input} type="number" min={0} max={999} value={p.order} onChange={e=>update(p.id,{order:Number(e.target.value)})}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={p.published} onChange={e=>update(p.id,{published:e.target.checked})}/> Include in next publication</label>
      <p className="text-xs text-slate-500">Created: {p.createdAt?new Date(p.createdAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'}):'Not saved'} · Updated: {p.updatedAt?new Date(p.updatedAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'}):'Not saved'}</p>
      <button type="button" className="text-sm text-rose-700 underline" onClick={()=>onChange({...content,partners:content.partners.filter(x=>x.id!==p.id)})}>Remove partner</button>
    </section>)}
    <button type="button" onClick={add} disabled={content.partners.length>=24} className="rounded-lg border px-3 py-2 text-sm font-bold">Add partner</button>
  </fieldset>;
}
