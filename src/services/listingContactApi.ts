import { request } from '../api/httpRequest';

export interface ListingContactOptions { sellerId: string; phone: string | null; whatsapp: string | null }

export async function getListingContactOptions(vehicleId: string): Promise<ListingContactOptions> {
  const response = await request<{ success: boolean; data: ListingContactOptions }>(`/api/cars/${encodeURIComponent(vehicleId)}/contact-options`, { dedupe: false });
  if (response.success !== true || !response.data?.sellerId) throw new Error('Seller contact details are unavailable.');
  return response.data;
}

export async function publishListingWhatsApp(vehicleId: string, enabled: boolean): Promise<string | null> {
  const response = await request<{ success: boolean; whatsapp: string | null }>(`/api/cars/${encodeURIComponent(vehicleId)}/public-whatsapp`, {
    method: 'PUT', body: JSON.stringify({ enabled }),
  });
  if (response.success !== true) throw new Error('WhatsApp setting could not be confirmed.');
  return response.whatsapp;
}
