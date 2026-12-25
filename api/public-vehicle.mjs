import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderVehicleHtml } from '../server/publicVehicleHtml.mjs';
export default async function handler(req,res) {
  const id = typeof req.query.id === 'string' ? req.query.id : '';
  let status = 404, car = null;
  if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    try {
      const response = await fetch('https://api.kayard.co.ke/api/v1/cars/'+encodeURIComponent(id), {signal:AbortSignal.timeout(8000), headers:{accept:'application/json'}, redirect:'error'});
      if (response.ok) {
        const body = await response.json();
        if (body.success && body.data && ['available','sold'].includes(body.data.status)) { car=body.data; status=200; }
        else status=503;
      } else status=response.status===404?404:503;
    } catch { status=503; }
  }
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  if(status!==200) res.setHeader('X-Robots-Tag','noindex');
  try {
    const template=await readFile(join(process.cwd(),'dist','index.html'),'utf8');
    if (!template.includes('<div id="root"></div>')) throw new Error('Missing application root');
    return res.status(status).send(renderVehicleHtml(template,id,car,status));
  } catch {
    return res.status(503).send('Marketplace temporarily unavailable');
  }
}
