import { describe, it, expect } from '@jest/globals';
import { inspectionBookingSchema } from '../../validation/providerMarketplace.schema.js';
const input = { packageId:'123e4567-e89b-42d3-a456-426614174000', customerName:'Test customer',customerEmail:'test@example.com',customerPhone:'0700000000',vehicleMake:'Toyota',vehicleModel:'Prado',vehicleYear:2018,vehicleRegistration:' kdc 123z ',scheduledDate:'2027-01-01',scheduledTime:'10:00' };
describe('AS-02 booking vehicle boundary',()=>{
  it('normalizes registration and strips untrusted ownership and vehicle identifiers',()=>{const result=inspectionBookingSchema.parse({...input,customerId:'other',vehicleId:'other'});expect(result.vehicleRegistration).toBe('KDC 123Z');expect(result).not.toHaveProperty('customerId');expect(result).not.toHaveProperty('vehicleId');});
  it.each(['vehicleMake','vehicleModel','vehicleYear','vehicleRegistration'])('rejects missing %s',field=>{expect(inspectionBookingSchema.safeParse({...input,[field]:undefined}).success).toBe(false);});
  it.each([{vehicleYear:true},{vehicleYear:'2018'},{vehicleYear:1800},{vehicleRegistration:'<script>'},{vehicleMake:'\u0000Toyota'}])('rejects malformed vehicle input %j',patch=>{expect(inspectionBookingSchema.safeParse({...input,...patch}).success).toBe(false);});
});
