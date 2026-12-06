import { request } from '../api/httpRequest';
export interface OwnedBusiness { id: string; name: string; kind: 'inspection_company' | 'garage_business'; status: string }
export interface TransferRow { id: string; business_id: string; businessName: string | null; status: 'pending' | 'completed' | 'declined' | 'cancelled' | 'expired'; direction: 'incoming' | 'outgoing'; reason: string | null; initiated_at: string; expires_at: string; completed_at: string | null }
export async function loadTransfers() { return request<{ success: boolean; transfers: TransferRow[]; businesses: OwnedBusiness[] }>('/api/business-ownership'); }
export const startTransfer = (b: { businessId: string; toEmail: string; password: string; reason?: string }) => request('/api/business-ownership', { method: 'POST', body: b });
export const acceptTransfer = (id: string, password: string) => request(`/api/business-ownership/${id}/accept`, { method: 'POST', body: { password } });
export const declineTransfer = (id: string) => request(`/api/business-ownership/${id}/decline`, { method: 'POST', body: {} });
export const cancelTransfer = (id: string) => request(`/api/business-ownership/${id}/cancel`, { method: 'POST', body: {} });
