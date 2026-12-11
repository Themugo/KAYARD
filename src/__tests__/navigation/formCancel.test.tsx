import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FormCancelButton from '../../pages/dealer/dashboard/FormCancelButton';

describe('FormCancelButton', () => {
  it('calls onClick without submitting and respects disabled', () => {
    const onClick = vi.fn();
    const { rerender } = render(<FormCancelButton onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancel' }).getAttribute('type')).toBe('button');
    rerender(<FormCancelButton onClick={onClick} disabled />);
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
