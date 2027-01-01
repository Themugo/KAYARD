import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const getDealerProfile = vi.fn();
const apiGet = vi.fn();
const contactOptions = vi.fn();
vi.mock('../../services/listingContactApi', () => ({ getListingContactOptions: (...a: unknown[]) => contactOptions(...a) }));
vi.mock('../../services/dealerPlatformApi', () => ({ getDealerProfile: (...a: unknown[]) => getDealerProfile(...a) }));
vi.mock('../../api/httpClient', () => ({ api: { get: (...a: unknown[]) => apiGet(...a) } }));

import * as vehicleApi from '../../services/vehicleApi';
import { DealerProfilePage } from '../../components/dealer/DealerProfilePage';

const profile = { success: true, data: { id: 'd1', businessName: 'Amani Motors', bio: 'Family-run showroom.', location: 'Westlands, Nairobi', logoUrl: 'https://res.cloudinary.com/demo/logo.png', bannerUrl: null, verified: true, memberSince: '2024-03-01T00:00:00Z', stats: { activeListings: 1, averageRating: null, totalReviews: 0 } } };

beforeEach(() => { getDealerProfile.mockReset(); apiGet.mockReset(); contactOptions.mockReset(); });

describe('public dealer storefront', () => {
  it('shows business details, verified badge and published vehicles linking to the vehicle page', async () => {
    getDealerProfile.mockResolvedValue(profile);
    apiGet.mockResolvedValue({ data: { data: [{ id: 'c1', title: '2019 Toyota Prado', price: 4500000, year: 2019, mileage: 52000, city: 'Nairobi', coverImage: 'https://res.cloudinary.com/demo/c1.jpg' }] } });
    render(<DealerProfilePage dealerId="d1" />);
    expect(await screen.findByRole('heading', { name: /Amani Motors/ })).toBeTruthy();
    expect(screen.getByText('Verified dealer')).toBeTruthy();
    expect(screen.getByText('Family-run showroom.')).toBeTruthy();
    const link = await screen.findByRole('link', { name: /2019 Toyota Prado/ });
    expect(link.getAttribute('href')).toBe('/cars/c1');
    expect(apiGet).toHaveBeenCalledWith('/cars', { params: { dealer: 'd1', limit: 48 } });
    contactOptions.mockResolvedValue({sellerId:'d1',phone:'254712345678',whatsapp:'254712345678'});
    const spy = vi.spyOn(vehicleApi, 'getCarById').mockResolvedValue({ id: 'c1', status: 'available', dealer: { id:'d1', role:'dealer', name: 'Amani Motors', phone: '0712345678' } } as any);
    try {
      fireEvent.click(screen.getByRole('button', { name: /Contact dealer/ }));
      expect((await screen.findByRole('link', { name: /Call seller/ })).getAttribute('href')).toBe('tel:+254712345678');
      expect(spy).toHaveBeenCalledWith('c1');
      expect(contactOptions).toHaveBeenCalledWith('c1');
      expect(screen.getByRole('link',{name:/WhatsApp/}).getAttribute('href')).toContain('https://wa.me/254712345678?text=');
    } finally { spy.mockRestore(); }
  });
  it('always scopes inventory filters to the published dealer and uses the public location for directions', async () => {
    getDealerProfile.mockResolvedValue(profile);
    apiGet.mockResolvedValue({data:{data:[],pagination:{total:0,pages:1}}});
    render(<DealerProfilePage dealerId="d1" />);
    await screen.findByRole('heading',{name:/Amani Motors/});
    expect(screen.getByRole('link',{name:/directions/i})).toHaveAttribute('href','https://www.google.com/maps/dir/?api=1&destination=Westlands%2C%20Nairobi');
    fireEvent.change(screen.getByLabelText('Fuel'),{target:{value:'Diesel'}});
    fireEvent.change(screen.getByLabelText('Transmission'),{target:{value:'Automatic'}});
    fireEvent.change(screen.getByLabelText('Sort'),{target:{value:'price_asc'}});
    await waitFor(()=>expect(apiGet).toHaveBeenLastCalledWith('/cars',{params:{dealer:'d1',limit:48,fuel:'Diesel',transmission:'Automatic',sort:'price_asc'}}));
  });
  it('does not show the verified badge for an unverified preview', async () => {
    getDealerProfile.mockResolvedValue({ ...profile, data: { ...profile.data, verified: false } });
    apiGet.mockResolvedValue({ data: { data: [] } });
    render(<DealerProfilePage dealerId="d1" />);
    await screen.findByRole('heading', { name: /Amani Motors/ });
    expect(screen.queryByText('Verified dealer')).toBeNull();
    expect(await screen.findByText(/No vehicles are listed/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Contact dealer' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('renders a calm not-available page for a 404 (pending, suspended or unknown dealer)', async () => {
    getDealerProfile.mockRejectedValue({ response: { status: 404 } });
    render(<DealerProfilePage dealerId="nope" />);
    expect(await screen.findByText(/isn’t available/)).toBeTruthy();
    expect(apiGet).not.toHaveBeenCalled();
  });
  it('shows a retryable error when the profile cannot be loaded', async () => {
    getDealerProfile.mockRejectedValue({ response: { status: 500 } });
    render(<DealerProfilePage dealerId="d1" />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
  it('keeps the profile visible and says so when only the inventory fails', async () => {
    getDealerProfile.mockResolvedValue(profile);
    apiGet.mockRejectedValue(new Error('network'));
    render(<DealerProfilePage dealerId="d1" />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/couldn’t load the vehicles/));
    expect(screen.getByRole('heading', { name: /Amani Motors/ })).toBeTruthy();
  });
});
