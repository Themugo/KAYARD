import { describe, expect, it } from 'vitest';
import cases from '../../../../backend/tests/fixtures/registrationPhoneCases.json';
import { isValidRegistrationPhone, validateAccount, PASSWORD_RULES, PASSWORD_MAX_LENGTH } from '../../../components/onboarding/validation';

// The backend schema (backend/validation/auth.schema.js) is the authoritative contract; these cases are shared with its jest suite.
const form = { name: 'Jane Doe', email: 'jane@example.co.ke', phone: '', password: 'Str0ng!Pass', businessName: '', location: '' };

describe('registration validation parity with the backend contract', () => {
  it.each(cases.valid)('accepts phone %j', (phone) => expect(isValidRegistrationPhone(phone)).toBe(true));
  it.each(cases.invalid)('rejects phone %j', (phone) => expect(isValidRegistrationPhone(phone)).toBe(false));

  it('personal accounts: phone optional, valid phone ok, garbage phone rejected on the submitted payload', () => {
    expect(validateAccount({ ...form }, 'user')).toEqual({});
    expect(validateAccount({ ...form, phone: '0712345678' }, 'user')).toEqual({});
    expect(validateAccount({ ...form, phone: 'abc' }, 'user').phone).toBeTruthy();
  });
  it('dealers: phone, business name and location are required', () => {
    const e = validateAccount({ ...form }, 'dealer');
    expect(e.phone && e.businessName && e.location).toBeTruthy();
    expect(validateAccount({ ...form, phone: '0712345678', businessName: 'X Motors', location: 'Nairobi' }, 'dealer')).toEqual({});
  });
  it('whitespace-only and one-character names are rejected; padded names are judged trimmed', () => {
    expect(validateAccount({ ...form, name: '    ' }, 'user').name).toBeTruthy();
    expect(validateAccount({ ...form, name: ' a ' }, 'user').name).toBeTruthy();
    expect(validateAccount({ ...form, name: '  Zoë Müller ' }, 'user')).toEqual({});
  });
  it('password rules match the backend (8-128, upper, lower, digit, special)', () => {
    expect(PASSWORD_MAX_LENGTH).toBe(128);
    expect(PASSWORD_RULES.map((r) => r.id)).toEqual(['length', 'upper', 'lower', 'digit', 'special']);
    expect(validateAccount({ ...form, password: `Aa1!${'x'.repeat(125)}` }, 'user').password).toBeTruthy();
    expect(validateAccount({ ...form, password: `Aa1!${'x'.repeat(124)}` }, 'user')).toEqual({});
    expect(validateAccount({ ...form, password: 'short1A!' }, 'user')).toEqual({});
    expect(validateAccount({ ...form, password: 'alllowercase1!' }, 'user').password).toBeTruthy();
  });
});
