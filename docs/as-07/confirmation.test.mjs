import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingStatus,paymentStatus,validReference,matchesBooking,displayPrice} from '../../src/features/InspectionMarketplace/utils/confirmation.js';
test('payment does not imply acceptance',()=>{assert.match(bookingStatus('booked'),/awaiting/);assert.equal(paymentStatus('fully_paid'),'Fully paid');});
test('confirmed and cancelled remain distinct',()=>{assert.equal(bookingStatus('confirmed'),'Booking confirmed');assert.equal(bookingStatus('cancelled'),'Booking cancelled');});
test('unknown status never implies success',()=>assert.equal(bookingStatus('toString'),'Booking status unavailable'));
test('reference validation rejects path injection',()=>{assert.equal(validReference('KAYARD-ABC-123'),true);assert.equal(validReference('../other'),false);assert.equal(validReference(''),false);});
test('retrieval must match requested reference and recognized status',()=>{const b={id:'id',reference:'KAYARD-ABC',status:'booked'};assert.equal(matchesBooking(b,b.reference),true);assert.equal(matchesBooking(b,'other'),false);assert.equal(matchesBooking({...b,status:'fake'},b.reference),false);assert.equal(matchesBooking(null,b.reference),false);});
test('missing price is not zero',()=>{assert.equal(displayPrice(null,'KES'),'Price unavailable');assert.equal(displayPrice(0,'KES'),'KES 0.00');assert.equal(displayPrice(NaN,'KES'),'Price unavailable');});
