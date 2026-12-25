import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderVehicleHtml} from '../server/publicVehicleHtml.mjs';
const shell='<html><head><title>Home</title><link rel="canonical" href="/"></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';
const id='1456f8dc-7b89-4193-bc6b-87c13e048d4f';
test('public vehicle preserves application shell and escapes untrusted fields',()=>{
 const html=renderVehicleHtml(shell,id,{brand:'Toyota',model:'</script><script>alert(1)</script>',status:'available',price:1000000});
 assert.ok(html.includes('/assets/app.js'));
 assert.ok(html.includes('https://www.kayard.co.ke/cars/'+id));
 assert.ok(!html.includes('<script>alert(1)</script>'));
 assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
});
test('sold vehicle omits active offer',()=>{
 const html=renderVehicleHtml(shell,id,{brand:'Toyota',status:'sold',price:100});
 assert.ok(html.includes('Sold'));assert.ok(!html.includes('"offers"'));
});
test('dealer and auction retain their canonical paths',()=>{
 const dealer=renderVehicleHtml(shell,id,{businessName:'Dealer',bio:'About'},200,'dealer');
 assert.ok(dealer.includes('/showroom/'+id));assert.ok(dealer.includes('AutoDealer'));
 const auction=renderVehicleHtml(shell,id,{brand:'Toyota',publicAuctionStatus:'ended',status:'available',price:100},200,'auction');
 assert.ok(auction.includes('/auction/'+id));assert.ok(auction.includes('Auction ended'));assert.ok(!auction.includes('"offers"'));
});
test('missing page has noindex and no entity schema',()=>{
 const html=renderVehicleHtml(shell,id,null,404);assert.ok(html.includes('noindex,nofollow'));assert.ok(!html.includes('public-vehicle-schema'));
});

test('temporary outage does not permanently exclude a public URL',()=>{ const html=renderVehicleHtml(shell,id,null,503); assert.ok(!html.includes('noindex')); assert.ok(!html.includes('public-vehicle-schema')); });

import {resolvePublicResource} from '../server/publicApiContract.mjs';
test('anonymous vehicle response must match requested identity and visibility',()=>{
 const row={id,status:'available'};
 assert.equal(resolvePublicResource('vehicle',id,{success:true,data:row}),row);
 assert.equal(resolvePublicResource('vehicle',id,{success:true,data:{...row,id:'other'}}),null);
 assert.equal(resolvePublicResource('vehicle',id,{success:true,data:{...row,status:'draft'}}),null);
 assert.equal(resolvePublicResource('vehicle',id,{success:false,data:row}),null);
});
test('dealer and auction use actual controller envelopes',()=>{
 const dealer={id,publiclyVisible:true,verified:true};
 assert.equal(resolvePublicResource('dealer',id,{success:true,data:dealer}),dealer);
 assert.equal(resolvePublicResource('dealer',id,{success:true,data:{...dealer,verified:false}}),null);
 const auction={carId:id,status:'ended',car:{_id:id,brand:'Toyota'}};
 assert.equal(resolvePublicResource('auction',id,{success:true,auction}).publicAuctionStatus,'ended');
 assert.equal(resolvePublicResource('auction',id,{success:true,auction:{...auction,carId:'other'}}),null);
 assert.equal(resolvePublicResource('auction',id,{success:true,auction:{...auction,car:null}}),null);
});
