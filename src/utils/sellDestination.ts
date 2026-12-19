// Where the homepage "Sell a Car" / "Sell Your Vehicle" actions lead, by account type.
// The personal Create Listing section only exists for personal (`user`) accounts. Dealers list from their own business
// workspace and staff accounts do not own personal listings, so each gets the destination that actually serves the intent
// instead of falling through to a dashboard that has no such section. Presentation only: the backend still decides access.
import { isStaffRole } from './staffRoles';

export type SellIntentSection = 'create-listing' | 'my-vehicles';
export type SellDestination =
  | { kind: 'personal' }
  | { kind: 'dealer'; section: 'inventory'; mode?: 'new' }
  | { kind: 'staff'; staff: true }
  | { kind: 'other' };

export const isSellIntentSection = (section: string | null | undefined): section is SellIntentSection =>
  section === 'create-listing' || section === 'my-vehicles';

export function sellDestinationFor(role: unknown, section: SellIntentSection): SellDestination {
  const r = String(role || '').toLowerCase();
  if (r === 'user' || r === '') return { kind: 'personal' };
  if (r === 'dealer') return section === 'create-listing' ? { kind: 'dealer', section: 'inventory', mode: 'new' } : { kind: 'dealer', section: 'inventory' };
  if (isStaffRole(r)) return { kind: 'staff', staff: true };
  return { kind: 'other' };
}
