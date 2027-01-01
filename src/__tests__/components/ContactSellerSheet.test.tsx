import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const api = vi.hoisted(() => ({ getCarById: vi.fn(), getListingContactOptions: vi.fn() }));
vi.mock('../../services/listingContactApi', () => ({ getListingContactOptions: api.getListingContactOptions }));
vi.mock('../../services/vehicleApi', async () => {
  const actual = await vi.importActual<typeof import('../../services/vehicleApi')>('../../services/vehicleApi');
  return { ...actual, getCarById: api.getCarById };
});
import ContactSellerSheet, { toWhatsAppNumber } from '../../features/VehicleMarketplace/components/ContactSellerSheet';

const car = (phone?: string) => ({ id: 'c1', title: 'T', brand: 'Toyota', model: 'Prado', year: 2020, price: 1, status: 'available', images: [], dealer: { id: 'd', name: 'Jane Motors', phone, role: 'dealer' } });
const open = () => render(<ContactSellerSheet vehicleId="c1" title="2020 Toyota Prado" onClose={vi.fn()} onOpenListing={vi.fn()} />);

describe('ContactSellerSheet (no account needed)', () => {
  beforeEach(() => {
    api.getCarById.mockReset();
    api.getListingContactOptions.mockReset();
    api.getListingContactOptions.mockImplementation(async () => { const result = await api.getCarById(); const phone = result?.dealer?.phone || null; return { sellerId: 'd', phone, whatsapp: phone }; });
  });

  it('offers Call and independently authorized WhatsApp straight from the contact record', async () => {
    api.getCarById.mockResolvedValue(car('0712 345 678'));
    api.getListingContactOptions.mockResolvedValue({ sellerId: 'd', phone: '0712345678', whatsapp: '254712345678' });
    open();
    const call = await screen.findByRole('link', { name: /Call/ });
    expect(call.getAttribute('href')).toBe('tel:+254712345678');
    const wa = screen.getByRole('link', { name: /WhatsApp/ });
    expect(wa.getAttribute('target')).toBe('_blank');
    expect(wa.getAttribute('href')).toContain('https://wa.me/254712345678?text=');
  });

  it('shows the authorized number with a copy action so desktop visitors can call without a tel: handler', async () => {
    api.getCarById.mockResolvedValue(car('0712345678'));
    api.getListingContactOptions.mockResolvedValue({ sellerId: 'd', phone: '254712345678', whatsapp: null });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    open();
    expect(await screen.findByTestId('seller-phone')).toHaveTextContent('+254 712 345 678');
    fireEvent.click(screen.getByRole('button', { name: /Copy number/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('+254712345678'));
    expect(await screen.findByText('Number copied.')).toBeInTheDocument();
  });

  it('preserves canonical international contact digits returned by the server', async () => {
    api.getCarById.mockResolvedValue(car('+44 7700 900000'));
    api.getListingContactOptions.mockResolvedValue({ sellerId: 'd', phone: '447700900000', whatsapp: '447700900000' });
    open();
    expect((await screen.findByRole('link', { name: /Call/ })).getAttribute('href')).toBe('tel:+447700900000');
    expect(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).toContain('https://wa.me/447700900000?text=');
  });

  it('uses the registered number for WhatsApp by default and says what happens if it is not on WhatsApp', async () => {
    api.getCarById.mockResolvedValue(car('0712345678'));
    api.getListingContactOptions.mockResolvedValue({ sellerId: 'd', phone: '254712345678', whatsapp: '254712345678' });
    open();
    const wa = await screen.findByRole('link', { name: /WhatsApp/ });
    expect(wa.getAttribute('href')).toContain('https://wa.me/254712345678?text=');
    expect(screen.getByText(/If it is not on WhatsApp, WhatsApp will say so/)).toBeInTheDocument();
  });

  it('offers no WhatsApp link, and no opt-in control, when the seller shares no number', async () => {
    api.getCarById.mockResolvedValue(car(undefined));
    api.getListingContactOptions.mockResolvedValue({ sellerId: 'd', phone: null, whatsapp: null });
    open();
    await screen.findByText(/WhatsApp is not available/);
    expect(screen.queryByRole('link', { name: /WhatsApp|Call/ })).toBeNull();
    expect(screen.queryByText(/Publish my verified phone/)).toBeNull();
  });

  it('rejects a contact response belonging to a different seller', async () => {
    api.getCarById.mockResolvedValue(car('0712345678'));
    api.getListingContactOptions.mockResolvedValue({ sellerId: 'other', phone: '0712345678', whatsapp: '0712345678' });
    open();
    await screen.findByText(/could not load the seller details/);
    expect(screen.queryByRole('link', { name: /Call|WhatsApp/ })).toBeNull();
  });

  it('says plainly when the seller shares no number and still offers the listing', async () => {
    api.getCarById.mockResolvedValue(car(undefined));
    const onOpenListing = vi.fn();
    render(<ContactSellerSheet vehicleId="c1" title="x" onClose={vi.fn()} onOpenListing={onOpenListing} />);
    await screen.findByText(/has not shared a phone number/);
    expect(screen.queryByRole('link', { name: /Call/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /View full listing/ }));
    expect(onOpenListing).toHaveBeenCalled();
  });

  it('does not produce callable links for malformed numbers', async () => {
    api.getCarById.mockResolvedValue(car('invalid 123456789'));
    open();
    await screen.findByText(/has not shared a phone number/);
    expect(screen.queryByRole('link', { name: /Call|WhatsApp/ })).toBeNull();
  });

  it('only invokes KAYARD account messaging when explicitly selected', async () => {
    api.getCarById.mockResolvedValue(car('0712345678'));
    const onMessageSeller = vi.fn();
    render(<ContactSellerSheet vehicleId="c1" title="x" onClose={vi.fn()} onMessageSeller={onMessageSeller} />);
    await screen.findByRole('link', { name: /Call/ });
    expect(onMessageSeller).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Chat on KAYARD/ }));
    expect(onMessageSeller).toHaveBeenCalledOnce();
  });

  it('shows an honest message when the listing cannot be loaded', async () => {
    api.getCarById.mockResolvedValue(null);
    open();
    await screen.findByText(/could not load the seller details/);
  });

  it('recovers after the contact endpoint fails and never uses an unauthorized number as a fallback', async () => {
    api.getCarById.mockResolvedValue(car('0712345678'));
    api.getListingContactOptions.mockRejectedValueOnce(new Error('Route not found')).mockResolvedValueOnce({ sellerId: 'd', phone: '254712345678', whatsapp: '254712345678' });
    open();
    expect(await screen.findByText(/could not load the seller details/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp|Call/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Retry contact details/ }));
    expect((await screen.findByRole('link', { name: /WhatsApp/ })).getAttribute('href')).toContain('https://wa.me/254712345678?text=');
    expect(api.getListingContactOptions).toHaveBeenCalledTimes(2);
  });

  it('normalises Kenyan numbers for WhatsApp', () => {
    expect(toWhatsAppNumber('0712 345 678')).toBe('254712345678');
    expect(toWhatsAppNumber('+254 712 345 678')).toBe('254712345678');
    expect(toWhatsAppNumber('712345678')).toBe('254712345678');
    expect(toWhatsAppNumber('0112 345 678')).toBe('254112345678');
    expect(toWhatsAppNumber('00254 712 345 678')).toBe('254712345678');
    expect(toWhatsAppNumber('254712345678')).toBe('254712345678');
    expect(toWhatsAppNumber('+44 7700 900000')).toBe('447700900000');
    expect(toWhatsAppNumber('12')).toBe('');
    expect(toWhatsAppNumber('254712')).toBe('');
    expect(toWhatsAppNumber('0712345678 ext 2')).toBe('');
  });
});
