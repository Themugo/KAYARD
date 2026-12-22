import { request } from '../api/httpRequest';

export type ApplicationKind = 'dealer' | 'inspection_company' | 'garage_business';
export type ApplicationStatus = 'registered' | 'pending' | 'info_requested' | 'approved' | 'rejected' | 'suspended';
export type ApplicationAction = 'approve' | 'reject' | 'request_info' | 'suspend' | 'reinstate' | 'request_suspension' | 'request_reinstatement';

export interface ApplicationRow {
  kind: ApplicationKind;
  id: string;
  verificationId: string | null;
  applicantUserId: string | null;
  applicantName: string | null;
  email: string | null;
  phone: string | null;
  emailVerified: boolean;
  businessName: string | null;
  location: string | null;
  status: ApplicationStatus;
  registeredAt: string;
  submittedAt: string | null;
  documentsSubmitted: boolean;
  outstanding: string[];
  infoRequest: { at: string | null; message: string | null } | null;
  reason: string | null;
  source: 'self_registration';
  actions: ApplicationAction[];
  lifecycleStage?: string;
}

export interface ApplicationHistoryEntry { at: string; action: string; actor: string | null; actorRole?: string | null; note: string | null }
export interface ApplicationDetail extends ApplicationRow { history: ApplicationHistoryEntry[] }

export interface ApplicationList {
  items: ApplicationRow[];
  counts: Record<'all' | ApplicationStatus, number>;
  byKind: Record<ApplicationKind, number>;
  truncated: boolean;
  pagination: { page: number; limit: number; total: number; pages: number };
}

export interface ApplicationQuery { kind?: ApplicationKind | 'all'; status?: ApplicationStatus | 'all'; source?: 'all' | 'self_registration'; q?: string; page?: number; limit?: number }

export async function listApplications(query: ApplicationQuery): Promise<ApplicationList> {
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '' && v !== 'all') params[k] = v;
  const res = await request<{ success: boolean } & ApplicationList>('/api/admin/applications', { params });
  return res;
}

export async function getApplication(kind: ApplicationKind, id: string): Promise<ApplicationDetail> {
  const res = await request<{ success: boolean; application: ApplicationDetail }>(`/api/admin/applications/${kind}/${id}`);
  return res.application;
}

export interface DecisionInput { decision: 'approve' | 'reject' | 'request_info' | 'suspend' | 'reinstate'; reason?: string; notes?: string; route?: 'premises' | 'alternative' }

/**
 * Decisions are made through the EXISTING audited endpoints (the workspace never decides anything itself):
 *   dealer   -> /api/verification/admin/:verificationId/{approve|reject|request-info|suspend|reinstate}
 *   business -> /api/admin/inspection-governance/providers/:id/decision
 * Nothing is reported as done unless the server answered success.
 */
export async function decideApplication(row: Pick<ApplicationRow, 'kind' | 'id' | 'verificationId'>, input: DecisionInput): Promise<void> {
  if (row.kind === 'dealer') {
    if (!row.verificationId) throw new Error('This dealer has not submitted an application yet, so there is nothing to decide.');
    const base = `/api/verification/admin/${row.verificationId}`;
    switch (input.decision) {
      case 'approve': await request(`${base}/approve`, { method: 'POST', body: { adminNotes: input.notes || '' } }); return;
      case 'reject': await request(`${base}/reject`, { method: 'POST', body: { rejectionReason: input.reason || '' } }); return;
      case 'request_info': await request(`${base}/request-info`, { method: 'POST', body: { message: input.reason || '' } }); return;
      case 'suspend': await request(`${base}/suspend`, { method: 'POST', body: { suspensionReason: input.reason || '' } }); return;
      case 'reinstate': await request(`${base}/reinstate`, { method: 'POST', body: {} }); return;
    }
  }
  const body: Record<string, unknown> = { decision: input.decision };
  if (input.route) body.route = input.route;
  if (input.notes) body.notes = input.notes;
  if (input.reason) body.reason = input.reason;
  await request(`/api/admin/inspection-governance/providers/${row.id}/decision`, { method: 'POST', body });
}

