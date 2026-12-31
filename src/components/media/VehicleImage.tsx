import React, { useEffect, useState } from 'react';
import { CarFront } from 'lucide-react';
import { fitForImage, vehicleImageSrcSet, type VehicleImageFit } from '../../utils/vehicleImageSources';

export interface VehicleImageProps {
  /** Full-size photo URL (the listing's own photo). */
  src?: string;
  alt: string;
  /** `sizes` attribute: the CSS width the photo is actually drawn at, so the browser picks a matching candidate. */
  sizes: string;
  /** Above-the-fold photo: eager + high priority. Everything else is lazy. */
  priority?: boolean;
  /** Default cover fills every listing frame. Explicit contain/auto are available for uncropped viewing. */
  fit?: VehicleImageFit | 'auto';
  /** Extra classes for the <img>. Never use them to add opacity, blur or filters. */
  className?: string;
  /** Reports success/failure so a parent can avoid showing e.g. a photo counter for an image that did not load. */
  onStatusChange?: (status: 'loaded' | 'failed') => void;
  /** Optional natural-size notification for an adaptive presentation surface. */
  onNaturalSize?: (width: number, height: number) => void;
  /** Opt-in square catalogue treatment: fill only the gutters with a subdued layer of the same loaded photo. */
  squareStage?: boolean;
  /** Width/height hints that reserve space; the parent stage normally fixes the aspect ratio instead. */
  width?: number;
  height?: number;
}

/**
 * The single presentation component for a vehicle photograph on cards, listings, dashboards and previews.
 * Full opacity, no filters or blur, neutral stage, srcset sized to the rendered width, lazy/priority loading, and a clean
 * fallback (no broken-image icon, no retry loop) when a photo is missing or fails. The parent supplies the stage box.
 */
export const VehicleImage: React.FC<VehicleImageProps> = ({ src, alt, sizes, priority = false, fit = 'cover', className = '', onStatusChange, onNaturalSize, squareStage = false, width, height }) => {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [autoFit, setAutoFit] = useState<VehicleImageFit>('cover');

  const [ambient, setAmbient] = useState<{ source?: string; url: string } | null>(null);
  useEffect(() => { setStatus('loading'); setAmbient(null); }, [src]);

  if (!src || status === 'failed') {
    return (
      <div data-testid="vehicle-image-fallback" role="img" aria-label={`Photo not available for ${alt}`} className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#EEF2F3] text-[#64748B]">
        <CarFront className="h-8 w-8 text-[#176B87]/60" aria-hidden="true" />
        <span className="text-xs font-semibold">Photo not available</span>
      </div>
    );
  }

  const settle = (el: HTMLImageElement | null) => {
    if (!el || !el.complete || el.naturalWidth === 0) return;
    // The foreground never loses source pixels. For a rectangular photo use
    // its already-loaded rendition only as a muted decorative gutter fill;
    // never request a new asset or transform the real photograph.
    if (squareStage && Math.abs(el.naturalWidth / el.naturalHeight - 1) > 0.025) {
      const url = el.currentSrc || el.src;
      if (ambient?.source !== src || ambient?.url !== url) setAmbient({ source: src, url });
    }
    if (status === 'loaded') return;
    setAutoFit(fitForImage(el.naturalWidth, el.naturalHeight));
    onNaturalSize?.(el.naturalWidth, el.naturalHeight);
    setStatus('loaded');
    onStatusChange?.('loaded');
  };
  const effectiveFit = fit === 'auto' ? autoFit : fit;

  return (
    <>
    {squareStage && status === 'loaded' && ambient && ambient.source === src && (
      <span className="vehicle-photo-ambient" aria-hidden="true" style={{ backgroundImage: 'url(' + JSON.stringify(ambient.url) + ')' }} />
    )}
    <img
      src={src}
      srcSet={vehicleImageSrcSet(src)}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      data-testid="vehicle-image"
      data-fit={effectiveFit}
      data-square-stage={squareStage ? 'true' : undefined}
      data-status={status}
      className={`h-full w-full ${effectiveFit === 'cover' ? 'object-cover object-[50%_58%]' : 'object-contain'} ${className}`}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      onLoad={(e) => settle(e.currentTarget)}
      onError={() => { setStatus('failed'); onStatusChange?.('failed'); }}
      ref={settle}
    />
    </>
  );
};

export default VehicleImage;
