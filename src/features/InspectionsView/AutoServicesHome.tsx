import type { ComponentType } from 'react';
import { ArrowRight, CarFront, CalendarDays, CheckCircle2, Headphones, Handshake, MapPin, ShieldCheck, Store, Truck, UsersRound, Wrench, Star } from 'lucide-react';
import { usePublicContent } from '../../content/usePublicContent';
import { DEFAULT_PARTNERS, type AutoServicesContent, type AutoServiceCardContent, type PartnersContent } from '../../content/publicContentDefaults';
import { PartnersStripView } from '../../components/home/PartnersStrip';
import type { ServiceFinderIntent } from './serviceFinderIntent';
import { serviceFinderHref } from './serviceFinderIntent';
import './autoServicesHome.css';

export interface AutoServicesActions {
  openFinder?: (intent: ServiceFinderIntent) => void;
  openBookings?: () => void;
  openApplication?: () => void;
  openSupport?: () => void;
  openProviderWorkspace?: () => void;
}
type Icon = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
function Action({ label, action, href, className = '', icon: IconComponent = ArrowRight }: { label:string; action?:()=>void; href:string; className?:string; icon?:Icon }) {
  return action ? <button type="button" className={'as01-cta '+className} onClick={action}>{label}<IconComponent aria-hidden={true}/></button>
    : <a className={'as01-cta '+className} href={href}>{label}<IconComponent aria-hidden={true}/></a>;
}
function ServiceCard({data,icon:IconComponent,intent,label,openFinder}: {data:AutoServiceCardContent;icon:Icon;intent:ServiceFinderIntent;label:string;openFinder?:AutoServicesActions['openFinder']}) {
  return <article className={'as01-card as01-card--'+intent}>
    <div className="as01-card-photo"><img src={data.image} alt="" loading="lazy"/></div>
    <div className="as01-card-body"><IconComponent className="as01-icon" aria-hidden={true}/><h3>{data.title}</h3><p>{data.description}</p>
      <Action label={label} href={serviceFinderHref(intent)} action={openFinder ? ()=>openFinder(intent) : undefined}/>
    </div>
  </article>;
}
export function AutoServicesHomeView({content,partners=DEFAULT_PARTNERS,actions={},preview=false}: {content:AutoServicesContent;partners?:PartnersContent;actions?:AutoServicesActions;preview?:boolean}) {
  // Preview is visually identical but cannot trigger an application or navigation.
  const noAction=()=>{};
  const a=preview?{openFinder:noAction,openBookings:noAction,openApplication:noAction,openSupport:noAction}:actions;
  const steps=[{label:content.journey.first,Icon:CarFront},{label:content.journey.second,Icon:MapPin},{label:content.journey.third,Icon:UsersRound},{label:content.journey.fourth,Icon:CalendarDays},{label:content.journey.fifth,Icon:CheckCircle2}];
  return <div className="as01-home" data-testid="auto-services-home" data-preview={preview || undefined}>
    <header className="as01-hero" aria-labelledby="insp-title">
      <img src={content.heroImage} className={'as01-hero-art as01-hero-art--'+content.heroPosition} alt="" fetchPriority="high"/>
      <div className="as01-hero-copy">
        <p className="as01-kicker">Auto Services</p>
        <h1 id="insp-title">{content.headline}<span>{content.subheadline}</span></h1>
        <p className="as01-hero-intro">{content.intro}</p>
        <div className="as01-hero-trust" aria-label="Service information"><span><ShieldCheck aria-hidden/> Provider verification</span><span><MapPin aria-hidden/> Search across Kenya</span><span><Handshake aria-hidden/> Independent providers</span></div>
      </div>
      <div className="as01-hero-motto" aria-hidden="true">Buy Smart.<br/>Drive Safe.<span/></div>
    </header>
    <div className="as01-content">
      <div className="as01-lanes" role="group" aria-label="Car services">
        <section className="as01-lane" aria-labelledby="as-inspection-title">
          <header className="as01-lane-header"><span className="as01-number" aria-hidden="true">01</span><h2 id="as-inspection-title">Pre-Purchase Inspections</h2><span className="as01-lane-badge as01-lane-badge--flag"><Star aria-hidden="true"/> Flagship service</span></header>
          <div className="as01-lane-inner"><div className="as01-lane-intro"><h3>{content.inspection.heading}</h3><p>{content.inspection.intro}</p></div>
          <div className="as01-lane-cards">
            <ServiceCard data={content.cards.match} icon={UsersRound} intent="match" label="Find a Provider" openFinder={a.openFinder}/>
            <ServiceCard data={content.cards.browse} icon={Store} intent="inspection" label="Browse Providers" openFinder={a.openFinder}/>
          </div></div>
        </section>
        <section className="as01-lane" aria-labelledby="as-garage-title">
          <header className="as01-lane-header"><span className="as01-number" aria-hidden="true">02</span><h2 id="as-garage-title">Garage &amp; Roadside Assistance</h2><span className="as01-lane-badge"><MapPin aria-hidden="true"/> Local provider search</span></header>
          <div className="as01-lane-inner"><div className="as01-lane-intro"><h3>{content.garage.heading}</h3><p>{content.garage.intro}</p></div>
          <div className="as01-lane-cards">
            <ServiceCard data={content.cards.garage} icon={Wrench} intent="garage" label="Find a Garage" openFinder={a.openFinder}/>
            <ServiceCard data={content.cards.roadside} icon={Truck} intent="roadside" label="Find Help Near Me" openFinder={a.openFinder}/>
          </div></div>
        </section>
      </div>
      {content.showPartners && <PartnersStripView content={partners} variant="auto-services" preview={preview}/>}
      {content.showJourney && <section className="as01-journey" aria-labelledby="insp-next"><h2 id="insp-next">How It Works</h2><ol>{steps.map(({label,Icon:StepIcon},i)=><li key={i}><span className="as01-step-number">{i+1}</span><StepIcon className="as01-step-icon" aria-hidden="true"/><span>{label}</span>{i<4&&<ArrowRight className="as01-step-arrow" aria-hidden="true"/>}</li>)}</ol></section>}
      <div className="as01-utilities" aria-label="Manage your automotive services">
        <article className="as01-utility"><ShieldCheck aria-hidden="true" className="as01-utility-icon"/><div><h2>My Auto Services</h2><p>Track your inspections and service requests.</p></div><Action label="View Dashboard" href="/?nav=dashboard&section=buying" action={a.openBookings}/></article>
        <article className="as01-utility as01-utility--network"><Handshake aria-hidden="true" className="as01-utility-icon"/><div><h2>Join Our Network</h2><p>Become an inspection business, garage or roadside provider.</p>{!preview && actions.openProviderWorkspace && <button type="button" className="as01-workspace-link" onClick={actions.openProviderWorkspace}>Manage your business</button>}</div><Action label="Apply Now" href="/?nav=inspections&action=apply-provider" action={a.openApplication}/></article>
        <article className="as01-utility"><Headphones aria-hidden="true" className="as01-utility-icon"/><div><h2>Need Support?</h2><p>Our team is here to help with your Auto Services journey.</p></div><Action label="Contact Us" href="/?nav=support" action={a.openSupport}/></article>
      </div>
      <p className="as01-trust"><ShieldCheck aria-hidden="true"/><span>Independent providers do the work, not KAYARD.KE. Verified means we reviewed the business’s identity and evidence, not that its work is guaranteed. KAYARD.KE does not perform repairs, take payments for repairs or dispatch roadside help; coordinate directly with providers. Service imagery is illustrative.</span></p>
    </div>
  </div>;
}
export default function AutoServicesHome({actions}: {actions:AutoServicesActions}) {
  return <AutoServicesHomeView content={usePublicContent('auto_services')} partners={usePublicContent('partners')} actions={actions}/>;
}
