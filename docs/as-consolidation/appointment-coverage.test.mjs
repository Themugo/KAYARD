import test from 'node:test';
import assert from 'node:assert/strict';
import { minuteOfDay, packageDuration, appointmentInterval, bookingInterval, overlaps, slotConflicts, formatMinute } from '../../backend/inspection/services/appointmentIntegrity.js';
import { validateServiceCoverage, distanceKm } from '../../backend/inspection/services/serviceCoverage.js';

const existing = { scheduled_time: '10:00', estimated_end_time: '11:00', status: 'confirmed' };
const candidate = (time, duration = 60, close = '17:00') => appointmentInterval(time, duration, close);
test('strict minute parsing, including Postgres HH:MM:00', () => {
  assert.equal(minuteOfDay('09:30:00'), 570);
  for (const val of [null, '', '24:00', '09:60', '09:30:12', '9:30', '09:30junk']) assert.equal(minuteOfDay(val), null);
});
test('package duration is required, integral and within configured limits', () => {
  for (const v of [null, '', false, 0, 14, 601, 60.5, 'bad']) assert.equal(packageDuration(v), null);
  assert.equal(packageDuration(15), 15);
  assert.equal(packageDuration('600'), 600);
});
test('full service duration fits closing time, not just start', () => {
  assert.deepEqual(candidate('16:00'), { start:960,end:1020 });
  assert.equal(candidate('16:30'), null);
  assert.equal(candidate('23:30',60,'23:59'), null);
});
test('overlapping appointments fail in both directions', () => {
  assert.equal(slotConflicts(candidate('09:30'), [existing]), true);
  assert.equal(slotConflicts(candidate('10:30'), [existing]), true);
  assert.equal(slotConflicts(candidate('10:00'), [existing]), true);
});
test('half-open adjacent appointments are allowed', () => {
  assert.equal(slotConflicts(candidate('09:00'), [existing]), false);
  assert.equal(slotConflicts(candidate('11:00'), [existing]), false);
  assert.equal(overlaps({start:1,end:2},{start:2,end:3}),false);
  assert.equal(formatMinute(660),'11:00');
});
test('unknown historical end time conservatively blocks provider day', () => {
  const old = {...existing,estimated_end_time:null};
  assert.deepEqual(bookingInterval(old),{start:0,end:1440});
  assert.equal(slotConflicts(candidate('16:00'),[old]),true);
  assert.equal(slotConflicts(candidate('10:00'),[{...old,status:'cancelled'}]),false);
  assert.equal(slotConflicts(candidate('10:00'),[{...old,status:'no_show'}]),false);
});
const provider = {country:'KE',county:'Nairobi',town:'Nairobi',address:'Workshop A',latitude:-1.28,longitude:36.82,service_radius_km:20,offers_mobile:true,has_workshop:true};
const location = {country:'KE',county:'Nairobi',town:'Nairobi',inspectionAddress:'Vehicle location',latitude:-1.29,longitude:36.83,isMobile:true};
test('configured mobile point within radius passes',()=> assert.equal(validateServiceCoverage(provider,location),null));
test('same-county point outside radius is refused',()=> assert.equal(validateServiceCoverage(provider,{...location,latitude:0,longitude:38}),'OUTSIDE_SERVICE_RADIUS'));
test('missing, blank and malformed coordinate pairs fail closed',()=>{
  for (const v of [undefined,null,'',true,91,NaN]) assert.equal(validateServiceCoverage(provider,{...location,latitude:v}),'COVERAGE_UNVERIFIED');
  assert.equal(validateServiceCoverage({...provider,service_radius_km:null},location),'COVERAGE_UNVERIFIED');
});
test('no mobile offer and foreign country rejected',()=>{
  assert.equal(validateServiceCoverage({...provider,offers_mobile:false},location),'MOBILE_UNAVAILABLE');
  assert.equal(validateServiceCoverage(provider,{...location,country:'UG'}),'OUTSIDE_SERVICE_COUNTRY');
});
test('workshop address must match configured location, not just county',()=>{
  assert.equal(validateServiceCoverage(provider,{...location,isMobile:false}),'WORKSHOP_LOCATION_MISMATCH');
  assert.equal(validateServiceCoverage(provider,{...location,isMobile:false,inspectionAddress:' Workshop A '}),null);
});
test('branch location and provider location are not interchangeable',()=>{
  const branch={county:'Kiambu',town:'Ruiru',address:'Branch B'};
  assert.equal(validateServiceCoverage(provider,{...location,isMobile:false,inspectionAddress:'Workshop A'},branch),'WORKSHOP_LOCATION_MISMATCH');
  assert.equal(validateServiceCoverage(provider,{...location,isMobile:false,county:'Kiambu',town:'Ruiru',inspectionAddress:'Branch B'},branch),null);
});
test('distance calculation rejects invalid coordinates, including (missing,0)',()=>{
  assert.equal(distanceKm([null,0],[0,0]),null);
  assert.equal(distanceKm([0,0],[0,0]),0);
  assert.ok(distanceKm([0,0],[0,1])>110);
});
import { bookingReplayIdentity, bookingReplayMatches, bookingCreationResponse } from '../../backend/inspection/services/bookingReplay.js';
test('legacy identical requests produce stable retry fingerprints independent of key order',()=>{
  assert.deepEqual(bookingReplayIdentity({packageId:'one',vehicleMake:'Toyota'}), bookingReplayIdentity({vehicleMake:'Toyota',packageId:'one'}));
});
test('a given explicit request key is stable but changed details mismatch',()=>{
  const a=bookingReplayIdentity({requestId:'r1',packageId:'one'});
  const b=bookingReplayIdentity({requestId:'r1',packageId:'two'});
  assert.equal(a.key,b.key);
  assert.equal(bookingReplayMatches({booking_request_hash:a.fingerprint},b),false);
  assert.equal(bookingReplayMatches({booking_request_hash:a.fingerprint},a),true);
});
test('fresh explicit request key allows another intentional attempt',()=>{
  assert.notEqual(bookingReplayIdentity({requestId:'r1'}).key,bookingReplayIdentity({requestId:'r2'}).key);
});
test('client pricing and ownership keys are excluded from the retry fingerprint',()=>{
  assert.deepEqual(bookingReplayIdentity({packageId:'one',customerId:'not-owner',price:1}),bookingReplayIdentity({packageId:'one'}));
});
test('booking creation response does not expose replay identity or range internals',()=>{
  assert.deepEqual(bookingCreationResponse({id:'booking',booking_request_key:'x',booking_request_hash:'y',appointment_window:'[0,30)'}),{id:'booking'});
});
