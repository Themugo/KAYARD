import {
  LayoutDashboard, Users, Car, Lock, UserCheck, Shield, Crown, Activity, Megaphone, Settings, ClipboardCheck, ClipboardList,
  TrendingUp, Flag, TicketCheck, Building2, Wrench, Gauge, DollarSign, PanelsTopLeft, type LucideIcon,
} from 'lucide-react';
import { getEffectivePermissions, canOpenAdminPage } from '../../utils/permissions';

/**
 * Single source of truth for administration navigation.
 *
 * Related destinations that serve one purpose are a SECTION: one sidebar entry, and a shared tab strip (AdminSectionTabs) above every member
 * page. Every member keeps its existing URL, component, permission rule and counter, so nothing is removed and no deep link breaks; only the
 * way the destinations are grouped changes. A destination appears in exactly one section.
 */
export interface AdminSectionMember {
  to: string;
  label: string;
  superadmin?: boolean;
  danger?: boolean;
}

export interface AdminSection {
  id: string;
  label: string;
  icon: LucideIcon;
  members: AdminSectionMember[];
}

export interface AdminNavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  sections: AdminSection[];
}

export const ADMIN_NAVIGATION_GROUPS: AdminNavigationGroup[] = [
  {
    id: 'command-centre', label: 'Command Centre', icon: LayoutDashboard,
    sections: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, members: [{ to: '/admin', label: 'Dashboard' }] },
      { id: 'insight', label: 'Analytics & Insight', icon: TrendingUp, members: [
        { to: '/admin/traffic-analytics', label: 'Traffic Analytics', superadmin: true },
        { to: '/admin/market-data', label: 'Market Data' },
      ] },
    ],
  },
  {
    id: 'marketplace', label: 'Marketplace', icon: Car,
    sections: [
      { id: 'listings', label: 'Listings', icon: Car, members: [
        { to: '/admin/cars', label: 'All Listings' },
        { to: '/admin/moderation', label: 'Safety Moderation' },
        { to: '/admin/featured-vehicles', label: 'Featured Vehicles' },
      ] },
      { id: 'auctions', label: 'Auctions', icon: Activity, members: [
        { to: '/admin/auctions', label: 'Auctions' },
        { to: '/admin/bids', label: 'Bids' },
      ] },
      { id: 'inspections', label: 'Inspections', icon: ClipboardCheck, members: [
        { to: '/admin/inspections', label: 'Inspections' },
        { to: '/admin/ntsa-queue', label: 'NTSA Queue' },
        { to: '/admin/provider-governance', label: 'Provider Governance' },
      ] },
      { id: 'public-site', label: 'Public Site', icon: PanelsTopLeft, members: [
        { to: '/admin/public-platform', label: 'Public Platform' },
        { to: '/admin/site-designs', label: 'Site Designs' },
      ] },
    ],
  },
  {
    id: 'accounts-onboarding', label: 'Accounts & Onboarding', icon: UserCheck,
    sections: [
      { id: 'applications', label: 'Applications', icon: ClipboardList, members: [
        { to: '/admin/applications', label: 'Registration' },
        { to: '/admin/dealer-verifications', label: 'Dealer Verification' },
        { to: '/admin/private-seller-applications', label: 'Personal Accounts' },
        { to: '/admin/inspector-applications', label: 'Inspectors' },
      ] },
      { id: 'people', label: 'People & Businesses', icon: Users, members: [
        { to: '/admin/users', label: 'Users' },
        { to: '/admin/sellers', label: 'Dealers' },
        { to: '/admin/businesses', label: 'Businesses & Ownership' },
      ] },
    ],
  },
  {
    id: 'finance', label: 'Finance', icon: DollarSign,
    sections: [
      { id: 'money', label: 'Escrow & Payments', icon: Lock, members: [
        { to: '/admin/escrows', label: 'Escrows' },
        { to: '/admin/transactions', label: 'Transactions' },
      ] },
    ],
  },
  {
    id: 'customers-growth', label: 'Customers & Growth', icon: Building2,
    sections: [
      { id: 'support', label: 'Support', icon: TicketCheck, members: [
        { to: '/admin/support-tickets', label: 'Support Tickets' },
        { to: '/admin/feedback', label: 'Feedback' },
      ] },
      { id: 'trust', label: 'Trust & Moderation', icon: Flag, members: [
        { to: '/admin/reports', label: 'Reports' },
        { to: '/admin/chats', label: 'Chats' },
        { to: '/admin/reviews', label: 'Reviews' },
      ] },
      { id: 'marketing', label: 'Marketing & Messaging', icon: Megaphone, members: [
        { to: '/admin/ads', label: 'Ad Manager' },
        { to: '/admin/broadcast', label: 'Broadcast' },
        { to: '/admin/communications', label: 'Messaging Rules' },
        { to: '/admin/referrals', label: 'Referrals' },
      ] },
    ],
  },
  {
    id: 'platform-security', label: 'Platform & Security', icon: Wrench,
    sections: [
      { id: 'operations', label: 'Operations', icon: Gauge, members: [
        { to: '/admin/control-room', label: 'Control Room' },
        { to: '/admin/platform-governance', label: 'Governance', superadmin: true },
        { to: '/admin/webhoist', label: 'System Overview', superadmin: true },
      ] },
      { id: 'security', label: 'Security & Recovery', icon: Shield, members: [
        { to: '/admin/security-log', label: 'Security Log' },
        { to: '/admin/platform-recovery', label: 'Platform Recovery' },
        { to: '/admin/panic-room', label: 'Panic Room', superadmin: true, danger: true },
      ] },
      { id: 'staff', label: 'Staff & Access', icon: Crown, members: [
        { to: '/admin/staff', label: 'Staff', superadmin: true },
        { to: '/admin/staff-permissions', label: 'Staff Permissions', superadmin: true },
        { to: '/admin/owners', label: 'Owners', superadmin: true },
      ] },
    ],
  },
];

export const ADMIN_SETTINGS_MEMBER: AdminSectionMember = { to: '/admin/settings', label: 'Settings' };
export const ADMIN_SETTINGS_SECTION: AdminSection = { id: 'settings', label: 'Settings', icon: Settings, members: [ADMIN_SETTINGS_MEMBER] };

export const ALL_ADMIN_SECTIONS: AdminSection[] = [...ADMIN_NAVIGATION_GROUPS.flatMap(g => g.sections), ADMIN_SETTINGS_SECTION];

/** Redirects for destinations that duplicated another page. The target keeps all permission checks. */
export const ADMIN_ROUTE_REDIRECTS: Record<string, string> = {
  '/admin/support': '/admin/support-tickets',
};

type NavUser = { role?: string; permissions?: string[] } | null | undefined;

/** Paths this administrator may open from navigation. Same rule the sidebar always used: superadmin sees all, others by permission. */
export function permittedAdminPaths(user: NavUser): Set<string> {
  const paths = new Set<string>();
  if (!user) return paths;
  const members = ALL_ADMIN_SECTIONS.flatMap(s => s.members);
  if (user.role === 'superadmin') { members.forEach(m => paths.add(m.to)); return paths; }
  const perms = getEffectivePermissions(user as never);
  members.forEach(member => { if (!member.danger && !member.superadmin && canOpenAdminPage(user as never, member.to, perms)) paths.add(member.to); });
  return paths;
}

export function sectionForPath(pathname: string): AdminSection | undefined {
  const path = pathname.replace(/\/$/, '') || '/';
  return ALL_ADMIN_SECTIONS.find(s => s.members.some(m => (m.to === '/admin' ? path === '/admin' : path === m.to || path.startsWith(`${m.to}/`))));
}

