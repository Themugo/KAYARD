import {describe,it,expect} from 'vitest';
import {parseServiceIntent,serviceFinderHref,serviceFinderFilters} from '../../../features/InspectionsView/serviceFinderIntent';
import {navLocationFor} from '../../../utils/navLocation';
describe('Auto Services durable service destinations',()=>{
  it.each([
    ['match', {category:'pre_purchase_inspection',verifiedOnly:true}],
    ['inspection',{category:'pre_purchase_inspection'}],
    ['garage',{workshopOnly:true}],
    ['roadside',{category:'roadside_recovery',atVehicleLocation:true}],
    ['all',{}],
  ] as const)('constrains %s to the existing canonical search parameters', (intent,filters)=>{
    const url=new URL(serviceFinderHref(intent),'https://kayard.co.ke');
    expect(url.searchParams.get('nav')).toBe('inspection-marketplace');
    expect(parseServiceIntent(url.searchParams.get('service'))).toBe(intent);
    expect(serviceFinderFilters(intent)).toEqual(filters);
  });
  it('strips invalid or irrelevant service state',()=>{
    expect(parseServiceIntent('untrusted')).toBe('all');
    expect(navLocationFor('inspection-marketplace','https://kayard.co.ke/?service=untrusted').href).toBe('/?nav=inspection-marketplace');
    expect(navLocationFor('marketplace','https://kayard.co.ke/?nav=inspection-marketplace&service=roadside&bookingRef=X').href).toBe('/');
  });
});
