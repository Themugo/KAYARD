import { useState, useCallback, useRef, type TouchEvent, type ComponentType } from 'react';
import { ChevronLeft, ChevronRight, Star, BarChart3 } from 'lucide-react';
import { useCompare } from '../../../../context/CompareContext';

export function firstImage(car: any, idx = 0): string | null {
  const imgs = car?.images || [];
  const img = imgs[idx];
  if (!img) return null;
  return typeof img === 'string' ? img : img?.url || null;
}

interface GalleryImageProps {
  car: any;
  idx: number;
  onPrev: () => void;
  onNext: () => void;
  total: number;
  onOpenGallery?: () => void;
}

export function GalleryImage({ car, idx, onPrev, onNext, total, onOpenGallery }: GalleryImageProps) {
  const [err, setErr] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const touchX = useRef<number | null>(null);

  // No stock substitute: a missing or failed photo shows an honest "not available" panel, never an unrelated vehicle.
  const src = (!err && firstImage(car, idx)) || '';

  const handleTouchStart = useCallback((e: TouchEvent) => {
    touchX.current = e.touches[0].clientX;
  }, []);

  const handleTouchEnd = useCallback((e: TouchEvent) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (dx > 50) onPrev();
    else if (dx < -50) onNext();
    touchX.current = null;
  }, [onPrev, onNext]);

  return (
    <div
      className="relative w-full aspect-video bg-[#12576D] rounded-2xl overflow-hidden cursor-pointer"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={onOpenGallery}
    >
      {!loaded && (
        <div className="absolute inset-0 bg-[#12576D] animate-pulse" />
      )}
      {src ? (
        <img
          src={src}
          onError={() => setErr(true)}
          onLoad={() => setLoaded(true)}
          alt={car?.title || 'Vehicle'}
          width={800}
          height={450}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          style={{ opacity: loaded ? 1 : 0 }}
        />
      ) : (
        <div data-testid="detail-photo-unavailable" role="img" aria-label="Photo not available" className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-white/80">Photo not available</div>
      )}

      {/* Navigation arrows */}
      {total > 1 && (
        <>
          <button
            onClick={(e) => { e.stopPropagation(); onPrev(); }}
            className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white rounded-full flex items-center justify-center transition-all z-10"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onNext(); }}
            className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white rounded-full flex items-center justify-center transition-all z-10"
          >
            <ChevronRight size={18} />
          </button>
          <div className="absolute bottom-4 right-4 px-3 py-1.5 bg-[#0A3340]/60 text-white text-xs font-semibold rounded-full backdrop-blur-sm z-10">
            {idx + 1} / {total}
          </div>
        </>
      )}

      {/* Featured badge */}
      {car?.isPromoted && (
        <div className="absolute top-4 left-4 flex items-center gap-1.5 px-3 py-1.5 bg-[#13B8A6]/90 text-[#0A3340] text-xs font-bold rounded-full z-10">
          <Star size={12} />
          FEATURED
        </div>
      )}

      {/* Demo badge */}

      {/* Live auction badge */}
      {car?.auctionStatus === 'live' && (
        <div className="absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 bg-red-500/90 text-white text-xs font-bold rounded-full z-10">
          <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
          LIVE AUCTION
        </div>
      )}
    </div>
  );
}

interface GalleryThumbnailsProps {
  car: any;
  selectedIdx: number;
  onSelect: (idx: number) => void;
}

export function GalleryThumbnails({ car, selectedIdx, onSelect }: GalleryThumbnailsProps) {
  const images = car?.images || [];
  if (images.length <= 1) return null;

  return (
    <div className="flex gap-2 flex-wrap mt-4">
      {images.map((img: any, idx: number) => {
        const src = typeof img === 'string' ? img : img?.url;
        const isActive = idx === selectedIdx;
        return (
          <button
            key={idx}
            onClick={() => onSelect(idx)}
            className={`relative w-16 h-12 rounded-lg overflow-hidden transition-all ${
              isActive
                ? 'ring-2 ring-[#5AAFA4] opacity-100'
                : 'opacity-50 hover:opacity-80'
            }`}
          >
            {src ? (
              <img src={src} alt={`View ${idx + 1}`} loading="lazy" decoding="async" className="w-full h-full object-cover" />
            ) : (
              <span className="block h-full w-full bg-[#EEF2F3]" aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
}

interface SpecItemProps {
  icon: ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string | number;
  delay?: number;
}

export function SpecItem({ icon: Icon, label, value, delay = 0 }: SpecItemProps) {
  if (!value) return null;
  return (
    <div
      className="bg-white rounded-xl p-4 border border-[#D7E7E4] hover:border-[#5AAFA4]/30 transition-all"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon size={14} className="text-[#176B87]" />
        <span className="text-[10px] text-warm-400 uppercase tracking-wider font-bold">{label}</span>
      </div>
      <div className="font-sans text-sm font-bold text-[#0A3340]">{value}</div>
    </div>
  );
}

interface CompareToggleProps {
  car: any;
}

export function CompareToggle({ car }: CompareToggleProps) {
  const { compareCount, maxCompare, addCar, removeCar, isComparing } = useCompare();

  if (!car?._id && !car?.id) return null;

  const carId = car._id || String(car.id);
  const isComp = isComparing(carId);
  const full = compareCount >= maxCompare && !isComp;

  const handleClick = () => {
    if (isComp) {
      removeCar(carId);
    } else if (!full) {
      addCar(carId);
    }
  };

  return (
    <button
      onClick={handleClick}
      disabled={full}
      className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-sans text-sm font-semibold transition-all ${
        isComp
          ? 'bg-[#13B8A6]/10 border border-[#5AAFA4]/30 text-[#12576D]'
          : full
            ? 'bg-[#EEF7F5] border border-[#D7E7E4] text-warm-400 cursor-not-allowed'
            : 'bg-white border border-[#D7E7E4] text-[#0A3340] hover:border-[#5AAFA4]/30'
      }`}
    >
      <BarChart3 size={16} />
      {isComp ? 'Added to Compare' : full ? `Compare full (max ${maxCompare})` : 'Add to Compare'}
    </button>
  );
}
