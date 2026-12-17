import { useBrandingSafe, onBrandLogoError, DEFAULT_LOGO_URL, DEFAULT_LOGO_DARK_URL } from '../context/BrandingContext';

interface BrandMarkProps {
  /** Pixel height of the logo image / icon tile. */
  size?: number;
  /** Show the brand name next to the mark (text logos always show it). */
  showName?: boolean;
  /** Show the saved tagline under the name. */
  showTagline?: boolean;
  /** Surface the mark sits on. 'dark' swaps the built-in default logo for its dark-background variant. */
  tone?: 'light' | 'dark';
  className?: string;
  nameClassName?: string;
  tileClassName?: string;
}

/**
 * The one place the site logo is drawn outside the main header and footer. It reads the saved platform branding
 * (Admin > Settings > Branding), so a logo, name or tagline change reaches login, register, portals and dashboards.
 * Outside the provider (isolated renders) it shows the built-in branding.
 */
export default function BrandMark({ size = 36, showName = true, showTagline = false, tone = 'light', className, nameClassName, tileClassName }: BrandMarkProps) {
  const b = useBrandingSafe();
  const name = b.logoText || 'KAYARD.KE';
  const isImage = b.logoType === 'image' && !!b.logoUrl;
  const logoSrc = tone === 'dark' && b.logoUrl === DEFAULT_LOGO_URL ? DEFAULT_LOGO_DARK_URL : b.logoUrl;
  return (
    <span className={className} data-testid="brand-mark" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      {isImage ? (
        <img src={logoSrc} onError={onBrandLogoError} alt={showName ? '' : name} aria-hidden={showName ? true : undefined} decoding="async"
          style={{ height: size, width: 'auto', maxWidth: size * 4, objectFit: 'contain', flexShrink: 0 }} />
      ) : b.logoType === 'text' ? null : (
        <img src={tone === 'dark' ? DEFAULT_LOGO_DARK_URL : DEFAULT_LOGO_URL} onError={onBrandLogoError} alt={showName ? '' : name} aria-hidden={showName ? true : undefined}
          style={{ height: size, width: size, objectFit: 'contain', flexShrink: 0 }} />
      )}
      {(showName || b.logoType === 'text') && (
        <span style={{ display: 'grid', gap: 2, lineHeight: 1, minWidth: 0 }}>
          <strong className={nameClassName}>{name}</strong>
          {showTagline && b.brandTagline && <small style={{ fontSize: 8, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', opacity: .65, whiteSpace: 'nowrap' }}>{b.brandTagline}</small>}
        </span>
      )}
    </span>
  );
}
