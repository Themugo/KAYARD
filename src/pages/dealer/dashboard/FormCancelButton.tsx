import React from 'react';

/** Shared secondary "Cancel" for dashboard forms: leaves the form without saving. Always keyboard-reachable and at least 44px tall. */
export default function FormCancelButton({ onClick, disabled, label = 'Cancel' }: { onClick: () => void; disabled?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid="form-cancel"
      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#B9D3CF] bg-white px-4 text-sm font-medium text-[#0A3340] hover:bg-[#F3FAF9] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]">
      {label}
    </button>
  );
}
