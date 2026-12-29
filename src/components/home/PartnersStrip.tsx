import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { api } from '../../api/api';
import { usePublicContent } from '../../content/usePublicContent';
import type { PartnersContent, PartnerEntry } from '../../content/publicContentDefaults';
import './partners-strip.css';

const DEFAULT_HEADING = "Our partners";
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
    <img src={url} loading="lazy" alt={partner.altText || partner.name} onError={()=>setFailed(true)} /> : <span>{partner.name}</span>;
}
export function PartnersStripView({content,preview=false,device,variant='default'}: {content:PartnersContent;preview?:boolean;device?:'desktop'|'mobile';variant?:'default'|'auto-services'}) {
  const [open,setOpen] = useState(false);
  if (!content.enabled || (!content.showDesktop && !content.showMobile) || (preview && device === 'desktop' && !content.showDesktop) || (preview && device === 'mobile' && !content.showMobile)) return preview ? <p className="p-3 text-sm">Partner strip hidden for this view.</p> : null;
  const entries = content.partners.filter(p=>p.published && p.active!==false && p.name && logoPath.test(p.logoUrl)).sort((a,b)=>a.order-b.order || a.id.localeCompare(b.id));
  if (variant === 'auto-services') {
    const heading = content.heading === DEFAULT_HEADING ? 'Our Trusted Partners' : content.heading;
    const featured = entries.filter(p=>p.featured);
    const rail = (featured.length ? featured : entries).slice(0,5);
    return <section className={`as01-partners ${!preview && !content.showDesktop?'partners-mobile-only':''} ${!preview && !content.showMobile?'partners-desktop-only':''}`} aria-label={heading}>
      <h2>{heading}</h2>
      {rail.length ? <ul>{rail.map(p=><li key={p.id}><PartnerLogo partner={p} preview={preview}/></li>)}</ul> : <p className="as01-partners-empty">Published partner details will appear here.</p>}
      {entries.length>0 && !preview && <button type="button" className="as01-partners-more" onClick={()=>setOpen(true)}>View All Partners <ArrowRight aria-hidden="true"/></button>}
      {!preview && <Modal isOpen={open} onClose={()=>setOpen(false)} title={heading} size="lg">
        <ul className="as01-partner-dialog-list">{entries.map(p=>{const website=safePartnerWebsite(p.websiteUrl);return <li key={p.id}><PartnerLogo partner={p} preview={false}/><strong>{p.name}</strong>{p.description&&<p>{p.description}</p>}{website&&<a href={website} target="_blank" rel="noopener noreferrer">Visit website</a>}</li>})}</ul>
      </Modal>}
    </section>;
  }
  if (!entries.length && !preview) return null;
  return <section className={`kayard-partners-strip ${!preview && !content.showDesktop?'partners-mobile-only':''} ${!preview && !content.showMobile?'partners-desktop-only':''}`} aria-label={content.heading}>
    <h2>{content.heading}</h2>
    {entries.length > 0 && <ul>{entries.map(p=>{
      const website = safePartnerWebsite(p.websiteUrl);
      return <li key={p.id}>{website && !preview ? <a href={website} target="_blank" rel="noopener noreferrer" aria-label={p.name+' website'}><PartnerLogo partner={p} preview={preview}/></a> : <PartnerLogo partner={p} preview={preview}/>}</li>;
    })}</ul>}
  </section>;
}
export default function PartnersStrip() { return <PartnersStripView content={usePublicContent('partners')}/>; }
