import { useBranding, onBrandLogoError } from '../context/BrandingContext';
interface FooterProps {
  setPage?: (page: string) => void;
}

export default function Footer({ setPage }: FooterProps) {
  const { branding } = useBranding();
  const nav = (page: string) => {
    setPage?.(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-[var(--footer-bg,#0A3340)] text-[var(--footer-text,rgba(255,255,255,0.6))] border-t-2 border-[#12576D]/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-10">
          {/* Brand */}
          <div className="md:col-span-1">
            <button onClick={() => nav('home')} className="flex items-center gap-2 mb-3 min-w-0" aria-label={`${branding.logoText || 'KAYARD.KE'} home`}>
              {branding.logoType === 'image' && branding.logoUrl ? (
                <img src={branding.logoUrl} onError={onBrandLogoError} alt={branding.logoText || 'KAYARD.KE'} className="h-12 w-auto max-w-[190px] object-contain object-left rounded-xl bg-white px-3 py-1.5" loading="lazy" />
              ) : (
                <span className="text-[var(--footer-accent,#13B8A6)] font-sans font-bold tracking-[0.15em] uppercase">{branding.logoText || 'KAYARD.KE'}</span>
              )}
            </button>
            <p className="font-sans text-sm text-[var(--footer-text,rgba(255,255,255,0.4))] leading-relaxed">
              {branding.footerDescription || "Browse vehicle listings, explore auctions, connect with sellers and discover vehicle services across Kenya."}
            </p>
          </div>

          {/* Marketplace */}
          <div>
            <h4 className="text-[var(--footer-accent,#13B8A6)] font-sans font-semibold text-sm mb-4 tracking-wide">Marketplace</h4>
            <ul className="space-y-2.5">
              {[
                { label: 'Browse Cars', page: 'gallery' },
                { label: 'Live Auctions', page: 'auction' },
                { label: 'Sell Your Car', page: 'gallery' },
                { label: 'Escrow Services', page: 'escrow' },
              ].map(({ label, page }) => (
                <li key={label}>
                  <button onClick={() => nav(page)} className="font-sans text-sm text-[var(--footer-text,rgba(255,255,255,0.4))] hover:text-[var(--footer-accent,#13B8A6)] transition-colors duration-200">
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Services */}
          <div>
            <h4 className="text-[var(--footer-accent,#13B8A6)] font-sans font-semibold text-sm mb-4 tracking-wide">Services</h4>
            <ul className="space-y-2.5">
              {[
                { label: 'Pre-Inspection', page: 'pre-inspection' },
                { label: 'Car Financing', page: 'support' },
                { label: 'Insurance', page: 'support' },
                { label: 'Become a Dealer', page: 'support' },
              ].map(({ label, page }) => (
                <li key={label}>
                  <button onClick={() => nav(page)} className="font-sans text-sm text-[var(--footer-text,rgba(255,255,255,0.4))] hover:text-[var(--footer-accent,#13B8A6)] transition-colors duration-200">
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div>
            <h4 className="text-[var(--footer-accent,#13B8A6)] font-sans font-semibold text-sm mb-4 tracking-wide">Company</h4>
            <ul className="space-y-2.5">
              {[
                { label: 'About KAYARD.KE', page: 'home' },
                { label: 'How It Works', page: 'home' },
                { label: 'Support', page: 'support' },
                { label: 'Contact', page: 'support' },
              ].map(({ label, page }) => (
                <li key={label}>
                  <button onClick={() => nav(page)} className="font-sans text-sm text-[var(--footer-text,rgba(255,255,255,0.4))] hover:text-[var(--footer-accent,#13B8A6)] transition-colors duration-200">
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-[#12576D]/30 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="font-sans text-xs text-white/30">
            &copy; {new Date().getFullYear()} {branding.footerCopyright || 'Kayard Motor Hub. All rights reserved.'}
          </p>
          <div className="flex gap-5">
            {['Privacy Policy', 'Terms of Service', 'Support'].map(item => (
              <button key={item} className="font-sans text-xs text-white/30 hover:text-[var(--footer-accent,#13B8A6)] transition-colors duration-200">
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
