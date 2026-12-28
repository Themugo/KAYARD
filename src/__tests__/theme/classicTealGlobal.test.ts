import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { applyTheme } from '../../theme/themePreference';

const root=path.resolve(__dirname,'../../..');
const read=(p:string)=>fs.readFileSync(path.join(root,p),'utf8');
function luminance(hex:string) {
 const rgb=hex.replace('#','').match(/.{2}/g)!.map(h=>parseInt(h,16)/255);
 const linear=rgb.map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
 return linear[0]*0.2126+linear[1]*0.7152+linear[2]*0.0722;
}
const contrast=(a:string,b:string)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
describe('Classic Teal global appearance',()=>{
 const source=read('src/styles/classic-teal.css');
 const light=source.split(':root[data-theme="dark"]')[0];
 const dark=source.split(':root[data-theme="dark"]')[1].split('}')[0];
 const token=(name:string,isDark=false)=>{
  const expr=new RegExp('--kt-'+name+':\\s*(#[0-9A-Fa-f]{6})');
  return ((isDark?dark:light).match(expr)||light.match(expr)||[])[1];
 };
 it('uses the approved reference palette',()=>{
  expect(token('ocean')).toBe('#073B46'); expect(token('accent')).toBe('#17BEB8');
  expect(token('soft')).toBe('#CFF5F4'); expect(token('surface')).toBe('#FFFFFF'); expect(token('ink')).toBe('#102D3A');
 });
 it.each([false,true])('maintains AA contrast for core semantic pairs (dark=%s)',isDark=>{
  for(const [a,b] of [['ink','surface'],['muted','page'],['on-brand','primary'],['on-accent','accent'],['highlight','ocean'],['action','field']])
   expect(contrast(token(a,isDark),token(b,isDark)),a+' on '+b).toBeGreaterThanOrEqual(4.5);
 });
 it('applies both appearances at document scope independently of route',()=>{
  try{applyTheme('dark');expect(document.documentElement.dataset.darkReady).toBe('true');expect(document.documentElement.dataset.theme).toBe('dark');
   applyTheme('light');expect(document.documentElement.dataset.theme).toBe('light');expect(document.documentElement.dataset.darkReady).toBe('true');
  }finally{applyTheme('light');}
 });
 it('does not feather the catalogue photo; separate diagonal is noninteractive',()=>{
  const hero=read('src/features/VehicleMarketplace/components/homepage-classic-teal.css');
  expect(hero).toContain('filter:none;mask-image:none');
  expect(hero).toContain('linear-gradient(106deg');
  expect(hero).not.toMatch(/mask-image\s*:\s*(?!none)[\w-]+-gradient/);
  expect(read('src/components/home/premium-hero-showcase.css')).toMatch(/\.kk-hero__frame::after\s*\{[^}]*pointer-events:\s*none/);
 });
});
