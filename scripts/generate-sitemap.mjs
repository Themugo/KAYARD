/** KAYARD static sitemap index and public navigation; dynamic inventory is served by the API. */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const origin = 'https://www.kayard.co.ke';
const output = (name, content) => writeFileSync(fileURLToPath(new URL(`../public/${name}`, import.meta.url)), content);
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
const pages = ['/', '/?nav=discovery', '/?nav=dealers', '/?nav=inspections', '/?nav=inspection-marketplace', '/?nav=support', '/terms', '/privacy'];
const escapeXml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
output('sitemap-pages.xml', xml + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  pages.map(p => `  <url><loc>${escapeXml(origin + p)}</loc></url>`).join('\n') + '\n</urlset>\n');
output('sitemap.xml', xml + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  ['pages', 'cars', 'dealers', 'auctions'].map(name => `  <sitemap>\n    <loc>${origin}/sitemap-${name}.xml</loc>\n  </sitemap>`).join('\n') + '\n</sitemapindex>\n');
