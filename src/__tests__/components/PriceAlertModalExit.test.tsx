import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../context/MarketplaceContext', () => ({ useMarketplace: () => ({ setPriceAlert: vi.fn(), removePriceAlert: vi.fn() }) }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'user' } }) }));
import { PriceAlertModal } from '../../components/detail/PriceAlertModal';

const vehicle: any = { id: 'v1', title: '2020 Mazda CX5', price: 1850000, images: [] };
const setup = (onClose = vi.fn()) => { render(<PriceAlertModal isOpen onClose={onClose} vehicle={vehicle} onShowToast={() => {}} />); return onClose; };

describe('PriceAlertModal exit paths', () => {
  it('is an accessible modal dialog with a labelled close button', () => {
    setup();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('price-alert-title');
    expect(screen.getByRole('button', { name: 'Close price alert' })).toBeTruthy();
  });
  it('closes with the close button, Cancel and Escape', () => {
    const onClose = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Close price alert' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
  it('does not listen for Escape when closed', () => {
    const onClose = vi.fn();
    render(<PriceAlertModal isOpen={false} onClose={onClose} vehicle={vehicle} onShowToast={() => {}} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});
