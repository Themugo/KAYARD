import React, { useState } from 'react';
import { Camera, Maximize2 } from 'lucide-react';
import VehicleImage from '../../../components/media/VehicleImage';

interface Props {
  title: string;
  images?: string[];
  /** Small renditions for the thumbnail strip (index-aligned with `images`); falls back to the photo itself. */
  thumbs?: string[];
  className: string;
  onOpen: () => void;
  /** Badges and the save button, drawn over the top of the photo. */
  top: React.ReactNode;
  /** Optional strip along the bottom of the photo (live auction bid). */
  bottom?: React.ReactNode;
  /** First cards on screen: load right away at high priority instead of lazily. */
  priority?: boolean;
  /** Thumbnail strip under the photo. The inventory cards turn it off: thumbnails belong on the vehicle details page. */
  showThumbnails?: boolean;
  /** The "1/4" photo counter over the photo (off for the list view so it never covers the car). */
  showCounter?: boolean;
  /** Phone catalogue only: uniform square, edge-to-edge preview; the original photo remains in details. */
  compactCatalogue?: boolean;
  openPhotoOnDesktop?: boolean;
  /** Public list rows: preserve every source pixel in an intrinsic-ratio photo. */
  preservePhoto?: boolean;
}

const MAX_THUMBS = 4;

/**
 * Phone catalogue: a reserved 1:1 window that never adapts to the photograph;
 * the photograph adapts with the minimum `object-fit: cover` scale and centred
 * composition, with no matte, blur, stretching or extra zoom. The source
 * remains unmodified and the full photo is available in vehicle details.
 * Other surfaces keep their existing fitting, overlays and source selection.
 */
const InventoryCardMedia: React.FC<Props> = ({ title, images = [], thumbs, className, onOpen, top, bottom, priority = false, showThumbnails = true, showCounter = true, compactCatalogue = false, openPhotoOnDesktop = false, preservePhoto = compactCatalogue }) => {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const total = images.length;
  const current = Math.min(index, Math.max(total - 1, 0));
  const extra = total > MAX_THUMBS ? total - MAX_THUMBS : 0;
  return (
    <>
      <div data-fixed-frame={compactCatalogue ? "true" : undefined} data-natural-photo={preservePhoto && !compactCatalogue ? "true" : undefined} className={`kayard-vc-media relative bg-[#EEF2F3] shrink-0 overflow-hidden ${className}`}>
        <VehicleImage
          key={images[current]}
          src={images[current]}
          alt={title}
          sizes={compactCatalogue ? "(max-width: 425px) 32vw, (max-width: 767px) 136px, 260px" : preservePhoto ? "(max-width: 359px) 92vw, (max-width: 767px) 44vw, 260px" : "(max-width: 639px) 45vw, (max-width: 1023px) 340px, 300px"}
          priority={priority}
          fit={compactCatalogue ? "cover" : preservePhoto ? "contain" : "cover"}
          onStatusChange={(st) => setFailed(st === 'failed')}
          className="transition-none"
        />
        {(compactCatalogue || openPhotoOnDesktop) && (
          <button type="button" onClick={onOpen} aria-label={`Open ${title} details`} data-testid={compactCatalogue ? "phone-open-photo" : "desktop-open-photo"} className="kayard-vc-photo-open" />
        )}
        <div className={`absolute inset-x-0 top-0 flex items-start ${compactCatalogue ? "justify-end" : "justify-between"} p-2.5`}>{top}</div>
        {!compactCatalogue && showCounter && total > 0 && !failed && (
          <span
            data-testid="card-photo-counter"
            className="absolute bottom-2.5 left-2.5 z-[2] hidden items-center gap-1.5 rounded-full bg-[#071F2A]/80 px-2.5 py-1 text-[12px] font-bold text-white max-md:inline-flex"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" /> {current + 1}/{total}
          </span>
        )}
        {!compactCatalogue && <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${title}`}
          className="absolute bottom-2.5 right-2.5 z-[2] hidden h-10 w-10 items-center justify-center rounded-full bg-[#071F2A]/80 text-white max-md:flex"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>}
        {!compactCatalogue && bottom}
      </div>

      {!compactCatalogue && showThumbnails && total > 1 && (
        <div data-testid="card-thumbnails" className="hidden grid-cols-4 gap-2 px-3 pt-2.5 max-md:grid" role="group" aria-label="Vehicle photos">
          {images.slice(0, MAX_THUMBS).map((src, i) => {
            const isMore = extra > 0 && i === MAX_THUMBS - 1;
            return (
              <button
                key={`${src}-${i}`}
                type="button"
                onClick={isMore ? onOpen : () => setIndex(i)}
                aria-label={isMore ? `Show ${extra} more photos` : `Show photo ${i + 1} of ${total}`}
                aria-pressed={!isMore && i === current}
                className={`relative aspect-[4/3] min-h-0 overflow-hidden rounded-lg border-2 bg-[#EEF4F3] p-0 ${!isMore && i === current ? 'border-[#176B87]' : 'border-transparent'}`}
              >
                <img src={thumbs?.[i] || src} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
                {isMore && (
                  <span className="absolute inset-0 flex flex-col items-center justify-center bg-[#071F2A]/70 text-[13px] font-extrabold leading-tight text-white">
                    +{extra}<span className="text-[12px] font-bold">More</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
};

export default InventoryCardMedia;
