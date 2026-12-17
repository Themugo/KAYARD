import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { useAdminModalBehavior } from '../../../components/admin/useAdminModalBehavior';

function Page() {
  useAdminModalBehavior();
  const [open, setOpen] = useState(false);
  const [saving] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen(true)}>Open details</button>
      {open && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="modal-box">
            <h3>Listing details</h3>
            <input aria-label="Reason" />
            <button className="modal-close" aria-label="Close" onClick={() => !saving && setOpen(false)}>x</button>
          </div>
        </div>
      )}
    </div>
  );
}
afterEach(cleanup);

describe('admin modal behaviour', () => {
  it('gives overlays dialog semantics, moves focus in, closes on Escape and returns focus', async () => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open details' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Listing details' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Reason')));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
  it('does nothing on Escape when no modal is open', () => {
    render(<Page />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
