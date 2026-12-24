import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { MAX_LISTING_IMAGE_BYTES, MAX_LISTING_IMAGES_PER_REQUEST } from '../../config/listingLimits.js';
import { uploadTimeout } from '../../middleware/timeout.js';
const pngMagic = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const photo = n => { const b=Buffer.alloc(n); pngMagic.copy(b); return b; };
test('real listing multipart size, cleanup, type and general upload limit contracts', async () => {
  const cwd=process.cwd();
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kayard-listing-upload-'));
  process.chdir(tmp);
  const {default:upload, cleanupFiles, cleanupUploadsOnError, handleUploadError, listingUpload, handleListingUploadError} = await import('../../middleware/upload.js');
  const app=express();
  const done=(req,res)=>{const sizes=req.files.map(f=>f.size);cleanupFiles(req.files);res.json({sizes});};
  app.post('/listing', uploadTimeout, cleanupUploadsOnError, listingUpload.array('images',MAX_LISTING_IMAGES_PER_REQUEST),handleListingUploadError,done);
  app.post('/generic',cleanupUploadsOnError,upload.array('images',10),handleUploadError,done);
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const before=new Set(fs.readdirSync('uploads'));
  const req=async (route,files)=>{const fd=new FormData(); for(const [bytes,name='image.png',type='image/png'] of files) fd.append('images',new Blob([bytes],{type}),name);const r=await fetch('http://127.0.0.1:'+server.address().port+route,{method:'POST',body:fd});return {status:r.status,body:await r.json()};};
  try {
    const six=photo(6*1024*1024), exact=photo(MAX_LISTING_IMAGE_BYTES), over=photo(MAX_LISTING_IMAGE_BYTES+1);
    assert.deepEqual(await req('/listing',[[six],[exact]]),{status:200,body:{sizes:[six.length,exact.length]}});
    const denied=await req('/listing',[[six],[over]]);
    assert.equal(denied.status,413); assert.equal(denied.body.code,'LISTING_IMAGE_TOO_LARGE'); assert.match(denied.body.message,/10 MB/);
    assert.equal((await req('/generic',[[six]])).status,400);
    assert.equal((await req('/listing',[[Buffer.alloc(100)]] )).status,400);
    assert.equal((await req('/listing',[[photo(120),'bad.exe']])).status,400);
    assert.equal((await req('/listing',Array.from({length:11},()=>[photo(120)]))).status,400);
    await new Promise(resolve=>setTimeout(resolve,100));
    assert.deepEqual(fs.readdirSync('uploads').filter(f=>!before.has(f)),[]);
  } finally {server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); process.chdir(cwd); fs.rmSync(tmp,{recursive:true,force:true});}
});
