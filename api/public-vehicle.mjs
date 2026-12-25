import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderVehicleHtml } from '../server/publicVehicleHtml.mjs';
export default async function handler(req,res) {
  const id = typeof req.query.id === 'string' ? req.query.id : '';
  const kind = req.query.kind || 'vehicle';
  const paths = {vehicle:'/api/v1/cars/',dealer:'/api/v1/dealer-platform/profile/',auction:'/api/v1/auctions/'};
  let status = 404, car = null;
  if (Object.hasOwn(paths,kind) && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    try {
      const configured = process.env.KAYARD_PUBLIC_API_ORIGIN || (process.env.VERCEL_ENV === 'production' ? 'https://api.kayard.co.ke' : '');
      const origin = new URL(configured);
      if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Invalid public API origin');
      const response = await fetch(new URL(paths[kind]+encodeURIComponent(id),origin), {signal:AbortSignal.timeout(8000), headers:{accept:'application/json'}, redirect:'error'});
      if (response.ok) {
        const body = await response.json();
        if (body.success && kind === 'vehicle' && ['available','sold'].includes(body.data?.status)) car=body.data;
        if (body.success && kind === 'dealer' && body.data?.publiclyVisible === true && body.data?.verified === true) car=body.data;
        if (body.success && kind === 'auction' && body.auction?.car) car={...body.auction.car,publicAuctionStatus:body.auction.status};
        status=car?200:503;
      } else status=response.status===404?404:503;
    } catch { status=503; }
  }
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  if(status===404 || process.env.VERCEL_ENV !== 'production') res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(status===503) res.setHeader('Retry-After','60');
  try {
    const template=await readFile(join(process.cwd(),'dist','index.html'),'utf8');
    if (!template.includes('<div id="root"></div>')) throw new Error('Missing application root');
    return res.status(status).send(renderVehicleHtml(template,id,car,status,Object.hasOwn(paths,kind)?kind:'vehicle'));
  } catch {
    res.setHeader('Retry-After','60');
    if(process.env.VERCEL_ENV !== 'production') res.setHeader('X-Robots-Tag','noindex, nofollow');
    return res.status(503).send('Marketplace temporarily unavailable');
  }
}
