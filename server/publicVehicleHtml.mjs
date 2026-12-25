// Render into the same Vite build used by the marketplace; no user-agent branching.
const ORIGIN = 'https://www.kayard.co.ke';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderVehicleHtml(template, id, car, status = 200, kind = 'vehicle') {
  const url = ORIGIN + ({vehicle:'/cars/',dealer:'/showroom/',auction:'/auction/'}[kind]) + encodeURIComponent(id);
  const name = car && kind === 'dealer' ? car.businessName || 'Dealership' : car ? [car.year, car.brand || car.make, car.model].filter(Boolean).join(' ') || car.title || 'Vehicle' : status === 404 ? 'Vehicle not found' : 'Vehicle temporarily unavailable';
  const title = name + ' | KAYARD.KE';
  const price = Number(car?.price);
  const priceText = kind === 'auction' ? (car?.publicAuctionStatus === 'ended' ? 'Auction ended' : 'Auction — view current status') : kind === 'dealer' ? '' : car?.status === 'sold' ? 'Sold' : Number.isFinite(price) && price > 0 ? 'KES ' + price.toLocaleString('en-KE') : '';
  const description = [name, priceText, car?.city || car?.location, car?.transmission].filter(Boolean).join(' · ');
  const photos = (Array.isArray(car?.images) ? car.images : []).map(i => typeof i === 'string' ? i : i?.url).filter(u => typeof u === 'string' && /^https:\/\//i.test(u)).slice(0, 20);
  const image = photos[0] || ORIGIN + '/opengraph.jpg';
  const schema = car && status === 200 ? {
    '@context':'https://schema.org', '@type':kind === 'dealer' ? 'AutoDealer' : 'Car', '@id':url+'#entity', url, name,
    ...(photos.length ? {image:photos} : {}),
    ...(car.brand || car.make ? {brand:{'@type':'Brand',name:car.brand || car.make}} : {}),
    ...(car.model ? {model:car.model} : {}),
    ...(car.year ? {vehicleModelDate:String(car.year)} : {}),
    ...(kind === 'vehicle' && car.status === 'available' && Number.isFinite(price) && price > 0 && !['live','draft','ended'].includes(car.auctionStatus) && !car.isAuction && !car.hasAuction && !car.reservation && !car.isReserved ? {offers:{'@type':'Offer',url,price,priceCurrency:'KES'}} : {})
  } : null;
  const jsonLd = schema ? '<script type="application/ld+json" id="public-vehicle-schema">'+JSON.stringify(schema).replace(/</g, '\\u003c')+'</script>' : '';
  const tags = '<title>'+esc(title)+'</title><link rel="canonical" href="'+esc(url)+'"><meta name="description" content="'+esc(description)+'"><meta name="robots" content="'+(status===200?'index,follow':'noindex,nofollow')+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(url)+'"><meta property="og:image" content="'+esc(image)+'"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(description)+'"><meta name="twitter:image" content="'+esc(image)+'">';
  const content = '<main style="max-width:960px;margin:2rem auto;padding:1rem;font-family:system-ui"><a href="/">KAYARD.KE marketplace</a><h1>'+esc(name)+'</h1><p>'+esc(description)+'</p>'+photos.map(u=>'<img src="'+esc(u)+'" alt="'+esc(name)+'" style="max-width:100%;height:auto" loading="lazy">').join('')+'<p>'+esc(car?.description || car?.bio || '')+'</p><p><a href="/?nav=dealers">Browse dealers</a></p></main>';
  return template.replace(/<title>[\s\S]*?<\/title>/i,'').replace(/<link\b[^>]*rel="canonical"[^>]*>/gi,'').replace(/<meta\b[^>]*(?:name="(?:description|robots|twitter:(?:title|description|image))"|property="og:(?:title|description|url|image|image:width|image:height|image:alt)")[^>]*>/gi,'').replace('</head>',()=>tags+jsonLd+'</head>').replace(/<noscript>\s*<main[\s\S]*?<\/main>\s*<\/noscript>/i,'').replace('<div id="root"></div>',()=>'<div id="root">'+content+'</div>');
}
