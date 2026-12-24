// Real multipart HTTP, database and storage-client path; isolated DB and Cloudinary test double only.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { B, Client, makeUser, q, uid, PW, listingForm, check, finish } from './lib.mjs';
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const sharp = require('sharp');
const MAX = 10 * 1024 * 1024;
const OUT = process.env.KAYARD_CI_OUT;
if (!OUT) throw new Error('KAYARD_CI_OUT required');
const log = () => fs.existsSync(OUT + '/cloudinary-stub.log') ? fs.readFileSync(OUT + '/cloudinary-stub.log', 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [];
const uploads = () => log().filter(e => e.action === 'upload').length;
const hdr = () => ({ 'idempotency-key': crypto.randomUUID() });
const getImages = id => JSON.parse(q(`select images::text from cars where id='${id}'`));
const form = (files, title) => { const f = title ? listingForm(title) : new FormData(); f.delete('images'); files.forEach(([name, bytes, type = 'image/png']) => f.append('images', new Blob([bytes], {type}), name)); return f; };
// Generate valid, independently decodable PNGs with large original pixel data. Add a valid ancillary chunk before IEND for exact byte-boundary coverage.
const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0); } return (c ^ 0xffffffff) >>> 0; };
const toExactSize = (png, size) => {
  const data = Buffer.alloc(size - png.length - 12, 65);
  const type = Buffer.from('tEXt'); Buffer.from('Comment\0').copy(data);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([type,data])));
  return Buffer.concat([png.subarray(0,-12),len,type,data,crc,png.subarray(-12)]);
};
const image = (w,h) => sharp(crypto.randomBytes(w*h*3), { raw:{width:w,height:h,channels:3} }).png({compressionLevel:0}).toBuffer();
const six = await image(1600,1400), base = await image(1800,1800);
const exact = toExactSize(base,MAX), over = toExactSize(base,MAX+1);
check('fixtures are real decodable images above 5 MB and at exact boundaries', six.length > 5*1024*1024 && six.length < MAX && exact.length === MAX && over.length === MAX+1 && (await sharp(exact).metadata()).width===1800 && (await sharp(over).metadata()).width===1800);
const owner = await makeUser({tag:'photoadmin',dbRole:'superadmin'});
q(`update users set email='previous-'||id||'@example.test' where email='ci-owner@example.test' and id<>'${owner.id}'`);
q(`update users set email='ci-owner@example.test' where id='${owner.id}'`);
await owner.raw('/api/v1/auth/login',{method:'POST',body:{email:'ci-owner@example.test',password:PW}}); owner.csrf=null;
const dealer = await makeUser({tag:'largephoto',role:'dealer',extra:{businessName:`Large photo motors ${uid()}`,phone:'0712345678',location:'Nairobi',city:'Nairobi'}});
const app = await dealer.raw('/api/verification/submit',{method:'POST',headers:hdr(),body:{documents:{}}});
check('dealer application submitted',app.status>=200 && app.status<300,app.status);
const pendingWallet = await dealer.raw('/api/wallet/dealer-account');
check('pending dealer cannot access auction collection settings', pendingWallet.status===403,pendingWallet.status);
const approval = await owner.raw('/api/admin/users/'+dealer.id+'/approve-dealer',{method:'POST',body:{reason:'Disposable photo acceptance'}});
check('owner approval through real endpoint',approval.status>=200 && approval.status<300 && q(`select status from users where id='${dealer.id}'`)==='approved',approval.status);
await dealer.raw('/api/v1/auth/login',{method:'POST',body:{email:dealer.email,password:PW}}); dealer.csrf=null;
const policy = await owner.raw('/api/admin/settings/dealer-listing-policy');
check('canonical commercial policy remains FREE',policy.status===200 && policy.j?.subscriptionRequired===false);
const create = await dealer.raw('/api/cars',{method:'POST',headers:hdr(),form:form([['phone.png',six]],'Large dealer photo '+uid())});
const cid = create.j?.data?.id || create.j?.car?.id;
check('new listing publishes with a real 6+ MB original',create.status===201 && !!cid && q(`select status from cars where id='${cid}'`)==='available',create.status);
if (!cid) finish('dealer large photo uploads');
const initial = getImages(cid);
check('original cloud reference stored once, with public id',initial.length===1 && !!initial[0].public_id && !!initial[0].original_url,initial);
check('provider client sent a payload larger than 5 MB',log().some(e=>e.action==='upload' && e.bytes>six.length));
const before = uploads();
let r = await dealer.raw('/api/cars/'+cid+'/images',{method:'POST',form:form([['boundary.png',exact]])});
check('existing listing accepts exactly 10 MB',r.status===200 && getImages(cid).length===2 && uploads()===before+1,r.status);
const both = getImages(cid);
const rejectedBefore = uploads();
r = await dealer.raw('/api/cars/'+cid+'/images',{method:'POST',form:form([['too-large.png',over]])});
check('10 MB + 1 byte rejected at API with clear 413',r.status===413 && r.j?.code==='LISTING_IMAGE_TOO_LARGE',r.status);
check('oversize request does not reach cloud or change saved photos',uploads()===rejectedBefore && JSON.stringify(getImages(cid))===JSON.stringify(both));
r = await dealer.raw('/api/cars',{method:'POST',headers:hdr(),form:form([['too-large.png',over]],'Rejected oversized '+uid())});
check('oversize create rejected before cloud upload',r.status===413 && uploads()===rejectedBefore,r.status);
r = await dealer.raw('/api/cars/'+cid+'/images',{method:'POST',form:form([['forged.png',Buffer.alloc(6*1024*1024)]])});
check('large forged PNG still rejected by magic-byte guard',r.status===400 && uploads()===rejectedBefore,r.status);
r = await dealer.raw('/api/cars/'+cid+'/images/cover',{method:'PATCH',body:{index:1,publicId:both[1]?.public_id}});
check('make poster reorders exactly the selected image',r.status===200 && getImages(cid)[0]?.public_id===both[1]?.public_id,r.status);
r = await dealer.raw('/api/cars/'+cid+'/images/0?publicId='+encodeURIComponent(both[0]?.public_id||''),{method:'DELETE'});
check('stale delete index is refused without removing the wrong photo',r.status===409 && getImages(cid).length===2,r.status);
const snapshot = getImages(cid);
try {
 fs.writeFileSync(OUT+'/cloudinary-stub.fail','');
 r = await dealer.raw('/api/cars/'+cid+'/images',{method:'POST',form:form([['provider-fail.png',six]])});
 check('storage failure is reported and previously stored photos are preserved',r.status>=400 && JSON.stringify(getImages(cid))===JSON.stringify(snapshot),r.status);
} finally { fs.rmSync(OUT+'/cloudinary-stub.fail',{force:true}); }
r = await dealer.raw('/api/cars/'+cid+'/images/1?publicId='+encodeURIComponent(snapshot[1]?.public_id||''),{method:'DELETE'});
check('confirmed removal keeps exactly one photo',r.status===200 && getImages(cid).length===1,r.status);
const other = await makeUser({tag:'foreignphoto',role:'dealer',extra:{businessName:`Foreign photo ${uid()}`,phone:'0712345678',location:'Nairobi',city:'Nairobi'}});
const foreignApp = await other.raw('/api/verification/submit',{method:'POST',headers:hdr(),body:{documents:{}}});
const foreignApproval = await owner.raw('/api/admin/users/'+other.id+'/approve-dealer',{method:'POST',body:{reason:'Disposable tenant isolation'}});
await other.raw('/api/v1/auth/login',{method:'POST',body:{email:other.email,password:PW}}); other.csrf=null;
r = await other.raw('/api/cars/'+cid+'/images',{method:'POST',form:form([['foreign.png',six]])});
check('another approved dealership cannot add photos',foreignApp.status<300 && foreignApproval.status<300 && [403,404].includes(r.status) && getImages(cid).length===1,r.status);
r = await new Client().raw('/api/cars/'+cid+'/images',{method:'POST',form:form([['anonymous.png',six]])});
check('anonymous upload remains blocked',r.status===401,r.status);
const inv = await dealer.raw('/api/dealer-platform/inventory?limit=50');
check('approved free dealer inventory still works',inv.status===200 && q(`select count(*) from dealer_subscriptions where dealer='${dealer.id}'`)==='0',inv.status);
check('public listing remains available', (await fetch(B+'/api/cars/'+cid)).status===200);
// Empty/new-dealer data contracts: one actual authenticated read for each navigation section, plus the settings subpages.
// No payment or payout is initiated by these reads.
const dp='/api/dealer-platform/';
for (const [section,path] of Object.entries({
  Dashboard:dp+'command-centre', Inventory:dp+'inventory', Auctions:dp+'auctions',
  Marketing:dp+'marketing', Leads:dp+'leads', Customers:dp+'customers', Reputation:dp+'reputation',
  Escrow:'/api/escrow/my', Payouts:'/api/dealer/settlement', Finance:dp+'finance',
  Inspections:dp+'inspections', Team:dp+'team', Analytics:dp+'analytics', Settings:dp+'profile/'+dealer.id,
  'Notification settings':'/api/communications/preferences', 'Free plan':'/api/subscriptions/my-subscription',
  'Auction collection account':'/api/wallet/dealer-account'
})) {
  const read=await dealer.raw(path);
  check('approved dealer reads '+section,read.status===200 && !!read.j && read.j.success!==false,read.status);
}

finish('dealer large photo uploads');
