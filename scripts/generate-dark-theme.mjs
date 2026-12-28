#!/usr/bin/env node
// Generates src/styles/dark-theme.generated.css: a semantic dark-theme layer for the existing Tailwind arbitrary-value colour classes
// (e.g. bg-[#F6FAF9], text-[#0A3340], border-[#D7E7E4], hover:bg-[#EEF7F5]) without editing 364 component files.
// Rules (deterministic, by property role, in HSL so hue/brand identity is preserved):
//   surfaces  bg/from/via/to  light fills (L >= .55) -> deep navy-teal surfaces (L .08-.20); saturated mid/dark brand fills are KEPT (white text stays valid)
//   text      dark text (L <= .55) -> light text (L .72-.90); light text kept
//   border    light borders -> L .22-.28 low-chroma;  dark borders -> L .55 (visible)
// The first-paint token is shared on all routes. Authored component CSS and explicit dark variants retain their own semantics.
// Usage: node scripts/generate-dark-theme.mjs  (re-run after adding new colours; the guard test fails if the output is stale)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');
const OUT = path.join(SRC, 'styles', 'dark-theme.generated.css');

const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === '__tests__' || e.name === 'node_modules') continue; const p = path.join(d, e.name); e.isDirectory() ? walk(p, out) : /\.(tsx|jsx)$/.test(e.name) && out.push(p); } return out; };
const RE = /((?:[a-z0-9-]+:)*)(bg|text|border|ring|fill|stroke|divide|from|via|to|placeholder|outline|accent|decoration)-\[(#[0-9a-fA-F]{3,8})\](?:\/(\d{1,3}))?/g;
const found = new Map();
for (const f of walk(SRC)) { const s = fs.readFileSync(f, 'utf8'); for (const m of s.matchAll(RE)) { const cls = m[0]; if (!found.has(cls)) found.set(cls, { variants: m[1], prop: m[2], hex: m[3], alpha: m[4] }); } }

const hexToRgb = (h) => { h = h.slice(1); if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const rgbToHsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; };
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
const TEAL = 190; // KAYARD.KE teal/navy hue family
const BRAND_ROLES = {
  '#0A3340':'deep','#073F46':'deep','#073B46':'deep','#12576D':'rich','#096B67':'rich','#08636F':'rich',
  '#176B87':'primary','#087F78':'primary','#087780':'primary','#0E4655':'deep',
  '#13B8A6':'accent','#16B8AA':'accent','#17BEB8':'accent','#5AAFA4':'accent',
  '#DDF4F0':'soft','#DDF4EF':'soft','#CFF5F4':'soft','#BDE5DE':'soft',
  '#F6FAF9':'page','#F0F8F6':'page','#EFF9F9':'page','#F3FAF9':'page',
  '#EEF7F5':'field','#E2F5F5':'field','#D7E7E4':'line','#CEE5DF':'line','#CAE5E6':'line',
  '#12343B':'ink','#102D3A':'ink','#1E293B':'ink','#64748B':'muted','#536F72':'muted',
};
function brandRole(prop,hex){
 const role=BRAND_ROLES[hex.toUpperCase()];
 if(!role)return null;
 if(['bg','from','via','to'].includes(prop)){
  if(role==='deep'||role==='ink')return 'var(--kt-ocean)';
  if(role==='rich')return 'var(--kt-rich)';
  if(role==='primary'||role==='accent')return 'var(--kt-primary)';
  return 'var(--kt-'+(role==='line'?'soft':role==='muted'?'field':role)+')';
 }
 if(['border','divide'].includes(prop))return 'var(--kt-'+(['deep','rich','primary','accent'].includes(role)?'focus':'line')+')';
 if(['soft','page','field','line'].includes(role))return null;
 if(role==='deep'||role==='ink')return 'var(--kt-ink)';
 if(role==='muted')return 'var(--kt-muted)';
 return 'var(--kt-action)';
}
function map(prop, hex) {
  const branded=brandRole(prop,hex); if(branded)return branded;
  const rgb = hexToRgb(hex); const [h, s, l] = rgbToHsl(rgb); const hue = s < .12 ? TEAL : h; // neutrals take the brand hue
  if (['bg', 'from', 'via', 'to'].includes(prop)) {
    if (l >= .55) return hsl(hue, clamp(s * .55, .18, .45), clamp(.07 + (1 - l) * .9, .08, .2));
    if (l < .2) return hsl(hue, clamp(s * .8, .3, .6), .27); // deep navy fill would vanish on a dark surface: lift to the brand teal (white text stays >= 4.5:1)
    return null; // saturated/dark brand fill: keep (text on it is unchanged)
  }
  if (['text', 'placeholder', 'decoration', 'fill', 'stroke', 'accent', 'outline', 'ring'].includes(prop)) {
    if (l <= .62) return hsl(hue, clamp(s, .25, .75), clamp(.97 - l * .62, .72, .9));
    return null;
  }
  if (['border', 'divide'].includes(prop)) {
    if (l >= .55) return hsl(hue, clamp(s * .5, .15, .35), clamp(.34 - (l - .55) * .25, .22, .3));
    return hsl(hue, clamp(s, .3, .7), .55);
  }
  return null;
}
const esc = (c) => c.replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
const VAR = { hover: ':hover', focus: ':focus', 'focus-visible': ':focus-visible', active: ':active', disabled: ':disabled', 'focus-within': ':focus-within', 'placeholder': '::placeholder', 'group-hover': null, 'dark': '' };
const decl = (prop, val) => ({ bg: `background-color:${val}`, text: `color:${val}`, border: `border-color:${val}`, ring: `--tw-ring-color:${val}`, fill: `fill:${val}`, stroke: `stroke:${val}`, divide: `border-color:${val}`, placeholder: `color:${val}`, outline: `outline-color:${val}`, accent: `accent-color:${val}`, decoration: `text-decoration-color:${val}`, from: `--tw-gradient-from:${val} var(--tw-gradient-from-position);--tw-gradient-to:transparent var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)`, via: `--tw-gradient-to:transparent var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),${val} var(--tw-gradient-via-position),var(--tw-gradient-to)`, to: `--tw-gradient-to:${val} var(--tw-gradient-to-position)` })[prop];
const lines = []; const lightLines = []; let n = 0, skipped = 0;
for (const [cls, { variants, prop, hex, alpha }] of [...found].sort((a, b) => a[0].localeCompare(b[0]))) {
  const vs = variants.split(':').filter(Boolean);
  if (vs.some((v) => v === 'dark' || !(v in VAR || /^(max-|min-)?(sm|md|lg|xl|2xl)$/.test(v) || v === 'file' || v === 'placeholder'))) { skipped++; continue; } // explicit dark: variants win; unknown variants skipped
  if (vs.some((v) => /^(max-|min-)?(sm|md|lg|xl|2xl)$/.test(v) || v === 'file' || v === 'group-hover')) { skipped++; continue; }
  const pseudo = vs.map((v) => VAR[v]).join('');
  const alphaVal = val => alpha ? 'color-mix(in srgb, '+val+' '+Number(alpha)+'%, transparent)' : val;
  const selector = (mode) => ":root[data-theme='"+mode+"']"+(mode==='dark'?"[data-dark-ready='true']":"")+" ."+esc(cls)+pseudo;
  const rule=(mode,v)=>prop==='divide'?selector(mode)+' > :not([hidden]) ~ :not([hidden]){'+decl(prop,alphaVal(v))+'}':selector(mode)+'{'+decl(prop,alphaVal(v))+'}';
  const light=brandRole(prop,hex);if(light)lightLines.push(rule('light',light));
  let val = map(prop, hex); if (!val) continue;
  lines.push(rule('dark',val)); n++;
}
// Tailwind palette classes used alongside the arbitrary colours
const prefix=":root[data-theme='dark'][data-dark-ready='true']";
const group=(names,body)=>names.map(n=>prefix+' .'+n).join(',')+'{'+body+'}';
const namedLines=[
 group(['bg-white','bg-surface-lowest'],'background-color:var(--kt-surface)'),
 group(['bg-slate-50','bg-gray-50','bg-surface','bg-surface-base','bg-cream-50'],'background-color:var(--kt-page)'),
 group(['bg-slate-100','bg-gray-100','bg-surface-low','bg-surface-high','bg-cream-100'],'background-color:var(--kt-field)'),
 group(['border-slate-200','border-slate-300','border-gray-200','border-navy-100','border-brand-100'],'border-color:var(--kt-line)'),
 group(['text-slate-500','text-slate-600','text-slate-700','text-gray-500','text-gray-600','text-gray-700','text-navy-400'],'color:var(--kt-muted)'),
 group(['text-black','text-slate-800','text-slate-900','text-gray-800','text-gray-900','text-navy-800','text-navy-900'],'color:var(--kt-ink)'),
 group(['text-navy-500','text-navy-600','text-navy-700','text-brand-600','text-brand-700'],'color:var(--kt-action)'),
 group(['bg-navy-50','bg-navy-100','bg-brand-50','bg-brand-100'],'background-color:var(--kt-soft)'),
];
for(const [families,bg,ink,border] of [
 [['red','rose'],'#48262A','#FFB2B2','#875057'],
 [['amber','yellow','orange'],'#483619','#F9D58C','#8B6B31'],
 [['emerald','green'],'#163E2A','#91E5AF','#467454'],
 [['blue','sky','indigo'],'#193E50','#A3DFF7','#436D80'],
 [['purple','violet'],'#382F52','#D9CAFF','#6B5C91'],
]){
 namedLines.push(group(families.flatMap(f=>[50,100,200].map(n=>'bg-'+f+'-'+n)),'background-color:'+bg));
 namedLines.push(group(families.flatMap(f=>[600,700,800,900].map(n=>'text-'+f+'-'+n)),'color:'+ink));
 namedLines.push(group(families.flatMap(f=>[100,200,300].map(n=>'border-'+f+'-'+n)),'border-color:'+border));
}
const named=namedLines.join('\n')+'\n'+prefix+' body{background-color:var(--kt-page);color:var(--kt-ink)}';
const css = `/* GENERATED by scripts/generate-dark-theme.mjs - do not edit by hand. ${n} rules from ${found.size} colour classes (${skipped} skipped: responsive/group/explicit dark: variants). */\n:root[data-theme='dark'][data-dark-ready='true']{color-scheme:dark}\n${named.trim()}\n${lines.join('\n')}\n`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, css);
fs.writeFileSync(path.join(SRC,'styles','classic-teal.utilities.generated.css'), '/* Generated light-mode legacy palette aliases; do not edit. */\n'+lightLines.join('\n')+'\n');
console.log(`dark-theme: ${n} rules, ${found.size} classes scanned, ${skipped} skipped, ${(css.length / 1024).toFixed(0)} KiB -> ${path.relative(root, OUT)}`);
