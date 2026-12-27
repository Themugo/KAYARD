import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePublicContent, safeTarget } from '../../content/usePublicContent';
import type { FooterContent } from '../../content/publicContentDefaults';

/** The single mounted public footer. Content comes from the admin-managed `footer` document (published copy) or the built-in default. */
export function footerYear(c: FooterContent, now = new Date()): number {
  return c.copyright.yearMode === 'fixed' && c.copyright.fixedYear ? c.copyright.fixedYear : now.getFullYear();
}
const phoneHref = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`;
const link = 'hover:text-[#5AAFA4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5AAFA4]';

export function PublicFooterView({ content, logo, variant = 'full' }: { content: FooterContent; logo?: ReactNode; variant?: 'full' | 'compact' }) {
  const bg = content.appearance.theme === 'midnight' ? 'bg-[#06222B]' : 'bg-[#0A3340]';
  const groups = content.groups.filter((g) => g.visible).map((g) => ({ ...g, links: g.links.filter((l) => l.visible) })).filter((g) => g.links.length);
  const legal = content.legal.filter((l) => l.visible);
  const social = content.social.filter((s) => s.visible);
  const c = content.contact;

  if (variant === 'compact') {
    const all = groups.flatMap((g) => g.links);
    const extra = all.filter((l) => l.target === '/how-it-works' || l.target === '/about');
    const help = all.filter((l) => l.target === '/?nav=support');
    return (
      <footer className="border-t border-[#D7E7E4] bg-white" data-testid="public-footer-compact">
        <nav aria-label="Legal and help" className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-6 gap-y-1 px-4 py-4 text-sm sm:px-6">
          {[...extra, ...legal, ...help].map((l) => (
            <Link key={l.id} to={safeTarget(l.target)} className="inline-flex min-h-11 items-center font-semibold text-[#12576D] underline-offset-2 hover:underline">{l.label}</Link>
          ))}
        </nav>
      </footer>
    );
  }

  return (
    <footer data-footer-theme={content.appearance.theme} className={`kayard-public-footer ${bg} text-[#BDE5DE] text-xs py-8 border-t border-navy-600/40 mt-12`} data-testid="public-footer">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          {logo}
          <div>
            <p className="font-bold text-white">KAYARD.KE</p>
            {content.description && <p className="text-[11px] text-[#94A3B8]">{content.description}</p>}
          </div>
        </div>
        {groups.map((g) => (
          <nav key={g.id} aria-label={g.label} className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-[#BDE5DE]">
            {g.links.map((l) => (<Link key={l.id} to={safeTarget(l.target)} className={`inline-flex min-h-10 items-center ${link}`}>{l.label}</Link>))}
          </nav>
        ))}
      </div>
      {(c.showEmail || c.showPhone || c.showAddress || social.length > 0) && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[#BDE5DE]" data-testid="footer-contact">
          {c.showEmail && c.email && <a href={`mailto:${c.email}`} className={link} data-testid="footer-support-email">{c.email}</a>}
          {c.showPhone && c.phone && <a href={phoneHref(c.phone)} className={link} data-testid="footer-support-phone">{c.phone}</a>}
          {c.showAddress && c.address && <span data-testid="footer-address">{c.address}</span>}
          {social.map((s) => (<a key={s.platform} href={s.url} target="_blank" rel="noopener noreferrer" className={`capitalize ${link}`}>{s.platform === 'x' ? 'X' : s.platform}</a>))}
        </div>
      )}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 pt-5 border-t border-[#12576D]/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[#94A3B8]">
        <p className="m-0">&copy; {footerYear(content)} {content.copyright.text}</p>
        <nav aria-label="Legal" className="flex items-center gap-5">
          {legal.map((l) => (<Link key={l.id} to={safeTarget(l.target)} className="hover:text-[#5AAFA4]">{l.label}</Link>))}
        </nav>
      </div>
    </footer>
  );
}

export default function PublicFooter({ logo, variant }: { logo?: ReactNode; variant?: 'full' | 'compact' }) {
  const content = usePublicContent('footer');
  return <PublicFooterView content={content} logo={logo} variant={variant} />;
}
