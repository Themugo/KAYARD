// utils/phoneNormalization.js
// Canonical server-side phone policy for REGISTRATION input (backend schema is the authoritative contract).
//  - Kenyan numbers (07xx, 01xx, 2547xx, +2547xx, with spaces/dashes/dots/brackets) -> "2547XXXXXXXX" / "2541XXXXXXXX".
//    This is the form every existing consumer (OTP, M-Pesa, formatPhone) already uses, so it is deliberately unchanged.
//  - Other international numbers must be E.164 with a leading "+" (8-15 digits, first digit 1-9) -> "+<digits>".
//  - Anything else (letters, punctuation only, wrong length, a Kenyan-looking number that is not a valid Kenyan number) is rejected.
import { formatPhone } from "./format.js";

const stripSeparators = (v) => String(v).trim().replace(/[\s\-().]/g, "");

export const normalizeRegistrationPhone = (raw) => {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  const compact = stripSeparators(raw);
  if (compact === "") return String(raw).trim() === "" ? { ok: true, value: undefined } : { ok: false }; // punctuation-only ("--", "...") is garbage, not "empty"
  if (!/^\+?\d+$/.test(compact)) return { ok: false };

  const kenyaLike = /^(0|\+?254)/.test(compact);
  if (kenyaLike) {
    const kenya = formatPhone(compact);
    return kenya ? { ok: true, value: kenya } : { ok: false };
  }
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return { ok: true, value: compact };
  return { ok: false };
};
