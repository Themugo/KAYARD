import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import InventoryCardMedia from '../../features/VehicleMarketplace/components/InventoryCardMedia';

const imgs = ['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg', '/e.jpg', '/f.jpg'];
const setup = (images?: string[], onOpen = vi.fn()) =>
  render(<InventoryCardMedia title="2016 Toyota Land Cruiser" images={images} className="h-40" onOpen={onOpen} top={<span>badge</span>} />);

describe('InventoryCardMedia', () => {
  it('shows the first photo, a 1/N counter, four thumbnails and a "+N More" tile', () => {
    setup(imgs);
    expect(screen.getByAltText('2016 Toyota Land Cruiser').getAttribute('src')).toBe('/a.jpg');
    expect(screen.getByTestId('card-photo-counter').textContent).toContain('1/6');
    const thumbs = within(screen.getByTestId('card-thumbnails')).getAllByRole('button');
    expect(thumbs).toHaveLength(4);
    expect(thumbs[3].textContent).toContain('+2');
    expect(thumbs[3].textContent).toContain('More');
  });

  it('selecting a thumbnail swaps the main photo and the counter', () => {
    setup(imgs);
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 3 of 6' }));
    expect(screen.getByAltText('2016 Toyota Land Cruiser').getAttribute('src')).toBe('/c.jpg');
    expect(screen.getByTestId('card-photo-counter').textContent).toContain('3/6');
  });

  it('"+N More" and the expand control open the vehicle', () => {
    const onOpen = vi.fn();
    setup(imgs, onOpen);
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more photos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open 2016 Toyota Land Cruiser' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('a single photo has no thumbnail strip, and no photo shows an honest placeholder', () => {
    const { unmount } = setup(['/a.jpg']);
    expect(screen.queryByTestId('card-thumbnails')).toBeNull();
    unmount();
    setup([]);
    expect(screen.getByText('Photo not available')).toBeTruthy();
    expect(screen.queryByTestId('card-photo-counter')).toBeNull();
  });
});

describe('InventoryCardMedia overlays can be switched off for the inventory cards', () => {
  const props = { title: 'Car', images: ['https://a/1.jpg', 'https://a/2.jpg', 'https://a/3.jpg'], className: '', onOpen: () => {}, top: null };
  it('renders no thumbnail strip when showThumbnails is false', () => {
    render(<InventoryCardMedia {...props} showThumbnails={false} />);
    expect(screen.queryByTestId('card-thumbnails')).toBeNull();
  });
  it('renders no photo counter when showCounter is false', () => {
    render(<InventoryCardMedia {...props} showCounter={false} />);
    expect(screen.queryByTestId('card-photo-counter')).toBeNull();
  });
});

describe('public list source photo integrity', () => {
  it.each([[1600, 900], [900, 1600], [1200, 1200], [2400, 900]])('retains the original %i × %i photo', (width, height) => {
    render(<InventoryCardMedia title="Vehicle" images={['/seller-photo.jpg']} className="" onOpen={() => {}} top={<button>Save</button>} compactCatalogue />);
    const image = screen.getByAltText('Vehicle') as HTMLImageElement;
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: width }, naturalHeight: { value: height } });
    fireEvent.load(image);
    expect(image.getAttribute('data-status')).toBe('loaded');
    expect(image.getAttribute('data-fit')).toBe('contain');
    expect(image.closest('.kayard-vc-media')?.getAttribute('data-fixed-frame')).toBe('true');
    expect(image.getAttribute('src')).toBe('/seller-photo.jpg');
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });
  it('preserves the default grid fitting and the existing missing-photo fallback', () => {
    const { rerender } = render(<InventoryCardMedia title="Vehicle" images={['/seller-photo.jpg']} className="" onOpen={() => {}} top={null} />);
    expect(screen.getByAltText('Vehicle').getAttribute('data-fit')).toBe('cover');
    rerender(<InventoryCardMedia title="Vehicle" images={['/seller-photo.jpg']} className="" onOpen={() => {}} top={null} preservePhoto />);
    fireEvent.error(screen.getByAltText('Vehicle'));
    expect(screen.getByText('Photo not available')).toBeTruthy();
  });
});

describe('phone catalogue square photo preview', () => {
  const props = { title: 'Car', images: ['/seller-photo.jpg'], className: '', onOpen: () => {}, top: null, compactCatalogue: true };
  it.each([[1600, 900], [900, 1600], [1200, 1200], [2400, 900], [1400, 646], [416, 900], [1600, 1200]])('contains a %i × %i source inside the same square window without cropping or distorting it', (width, height) => {
    render(<InventoryCardMedia {...props} />);
    const image = screen.getByAltText('Car') as HTMLImageElement;
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: width }, naturalHeight: { value: height } });
    fireEvent.load(image);
    const media = image.closest('.kayard-vc-media') as HTMLElement;
    // The frame never depends on the photograph: no per-photo ratio, no wide/adaptive modes.
    expect(media).toHaveAttribute('data-fixed-frame', 'true');
    expect(media).not.toHaveAttribute('data-natural-photo');
    expect(media).not.toHaveAttribute('data-adaptive-phone-photo');
    expect(media).not.toHaveAttribute('data-phone-photo-wide');
    expect(media.style.getPropertyValue('--phone-photo-ratio')).toBe('');
    // No crop metadata exists for listing photos, so the safe default is contain for every ratio.
    expect(image).toHaveAttribute('data-fit', 'contain');
    expect(image).toHaveAttribute('src', '/seller-photo.jpg');
    const ambient = media.querySelector('.vehicle-photo-ambient');
    if (width === height) expect(ambient).toBeNull();
    else {
      expect(ambient).toHaveAttribute('aria-hidden','true');
      expect((ambient as HTMLElement).style.backgroundImage).toContain('seller-photo.jpg');
    }
    expect(media.querySelectorAll('img')).toHaveLength(1);
  });
  it('keeps the photo itself tappable with no photo counter, expand icon or bottom overlay', () => {
    const onOpen = vi.fn();
    render(<InventoryCardMedia {...props} onOpen={onOpen} images={['/a.jpg', '/b.jpg', '/c.jpg']} top={<button>Save</button>} bottom={<span>Verified dealer</span>} />);
    expect(screen.queryByTestId('card-photo-counter')).toBeNull();
    expect(screen.queryByText('Verified dealer')).toBeNull();
    expect(screen.getByRole('button', { name: /Open Car details/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Open Car details/ }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
  it('keeps the desktop and tablet list behaviour outside the phone catalogue', () => {
    render(<InventoryCardMedia title="Car" images={['/seller-photo.jpg']} className="" onOpen={() => {}} top={null} preservePhoto />);
    const media = screen.getByAltText('Car').closest('.kayard-vc-media') as HTMLElement;
    expect(media).not.toHaveAttribute('data-fixed-frame');
    expect(media).toHaveAttribute('data-natural-photo', 'true');
  });
});
