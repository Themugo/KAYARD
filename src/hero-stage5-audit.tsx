import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './features/VehicleMarketplace/components/homepage-reference.css';
import './features/VehicleMarketplace/components/homepage-classic-teal.css';
import PremiumHero from './components/home/PremiumHero';
import { Search, CarFront, Gavel, ShieldCheck, Wrench } from 'lucide-react';
const slides = [
  {image:'kayard-red-mazda-cx5-landscaped-reference.png',title:'2020 Mazda CX-5',detail:'Mwecheche Motors · Nairobi',price:'KSh 2.95M'},
  {image:'audit-portrait.jpg',title:'2020 Mazda CX-5',detail:'Mwecheche Motors · Nairobi',price:'KSh 2.95M'},
  {image:'audit-panorama.jpg',title:'2020 Mazda CX-5',detail:'Mwecheche Motors · Nairobi',price:'KSh 2.95M'}
];
function App(){
 const q=new URLSearchParams(location.search);
 const [i,setI]=useState(Number(q.get('i')||0));
 const [paused,setPaused]=useState(true);
 useEffect(()=>{if(paused)return;const timer=setInterval(()=>setI(x=>(x+1)%slides.length),4000);return()=>clearInterval(timer)},[paused]);
 const v=slides[i];
 return <div className="kayard-homepage classic-teal-home w-full min-w-0 space-y-0 pb-32 sm:pb-20">
 <PremiumHero separateDiscovery discoveryContent={<></>} environment="brand" shortcuts={[
 {label:'Find a Car',ariaLabel:'Find a car',icon:<Search size={25}/>,onClick:()=>{}},
 {label:'Sell a Car',ariaLabel:'Sell a car',icon:<CarFront size={25}/>,onClick:()=>{}},
 {label:'Auctions',ariaLabel:'Auctions',icon:<Gavel size={25}/>,onClick:()=>{}},
 {label:'Verified',ariaLabel:'Verified vehicles',icon:<ShieldCheck size={25}/>,onClick:()=>{},phone:{label:'Auto Services',ariaLabel:'Auto Services',icon:<Wrench size={25}/>}}]}
 eyebrow="KAYARD.KE – PREMIUM AUTOMOTIVES MARKETPLACE" headline={<>Drive Your <span className="kk-hero__accent">Dream Today</span></>} supportCopy="Find, compare and buy verified vehicles from trusted sellers across Kenya."
 primaryLabel="Explore Vehicles" primaryAria="Explore Vehicles" secondaryLabel="Sell Your Vehicle" secondaryAria="Sell Your Vehicle" onPrimary={()=>{}} onSecondary={()=>{}}
 vehicle={{key:String(i),imageSrc:'/hero/'+v.image,isPhoto:true,illustrative:false,eyebrow:'FEATURED VEHICLE',alt:v.title,title:v.title,detail:v.detail,price:v.price,ariaLabel:'View '+v.title,broken:false}}
 showVehicleInfo slideCount={slides.length} slideIndex={i} onVehicleSelect={()=>{}} onVehicleBroken={()=>{}} onPrev={()=>setI((i+slides.length-1)%slides.length)} onNext={()=>setI((i+1)%slides.length)} onGo={setI} showArrows showDots autoplay paused={paused} onTogglePause={()=>setPaused(x=>!x)} listingLabel="View Listing"/>
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>);
