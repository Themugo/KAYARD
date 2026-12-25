import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import VehicleImage from '../../components/media/VehicleImage';
import LazyImage from '../../components/LazyImage';

const CLOUD = 'https://res.cloudinary.com/demo/image/upload/v1/kayard/cars/abc.jpg';
const load = (img: HTMLElement, w: number, h: number) => {
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: w });
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: h });
  Object.defineProperty(img, 'complete', { configurable: true, value: true });
  fireEvent.load(img);
};

describe('VehicleImage', () => {
  it('renders the listing photo with a srcset sized to the rendered width, at full opacity with no filter classes', () => {
    render(<VehicleImage src={CLOUD} alt="2016 Hilux" sizes="45vw" />);
    const img = screen.getByTestId('vehicle-image');
    expect(img.getAttribute('srcset')).toContain('w_480,');
    expect(img.getAttribute('sizes')).toBe('45vw');
    expect(img.className).not.toMatch(/opacity-|blur|brightness|contrast|grayscale|saturate|mix-blend|backdrop/);
    expect(img.getAttribute('style') || '').not.toMatch(/opacity|filter/);
  });
  it('lazy-loads by default and loads eagerly with high priority only for above-the-fold photos', () => {
    const { rerender } = render(<VehicleImage src={CLOUD} alt="a" sizes="45vw" />);
    expect(screen.getByTestId('vehicle-image').getAttribute('loading')).toBe('lazy');
    rerender(<VehicleImage src={CLOUD} alt="a" sizes="45vw" priority />);
    const img = screen.getByTestId('vehicle-image');
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
  });
  it('uses cover for ordinary landscape photos', () => {
    render(<VehicleImage src="/a.jpg" alt="a" sizes="45vw" />);
    const img = screen.getByTestId('vehicle-image');
    load(img, 1400, 933);
    expect(img.getAttribute('data-fit')).toBe('cover');
    expect(img.className).toContain('object-cover');
  });
  it('fills the frame for a portrait phone photo', () => {
    render(<VehicleImage src="/p.jpg" alt="p" sizes="45vw" />);
    const img = screen.getByTestId('vehicle-image');
    load(img, 900, 1200);
    expect(img.getAttribute('data-fit')).toBe('cover');
    expect(img.className).toContain('object-cover');
  });
  it('shows a clean fallback (no broken image, no retry) when the photo fails, and reports it', () => {
    const onStatus = vi.fn();
    render(<VehicleImage src="/broken.jpg" alt="Hilux" sizes="45vw" onStatusChange={onStatus} />);
    fireEvent.error(screen.getByTestId('vehicle-image'));
    expect(screen.queryByTestId('vehicle-image')).toBeNull();
    expect(screen.getByTestId('vehicle-image-fallback').getAttribute('aria-label')).toBe('Photo not available for Hilux');
    expect(onStatus).toHaveBeenCalledWith('failed');
    expect(onStatus).toHaveBeenCalledTimes(1);
  });
  it('shows the fallback when there is no photo at all, never a stock image', () => {
    const { container } = render(<VehicleImage alt="No photo" sizes="45vw" />);
    expect(screen.getByTestId('vehicle-image-fallback')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });
  it('reports loaded once', () => {
    const onStatus = vi.fn();
    render(<VehicleImage src="/a.jpg" alt="a" sizes="45vw" onStatusChange={onStatus} />);
    load(screen.getByTestId('vehicle-image'), 1200, 900);
    expect(onStatus).toHaveBeenCalledWith('loaded');
  });
});

describe('LazyImage never substitutes an unrelated photo', () => {
  it('shows an honest "Photo not available" panel after the real photo fails', async () => {
    let notify: (() => void) | undefined;
    class IO {
      observe(target: Element) { notify = () => this.cb([{ isIntersecting: true, target }] as IntersectionObserverEntry[], this as unknown as IntersectionObserver); }
      unobserve() {}
      disconnect() {}
      constructor(private cb: IntersectionObserverCallback) {}
    }
    vi.stubGlobal('IntersectionObserver', IO);
    try {
      const { container, unmount } = render(<LazyImage src="https://cdn.example.com/real.jpg" alt="Hilux" />);
      try {
        expect(notify).toBeDefined();
        await act(async () => { notify?.(); });
        const img = await screen.findByAltText('Hilux');
        fireEvent.error(img);
        expect(container.querySelector('img')).toBeNull();
        expect(screen.getByTestId('lazy-image-unavailable')).toBeTruthy();
        expect(container.innerHTML).not.toMatch(/unsplash|placehold|pexels/);
      } finally { unmount(); }
    } finally { vi.unstubAllGlobals(); }
  });
});
