import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
const svc = vi.hoisted(() => ({ fetchList: vi.fn(), getFavorites: vi.fn(), toggleFavorite: vi.fn() }));
vi.mock('../../services/auctionService', () => ({ fetchList: svc.fetchList }));
vi.mock('../../services/favoriteApi', () => ({ getFavorites: svc.getFavorites, toggleFavorite: svc.toggleFavorite, FavoriteApiError: class extends Error {} }));
import AuctionsView from '../../features/AuctionsView';
const vehicle = (i: number, status='active') => ({id:`a${i}`,carId:`a${i}`,status,startingBid:100*i,highestBid:110*i,bidCount:status==='draft'?0:1,startTime:new Date(2026,0,i).toISOString(),endTime:new Date(2027,0,i).toISOString(),bidIncrement:10,allowBid:true,allowBuy:false,car:{title:`Vehicle ${i}`, brand:i%2?'Toyota':'Ford',model:'Test',bodyType:i%2?'SUV':'Pickup',location:i%2?'Nairobi':'Mombasa',fuel:'Diesel',transmission:'Automatic'}});
const Location = () => <output data-testid="location">{useLocation().pathname}</output>;
const view = () => render(<MemoryRouter><AuctionsView user={null}/><Location/></MemoryRouter>);
beforeEach(() => {window.history.replaceState({},'', '/?auctionTab=all');vi.clearAllMocks();svc.getFavorites.mockResolvedValue({favorites:[]});svc.fetchList.mockImplementation(async ({status,page})=>{
 const rows=status==='live'?(page===1?Array.from({length:8},(_,i)=>vehicle(i+1)):[vehicle(9)]):status==='draft'?[vehicle(10,'draft')]:[vehicle(11,'ended')];
 return {auctions:rows,pagination:{pages:status==='live'?2:1,page}};
});});
describe('canonical auction discovery', () => {
 it('fetches all returned pages, counts eligible records and pages the loaded display',async()=>{
  const {container}=view();await waitFor(()=>expect(container.querySelectorAll('.auction-card')).toHaveLength(8));expect(svc.fetchList).toHaveBeenCalledWith({page:2,limit:100,status:'live'});
  expect(screen.getByText('Showing 1–8 of 11 loaded auctions')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Next'}));expect(container.querySelectorAll('.auction-card')).toHaveLength(3);
  expect(screen.getByText('Showing 9–11 of 11 loaded auctions')).toBeTruthy();
 });
 it('filters real categories, location and price and can clear them',async()=>{
  const {container}=view();await waitFor(()=>expect(container.querySelectorAll('.auction-card')).toHaveLength(8));
  fireEvent.change(screen.getByLabelText('Vehicle category'),{target:{value:'SUV'}});
  expect(container.querySelectorAll('.auction-card')).toHaveLength(6);
  fireEvent.change(screen.getByLabelText(/Search auctions/),{target:{value:'Mombasa'}});expect(screen.getByText('No matching auctions.')).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button',{name:'Clear filters'})[0]);
  fireEvent.click(screen.getByRole('button',{name:'Filters'}));
  fireEvent.change(screen.getByLabelText('Maximum bid (KES)'),{target:{value:'150'}});
  expect(container.querySelectorAll('.auction-card')).toHaveLength(1);
 });
 it('renders a compact truthful empty state without a photographic placeholder',async()=>{
  svc.fetchList.mockResolvedValue({auctions:[],pagination:{pages:1}});
  const {container}=view();
  await screen.findByText('No auctions available yet.');
  expect(container.querySelector('.auction-new-hero')?.getAttribute('data-has-photo')).toBe('false');
  expect(container.querySelector('.auction-new-hero-visual')).toBeNull();
  expect(container.querySelectorAll('.auction-new-empty')).toHaveLength(1);
  expect(screen.getByRole('button',{name:/Browse marketplace/})).toBeTruthy();
 });
 it('fits the existing featured lot photograph without changing its source or action',async()=>{
  const existing = vehicle(1);
  svc.fetchList.mockImplementation(async ({status})=>({auctions:status==='live'?[{...existing,car:{...existing.car,images:['/hero/original.jpg']}}]:[],pagination:{pages:1}}));
  const {container}=view();
  await waitFor(()=>expect(container.querySelector('.auction-new-hero-visual img')).toBeTruthy());
  const img = container.querySelector<HTMLImageElement>('.auction-new-hero-visual img')!;
  Object.defineProperties(img,{naturalWidth:{value:1600},naturalHeight:{value:900},clientWidth:{configurable:true,value:640},clientHeight:{configurable:true,value:320}});
  fireEvent.load(img);
  expect(img.dataset.heroPhotoFit).toBe('cover');
  expect(img.getAttribute('src')).toBe('/hero/original.jpg');
  expect(img.alt).toBeTruthy();
  expect(img.style.width).toBe('');expect(img.style.height).toBe('');
  Object.defineProperty(img,'clientWidth',{configurable:true,value:200});
  fireEvent.load(img);
  expect(img.dataset.heroPhotoFit).toBe('contain');
  fireEvent.click(screen.getByRole('button',{name:/View featured lot/}));
  expect(screen.getByTestId('location').textContent).toBe('/auction/a1');
 });
 it('opens exact existing lot routes for upcoming and completed auctions and does not bid from discovery',async()=>{
  view();await screen.findByText('Showing 1–8 of 11 loaded auctions');
  fireEvent.click(screen.getByRole('tab',{name:/Starting soon/}));fireEvent.click(screen.getByRole('button',{name:/View upcoming auction/}));expect(screen.getByTestId('location').textContent).toBe('/auction/a10');
  fireEvent.click(screen.getByRole('tab',{name:/Completed/}));fireEvent.click(screen.getByRole('button',{name:/Show results/}));expect(screen.getByTestId('location').textContent).toBe('/auction/a11');
 });
});
