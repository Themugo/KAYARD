import { useEffect } from 'react';

import { SITE_ORIGIN as BASE } from '../../../utils/seoMeta';

function inject(json: any): () => void {
  const el = document.createElement('script');
  el.type = 'application/ld+json';
  el.textContent = JSON.stringify(json);
  document.head.appendChild(el);
  return () => el.remove();
}

interface VehicleStructuredDataProps {
  car: any;
}

export function VehicleStructuredData({ car }: VehicleStructuredDataProps) {
  useEffect(() => {
    const id = car?.id || car?._id;
    if (!id) return;
    const price = Number(car.price);
    const available = ['available', 'active', 'published'].includes(String(car.status).toLowerCase());
    const img = car.images?.[0]?.url || car.images?.[0] || '';
    return inject({
      '@context': 'https://schema.org',
      '@type': 'Vehicle',
      '@id': `${BASE}/cars/${encodeURIComponent(id)}`,
      url: `${BASE}/cars/${encodeURIComponent(id)}`,
      name: car.title,
      description: car.description || `${car.year} ${car.brand} ${car.model} for sale in ${car.location?.city || 'Kenya'}`,
      image: typeof img === 'string' && img ? img : undefined,
      brand: { '@type': 'Brand', name: car.brand },
      model: car.model,
      vehicleTransmission: car.transmission,
      fuelType: car.fuel,
      vehicleEngine: car.engine ? { '@type': 'EngineSpecification', name: car.engine } : undefined,
      mileageFromOdometer: car.mileage ? { '@type': 'QuantitativeValue', value: car.mileage, unitCode: 'KMT' } : undefined,
      bodyType: car.bodyType,
      color: car.color,
      vehicleConfiguration: car.drivetrain,
      productionDate: car.year ? `${car.year}` : undefined,
      condition: car.condition === 'new' ? 'https://schema.org/NewCondition' : car.condition === 'used' ? 'https://schema.org/UsedCondition' : undefined,
      offers: Number.isFinite(price) && price > 0 && (available || car.status === 'sold') ? {
        '@type': 'Offer',
        price: price,
        priceCurrency: 'KES',
        availability: car.status === 'sold' ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
        url: `${BASE}/cars/${encodeURIComponent(id)}`,
        seller: car.dealer ? {
          '@type': car.dealer.role === 'dealer' ? 'AutoDealer' : 'Person',
          name: car.dealer.businessName || car.dealer.name || 'Seller',
        } : undefined,
      } : undefined,
      ...(car.auctionStatus === 'live' ? {
        additionalProperty: {
          '@type': 'PropertyValue',
          name: 'Auction',
          value: 'Live',
        },
      } : {}),
    });
  }, [car]);
  return null;
}

export function WebSiteStructuredData() {
  useEffect(() => inject({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    url: BASE,
    name: 'KAYARD.KE',
    description: "Kenya's Premium Car Marketplace",
  }), []);
  return null;
}

interface ItemListStructuredDataProps {
  items: any[];
}

export function ItemListStructuredData({ items }: ItemListStructuredDataProps) {
  useEffect(() => {
    if (!items?.length) return;
    return inject({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: items.filter(item => item.id || item._id).slice(0, 20).map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${BASE}/cars/${encodeURIComponent(item.id || item._id)}`,
        name: item.title || `${item.brand} ${item.model}`,
      })),
    });
  }, [items]);
  return null;
}

interface BreadcrumbStructuredDataProps {
  items: Array<{ name: string; url: string }>;
}

export function BreadcrumbStructuredData({ items }: BreadcrumbStructuredDataProps) {
  useEffect(() => {
    if (!items?.length) return;
    return inject({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: item.name,
        item: item.url.startsWith('http') ? item.url : `${BASE}${item.url}`,
      })),
    });
  }, [items]);
  return null;
}
