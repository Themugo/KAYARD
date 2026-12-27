import {describe, expect, it, vi} from 'vitest';
import {render,screen,within} from '@testing-library/react';
import {DEFAULT_PARTNERS,type PartnerEntry} from '../../content/publicContentDefaults';
import {PartnersStripView,safePartnerWebsite} from '../../components/home/PartnersStrip';
import {validatePublicContent} from '../../../backend/schemas/publicContent.schema.js';
vi.mock('../../api/api',()=>({api:{get:vi.fn()}}));
const now='2026-12-27T12:00:00.000Z';
const entry=(i:number,over:Partial<PartnerEntry>={}):PartnerEntry=>({id:`123e4567-e89b-42d3-a456-42661417400${i}`,name:`Fixture ${i}`,logoUrl:'/api/public-content/partners/logo/'+String(i).repeat(64)+'.png',websiteUrl:'https://example.com',order:i,published:true,createdAt:now,updatedAt:now,...over});
describe('homepage partners',()=>{
 it('defaults to a blank strip with no invented entries',()=>{
  render(<PartnersStripView content={DEFAULT_PARTNERS}/>);
  expect(screen.getByRole('region',{name:'Our partners'})).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
  expect(validatePublicContent('partners',DEFAULT_PARTNERS).ok).toBe(true);
 });
 it('only renders published entries, ordered, without unsafe links',()=>{
  render(<PartnersStripView content={{...DEFAULT_PARTNERS,partners:[entry(3),entry(1),entry(2,{published:false}),entry(4,{websiteUrl:'javascript:alert(1)'})]}}/>);
  const strip=screen.getByRole('region',{name:'Our partners'});
  expect(within(strip).getAllByRole('img').map(i=>i.getAttribute('alt'))).toEqual(['Fixture 1','Fixture 3','Fixture 4']);
  expect(within(strip).queryByRole('link',{name:'Fixture 4 website'})).toBeNull();
  expect(within(strip).queryByRole('img',{name:'Fixture 2'})).toBeNull();
 });
 it('honours enable and device visibility',()=>{
  const {rerender}=render(<PartnersStripView content={{...DEFAULT_PARTNERS,enabled:false}}/>);
  expect(screen.queryByRole('region')).toBeNull();
  rerender(<PartnersStripView content={{...DEFAULT_PARTNERS,showDesktop:false}} preview device="desktop"/>);
  expect(screen.getByText(/hidden/)).toBeTruthy();
  rerender(<PartnersStripView content={{...DEFAULT_PARTNERS,showDesktop:false}} preview device="mobile"/>);
  expect(screen.getByRole('region')).toBeTruthy();
 });
 it('requires a genuine managed logo and safe website, unique IDs, and publish-ready name',()=>{
  const validate=(partners:PartnerEntry[])=>validatePublicContent('partners',{...DEFAULT_PARTNERS,partners}).ok;
  expect(validate([entry(1)])).toBe(true);
  expect(validate([entry(1,{name:''})])).toBe(false);
  expect(validate([entry(1,{logoUrl:'https://example.com/unapproved.png'})])).toBe(false);
  expect(validate([entry(1,{websiteUrl:'http://example.com'})])).toBe(false);
  expect(validate([entry(1),entry(1)])).toBe(false);
  expect(validate([entry(1,{name:'',logoUrl:'',published:false})])).toBe(true);
  expect(safePartnerWebsite('https://127.0.0.1')).toBeUndefined();
 });
});
