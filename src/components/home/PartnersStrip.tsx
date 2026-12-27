import { useEffect, useState } from 'react';
import { api } from '../../api/api';
import { usePublicContent } from '../../content/usePublicContent';
import type { PartnersContent, PartnerEntry } from '../../content/publicContentDefaults';
import './partners-strip.css';

const logoPath = /^\/api\/public-content\/partners\/logo\/[a-f0-9]{64}\.(png|jpg|webp)$/;
export const safePartnerWebsite = (value: string): string | undefined => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname) && /[a-z]{2,}$/i.test(url.hostname) &&
      !/\.(local|localhost|internal|test|invalid)$/i.test(url.hostname) ? url.href : undefined;
  } catch { return undefined; }
};
function PartnerLogo({partner, preview}: {partner: PartnerEntry; preview: boolean}) {
  const [previewSrc, setPreviewSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false); setPreviewSrc('');
    if (!preview || !logoPath.test(partner.logoUrl)) return;
    let active = true; let objectUrl = '';
    void api.get(partner.logoUrl.replace('/api/public-content/partners/', '/public-content/admin/partners/'), {responseType:'blob'}).then(r => {
      if (active && r.data instanceof Blob) { objectUrl = URL.createObjectURL(r.data); setPreviewSrc(objectUrl); }
    }).catch(()=>{ if(active) setFailed(true); });
    return () => { active = false; if(objectUrl) URL.revokeObjectURL(objectUrl); };
  },[partner.logoUrl,preview]);
  const url = preview ? previewSrc : partner.logoUrl;
  return url && logoPath.test(partner.logoUrl) && !failed ?
    <img src={url} loading="lazy" alt={partner.name} onError={()=>setFailed(true)} /> : <span>{partner.name}</span>;
}
export function PartnersStripView({content,preview=false,device}: {content:PartnersContent;preview?:boolean;device?:'desktop'|'mobile'}) {
  if (!content.enabled || (!content.showDesktop && !content.showMobile) || (preview && device === 'desktop' && !content.showDesktop) || (preview && device === 'mobile' && !content.showMobile)) return preview ? <p className="p-3 text-sm">Partner strip hidden for this view.</p> : null;
  const entries = content.partners.filter(p=>p.published && p.name && logoPath.test(p.logoUrl)).sort((a,b)=>a.order-b.order || a.id.localeCompare(b.id));
  return <section className={`kayard-partners-strip ${!preview && !content.showDesktop?'partners-mobile-only':''} ${!preview && !content.showMobile?'partners-desktop-only':''}`} aria-label={content.heading}>
    <h2>{content.heading}</h2>
    {entries.length > 0 && <ul>{entries.map(p=>{
      const website = safePartnerWebsite(p.websiteUrl);
      return <li key={p.id}>{website && !preview ? <a href={website} target="_blank" rel="noopener noreferrer" aria-label={p.name+' website'}><PartnerLogo partner={p} preview={preview}/></a> : <PartnerLogo partner={p} preview={preview}/>}</li>;
    })}</ul>}
  </section>;
}
export default function PartnersStrip() { return <PartnersStripView content={usePublicContent('partners')}/>; }
