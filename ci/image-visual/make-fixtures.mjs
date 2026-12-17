// Generates clearly labelled SYNTHETIC vehicle-photo fixtures (not real vehicles) for layout/visual tests only.
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const specs = [
  { name: 'hilux', w: 1400, h: 933, sky: '#8fa8c8', ground: '#8a7a5a', car: '#6b6a5e' },
  { name: 'cx5', w: 1280, h: 720, sky: '#3b8fd6', ground: '#4f8a3c', car: '#a0141e' },
  { name: 'lc', w: 1200, h: 900, sky: '#5d7a54', ground: '#3d4a36', car: '#101214' },
  { name: 'portrait', w: 900, h: 1200, sky: '#c9d3dc', ground: '#6e6e6e', car: '#c9ccd1' },
];
for (const s of specs) {
  const { w, h } = s; const horizon = Math.round(h * 0.62);
  const cw = Math.round(w * 0.62), ch = Math.round(h * 0.34), cx = Math.round((w - cw) / 2), cy = horizon - Math.round(ch * 0.62);
  let lines = ''; for (let x = 0; x < w; x += 6) lines += `<line x1="${x}" y1="${horizon + 12}" x2="${x + (x % 24)}" y2="${h}" stroke="#000" stroke-opacity=".10" stroke-width="1"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="${w}" height="${horizon}" fill="${s.sky}"/><rect y="${horizon}" width="${w}" height="${h - horizon}" fill="${s.ground}"/>${lines}
  <rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="${Math.round(ch * 0.18)}" fill="${s.car}"/>
  <rect x="${cx + cw * 0.18}" y="${cy - ch * 0.28}" width="${cw * 0.5}" height="${ch * 0.34}" rx="18" fill="${s.car}" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
  <circle cx="${cx + cw * 0.2}" cy="${cy + ch}" r="${ch * 0.22}" fill="#111"/><circle cx="${cx + cw * 0.8}" cy="${cy + ch}" r="${ch * 0.22}" fill="#111"/>
  <g stroke="#fff" stroke-width="2" stroke-opacity=".9">${Array.from({ length: 24 }, (_, i) => `<line x1="${cx + 20 + i * 12}" y1="${cy + 8}" x2="${cx + 20 + i * 12}" y2="${cy + 8 + ch * 0.25}"/>`).join('')}</g>
  <text x="24" y="44" font-family="Arial" font-size="${Math.round(w / 40)}" font-weight="700" fill="#fff" stroke="#000" stroke-width="1">SYNTHETIC FIXTURE - not a real vehicle</text>
  </svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toFile(`${out}/${s.name}.jpg`);
}
console.log('fixtures written to', out);
