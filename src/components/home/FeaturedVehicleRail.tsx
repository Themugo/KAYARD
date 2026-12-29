import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Camera, ChevronLeft, ChevronRight, Heart, MapPin, Star } from 'lucide-react';
import type { Vehicle } from '../../types';
import VehicleImage from '../media/VehicleImage';
import { formatListingPrice } from '../../utils/listingPrice';
import './featured-vehicle-rail.css';

interface Props {
  vehicles: readonly Vehicle[];
  savedVehicles: readonly string[];
  onToggleSave: (id: string) => void;
  onView: (vehicle: Vehicle) => void;
  onViewAll: () => void;
}

/** One ordered collection, supplied by the homepage's existing featured selector.
 * Native scroll-snap enables swipe without a second vehicle-selection timer. */
export default function FeaturedVehicleRail({ vehicles, savedVehicles, onToggleSave, onView, onViewAll }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [canScroll, setCanScroll] = useState(false);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const ids = vehicles.map(vehicle => vehicle.id).join('|');
  const updatePosition = () => {
    const node = track.current;
    if (!node) return;
    const children = Array.from(node.children) as HTMLElement[];
    const left = node.scrollLeft;
    const first = children[0]?.offsetLeft ?? 0;
    const nearest = children.reduce((best, child, i) =>
      Math.abs(child.offsetLeft - first - left) < Math.abs(children[best].offsetLeft - first - left) ? i : best, 0);
    setIndex(nearest);
    setCanScroll(node.scrollWidth > node.clientWidth + 2);
    setCanPrev(left > 2);
    setCanNext(left + node.clientWidth < node.scrollWidth - 2);
  };
  useEffect(() => {
    if (track.current) track.current.scrollLeft = 0;
    setIndex(0);
    updatePosition();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updatePosition);
    if (track.current) observer?.observe(track.current);
    return () => observer?.disconnect();
  }, [ids, expanded]);
  const goTo = (next: number) => {
    const node = track.current;
    if (!node || !node.children.length) return;
    const target = node.children[Math.max(0, Math.min(next, node.children.length - 1))] as HTMLElement;
    const first = node.children[0] as HTMLElement;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    node.scrollTo({ left: target.offsetLeft - first.offsetLeft, behavior: reduced ? 'auto' : 'smooth' });
  };
  if (!vehicles.length) return null;
  return (
    <section className="kk-featured-rail" aria-labelledby="featured-vehicles-heading" data-testid="homepage-featured-rail" data-count={vehicles.length} data-expanded={expanded || undefined}>
      <header className="kk-featured-rail__header">
        <h2 id="featured-vehicles-heading"><Star aria-hidden="true" /> Featured Vehicles</h2>
        <button type="button" onClick={() => vehicles.length > 1 ? setExpanded(v => !v) : onViewAll()} className="kk-featured-rail__all" aria-expanded={vehicles.length > 1 ? expanded : undefined}>{vehicles.length > 1 ? (expanded ? 'Show carousel' : 'View All') : 'Browse inventory'} <ArrowRight aria-hidden="true" /></button>
      </header>
      <div className="kk-featured-rail__body">
        <div ref={track} className="kk-featured-rail__track" onScroll={updatePosition} role="group" aria-label="Additional featured vehicles" tabIndex={canScroll ? 0 : undefined}>
          {vehicles.map(vehicle => {
            const title = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');
            const hasBid = vehicle.auctionLifecycle === 'live' && (vehicle.currentBid || 0) > 0;
            const value = hasBid ? vehicle.currentBid! : vehicle.price;
            const saved = savedVehicles.includes(vehicle.id);
            return (
              <article key={vehicle.id} className="kk-featured-card" data-featured-vehicle-id={vehicle.id}>
                <div className="kk-featured-card__media">
                  <button className="kk-featured-card__photo" type="button" onClick={() => onView(vehicle)} aria-label={`View ${title}`}>
                    <VehicleImage src={vehicle.images?.[0] || vehicle.image} alt={title} sizes="(max-width: 599px) 90vw, (max-width: 899px) 45vw, 25vw" fit="cover" />
                  </button>
                  <button className="kk-featured-card__save" type="button" onClick={() => onToggleSave(vehicle.id)} aria-pressed={saved} aria-label={`${saved ? 'Remove' : 'Save'} ${title}`}>
                    <Heart fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                  {(vehicle.images?.length || 0) > 1 && <span className="kk-featured-card__count"><Camera aria-hidden="true" /> 1/{vehicle.images.length}</span>}
                </div>
                <div className="kk-featured-card__details">
                  {vehicle.location && <p className="kk-featured-card__location"><MapPin aria-hidden="true" /> {vehicle.location}</p>}
                  <h3>{title}</h3>
                  <div className="kk-featured-card__bottom">
                    <div className="kk-featured-card__price">{hasBid && <small>Current bid</small>}{value > 0 ? formatListingPrice(value).replace('Ksh ', 'KSh ') : 'Price on listing'}</div>
                    <button type="button" onClick={() => onView(vehicle)} className="kk-featured-card__view" aria-label={`View details for ${title}`}>View Details <ArrowRight aria-hidden="true" /></button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {canScroll && !expanded && <div className="kk-featured-rail__arrows" aria-label="Additional featured vehicle controls">
          <button type="button" onClick={() => goTo(index - 1)} disabled={!canPrev} aria-label="Previous additional featured vehicle"><ChevronLeft aria-hidden="true" /></button>
          <button type="button" onClick={() => goTo(index + 1)} disabled={!canNext} aria-label="Next additional featured vehicle"><ChevronRight aria-hidden="true" /></button>
        </div>}
      </div>
      {canScroll && !expanded && <div className="kk-featured-rail__dots" aria-label="Choose additional featured vehicle">
        {vehicles.map((vehicle, i) => <button key={vehicle.id} type="button" aria-label={`Show additional featured vehicle ${i + 1} of ${vehicles.length}`} aria-current={i === index ? 'true' : undefined} onClick={() => goTo(i)}><span /></button>)}
      </div>}
    </section>
  );
}
