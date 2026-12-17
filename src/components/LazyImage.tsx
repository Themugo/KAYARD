import { useState, useEffect, type CSSProperties } from 'react';
import { CarFront } from 'lucide-react';
import useIntersectionObserver from '../hooks/useIntersectionObserver';
import { getCloudinarySrcSet } from '../utils/helpers';

interface LazyImageProps {
  src?: string;
  alt?: string;
  /** An explicit alternative for the SAME subject (e.g. its own thumbnail). Never substitute a stock or unrelated photo. */
  fallback?: string;
  width?: number;
  height?: number;
  style?: CSSProperties;
  className?: string;
  onLoad?: () => void;
  onError?: () => void;
  [key: string]: any;
}

/**
 * Lazy photo with a neutral placeholder. Full opacity once loaded (no dimming), no filters. When the photo (and the optional
 * same-subject `fallback`) cannot load it shows an honest "Photo not available" panel; it never swaps in an unrelated stock image,
 * because a vehicle photo is evidence of the actual vehicle.
 */
export default function LazyImage({ src, alt, fallback, width, height, style, className, onLoad, onError, ...rest }: LazyImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [inView, setInView] = useState(false);
  const [imgRef, entry] = useIntersectionObserver({ once: true });
  const [chainIdx, setChainIdx] = useState(0);

  const chain = [src, fallback].filter(Boolean) as string[];
  const exhausted = chainIdx >= chain.length;

  useEffect(() => { if (entry?.isIntersecting) setInView(true); }, [entry]);
  useEffect(() => { setLoaded(false); setChainIdx(0); }, [src, fallback]);

  const handleError = () => {
    setChainIdx((i) => i + 1);
    setLoaded(false);
    onError?.();
  };

  const currentSrc = !exhausted ? chain[chainIdx] : null;
  const imgResult = currentSrc ? getCloudinarySrcSet(currentSrc) : null;

  return (
    <div ref={imgRef} className={className} style={{ position: 'relative', overflow: 'hidden', background: '#EEF2F3', width: width ? `${width}px` : undefined, height: height ? `${height}px` : undefined, ...style }}>
      {exhausted && (
        <div data-testid="lazy-image-unavailable" role="img" aria-label={alt ? `Photo not available for ${alt}` : 'Photo not available'} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: '#64748B' }}>
          <CarFront width={28} height={28} color="#176B87" aria-hidden="true" />
          <span style={{ fontSize: 12, fontWeight: 600 }}>Photo not available</span>
        </div>
      )}
      {!loaded && !exhausted && (
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(255,255,255,0.0) 0%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0.0) 100%)', backgroundSize: '200% 100%', animation: inView ? 'shimmer 1.5s infinite' : 'none' }} />
      )}
      {inView && imgResult && (
        <img
          key={imgResult.src}
          src={imgResult.src}
          srcSet={imgResult.srcSet}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          width={width}
          height={height}
          alt={alt || ''}
          decoding="async"
          loading="eager"
          onLoad={() => { setLoaded(true); onLoad?.(); }}
          onError={handleError}
          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: loaded ? 1 : 0, display: 'block' }}
          {...rest}
        />
      )}
    </div>
  );
}