// ── Businesses & governance (read-only directory and superadmin overview) ──
export type BusinessKind = ApplicationKind;
export interface BusinessRow { kind: BusinessKind; id: string; businessName: string | null; ownerName: string | null; ownerEmail: string | null; status: string; location: string | null; staffCount: number; createdAt: string; transferable: boolean; transferPending?: boolean }
export interface BusinessList { items: BusinessRow[]; byKind: Record<BusinessKind, number>; pagination: { page: number; limit: number; total: number; pages: number } }
export interface BusinessDetail { kind: BusinessKind; id: string; businessName: string | null; owner: { name: string | null; email: string | null; phone?: string | null } | null; status: string; location: string | null; createdAt: string;
  members: Array<{ name: string | null; email?: string | null; role: string | null; status: string | null }>;
  transfers: Array<{ id: string; status: string; from: string | null; to: string | null; initiatedAt: string; completedAt: string | null }>;
  history: Array<{ at: string; action: string; actor: string | null; actorRole: string | null }>; ownershipNote: string | null }
export async function listBusinesses(query: { kind?: string; status?: string; q?: string; page?: number; limit?: number }): Promise<BusinessList> {
  const params: Record<string, unknown> = {}; for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '' && v !== 'all') params[k] = v;
  return request<{ success: boolean } & BusinessList>('/api/admin/businesses', { params });
}
export async function getBusiness(kind: BusinessKind, id: string): Promise<BusinessDetail> {
  return (await request<{ success: boolean; business: BusinessDetail }>(`/api/admin/businesses/${kind}/${id}`)).business;
}
export interface GovernanceOverview {
  privilegedAccess: { activeSuperadmins: number; activeAdmins: number; lastSuperadminProtected: boolean; note: string | null };
  enforcement: { suspendedAccounts: number };
  onboardingAuthority: { dealerDecisionAuthority: 'owner_only' | 'admins'; policySource: string; pendingDealerApplications: number };
  ownershipTransfers: { open: number; completedLast30Days: number };
  recentActivity: Array<{ at: string; action: string; actor: string | null; actorRole: string | null; target: string | null }>;
  generatedAt: string;
}
export async function getGovernanceOverview(): Promise<GovernanceOverview> {
  return (await request<{ success: boolean; overview: GovernanceOverview }>('/api/admin/governance/overview')).overview;
}

export interface PrivilegedAccount { id: string; name: string; email: string; role: 'admin' | 'superadmin'; status: string; lastActive: string | null; createdAt: string }
export interface GovernanceAuditItem { id: string; at: string; action: string; actorId: string | null; actorName: string | null; actorRole: string | null; entityType: string | null; entityId: string | null; details: Record<string, unknown> }
export interface GovernanceAuditPage { items: GovernanceAuditItem[]; total: number; page: number; limit: number }
export interface SecuritySignals { windowDays: number; since: string; refusedActions: { action: string; count: number }[]; bannedAccounts: number; bansInWindow: number; suspendedDealers: number; generatedAt: string }
export async function listPrivilegedAccounts(): Promise<PrivilegedAccount[]> {
  return (await request<{ success: boolean; items: PrivilegedAccount[] }>('/api/admin/governance/privileged-accounts')).items;
}
export async function getGovernanceAudit(params: { q?: string; category?: 'governance' | 'all'; from?: string; to?: string; page?: number; limit?: number } = {}): Promise<GovernanceAuditPage> {
  const qs = new URLSearchParams(); Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') qs.set(k, String(v)); });
  return await request<GovernanceAuditPage & { success: boolean }>(`/api/admin/governance/audit?${qs.toString()}`);
}
export async function getSecuritySignals(days = 7): Promise<SecuritySignals> {
  return (await request<{ success: boolean; signals: SecuritySignals }>(`/api/admin/governance/security-signals?days=${days}`)).signals;
}

// ── Provider platform fees (read: any admin; set: delegated provider_fee_manage only) ──
export interface FeeTerms { id: string | null; mode: 'per_deal' | 'per_account'; commissionPercent: number; flatFee: number; minFee: number | null; maxFee: number | null; accountFeeMonthly: number; effectiveFrom: string | null; reason?: string; accountFeeCollected: boolean; isDefault?: boolean }
export interface FeeState { current: FeeTerms; upcoming: FeeTerms[]; history: FeeTerms[] }
export interface FeeInput { mode: 'per_deal' | 'per_account'; commissionPercent?: number; flatFee?: number; minFee?: number | null; maxFee?: number | null; accountFeeMonthly?: number; effectiveFrom?: string; reason: string }
export async function getProviderFees(providerId: string): Promise<FeeState> {
  return (await request<{ success: boolean; data: FeeState }>(`/api/admin/inspection-governance/providers/${providerId}/fees`)).data;
}
export async function setProviderFees(providerId: string, input: FeeInput): Promise<FeeTerms> {
  return (await request<{ success: boolean; data: FeeTerms }>(`/api/admin/inspection-governance/providers/${providerId}/fees`, { method: 'PUT', body: input })).data;
}
