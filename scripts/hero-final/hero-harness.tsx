import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import PremiumHero from './components/home/PremiumHero';
const REAL = ['mazda-jacaranda-complete','mazda-jacaranda-complete-mirrored'];
const FXQ = new URLSearchParams(location.search).get('fx');
const FX = FXQ ? FXQ.split(',') : new URLSearchParams(location.search).get('set') === 'real' ? REAL : ['red-right-trees','white-left-bright','black-right-city','silver-left-indoor','blue-wide-left','green-tall-right'];
const q = new URLSearchParams(location.search);
function App() {
  const [i, setI] = useState(Number(q.get('i') || 0));
  const state = q.get('state') || 'vehicle';
  const n = FX.length;
  const vehicle = state === 'vehicle' || state === 'broken' ? { key: FX[i], title: q.get('long') ? 'A very long featured vehicle title that keeps going well past two lines to prove clamping holds the layout together' : `${2020 + (i % 6)} Mazda CX-5`, alt: 'test photo', imageSrc: `/_fx/${FX[i]}.jpg`, isPhoto: true, illustrative: false, eyebrow: 'FEATURED VEHICLE', detail: q.get('long') ? 'Mwecheche Motors and Associates Premium Dealership Limited Kenya Branch Office' : 'Mwecheche Motors', price: q.get('price') ? 'KSh 4,250,000' : undefined, broken: state === 'broken', ariaLabel: 'View vehicle' } : undefined;
  return <PremiumHero eyebrow="KENYA'S VEHICLE MARKETPLACE" headline={<>Drive Your <span style={{ color: '#12D6CB' }}>Dream</span> Today</>} supportCopy="Find, compare and buy verified vehicles from trusted sellers across Kenya." primaryLabel="Explore" primaryAria="Explore" secondaryLabel="Sell" secondaryAria="Sell" onPrimary={() => {}} onSecondary={() => {}}
    vehicle={vehicle as never} onVehicleSelect={() => {}} onVehicleBroken={() => {}} slideCount={n} slideIndex={i} onPrev={() => setI((i + n - 1) % n)} onNext={() => setI((i + 1) % n)} onGo={setI} showArrows showDots autoplay={false} paused={false} onTogglePause={() => {}} showVehicleInfo environment="brand" listingLabel="View Vehicle"
    shortcuts={['Find a Car','Sell a Car','Auctions','Verified'].map((label) => ({ label, ariaLabel: label, icon: <span style={{ width: 26, height: 26, display: 'inline-block', border: '2px solid currentColor', borderRadius: 6 }} />, onClick: () => {} }))} />;
}
createRoot(document.getElementById('root')!).render(<App />);
