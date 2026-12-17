import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import PublicFooter from '../components/layout/PublicFooter';
import { usePublicContent, safeTarget } from '../content/usePublicContent';
import { iconFor } from '../content/publicContentIcons';
import { type AboutContent, type HowItWorksContent } from '../content/publicContentDefaults';

/**
 * Public informational pages: /how-it-works and /about.
 * The wording is admin-managed (Admin > Public Platform): these pages render the PUBLISHED content, or the built-in default
 * (the original approved copy, src/content/publicContentDefaults.ts) when nothing is published or the service is unreachable.
 * All text is rendered as plain text; link targets and icons come from closed allow-lists. The same views render the draft in the admin preview.
 */

function Shell({ testId, eyebrow, title, intro, children, embedded = false }: { testId: string; eyebrow: string; title: string; intro: string; children: ReactNode; embedded?: boolean }) {
  return (
    <main className={`${embedded ? '' : 'min-h-screen '}bg-[#F6FAF9] text-[#0A3340]`} data-testid={testId}>
      {!embedded && <header className="border-b border-[#D7E7E4] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" aria-label="KAYARD.KE – Vehicle Marketplace, home" className="inline-flex min-h-11 min-w-0 flex-col justify-center gap-1 w-[150px] sm:w-[170px]">
            <img src="/branding/kayard-ke-logo-wordmark.png" alt="" width={170} height={49} className="h-auto w-full" aria-hidden="true" />
            <span className="flex items-center gap-1.5" aria-hidden="true"><i className="h-0.5 flex-1 rounded bg-[#13B8A6]" /><b className="whitespace-nowrap text-[7px] font-extrabold tracking-[.17em] text-[#0A3340] sm:text-[8px]">VEHICLE MARKETPLACE</b><i className="h-0.5 flex-1 rounded bg-[#13B8A6]" /></span>
          </Link>
          <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#D7E7E4] px-3 text-xs font-bold text-[#12576D] hover:bg-[#EEF7F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#13B8A6]">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to home
          </Link>
        </div>
      </header>}
      <section className="bg-[#0A3340] text-white">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
          <p className="m-0 text-[11px] font-black uppercase tracking-[.2em] text-[#2FD6C4]">{eyebrow}</p>
          <h1 className="m-0 mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{title}</h1>
          <p className="m-0 mt-4 max-w-2xl text-base leading-relaxed text-[#CFE9E4]">{intro}</p>
        </div>
      </section>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">{children}</div>
      {!embedded && <PublicFooter variant="compact" />}
    </main>
  );
}

function Card({ icon, title, children, to, cta }: { icon: ReactNode; title: string; children: ReactNode; to?: string; cta?: string }) {
  return (
    <article className="flex h-full flex-col rounded-2xl border border-[#D7E7E4] bg-white p-5 shadow-[0_1px_2px_rgba(10,51,64,.04)]">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#E6F6F3] text-[#0D7187]" aria-hidden="true">{icon}</span>
      <h3 className="m-0 mt-3 text-lg font-bold">{title}</h3>
      <div className="mt-2 flex-1 text-[15px] leading-relaxed text-[#334155]">{children}</div>
      {to && cta && (
        <Link to={safeTarget(to)} className="mt-4 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-bold text-[#0D7187] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#13B8A6]">
          {cta}<ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </article>
  );
}

export function HowItWorksView({ content, embedded = false }: { content: HowItWorksContent; embedded?: boolean }) {
  const g = content.goodToKnow;
  return (
    <Shell embedded={embedded} testId="page-how-it-works" eyebrow={content.eyebrow} title={content.title} intro={content.intro}>
      <nav aria-label="On this page" className="mb-8 rounded-2xl border border-[#D7E7E4] bg-white p-4">
        <ul className="m-0 grid list-none gap-1.5 p-0 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {content.steps.map((s, i) => (<li key={`${i}-${s.title}`}><a href={`#step-${i + 1}`} className="inline-flex min-h-11 items-center text-[#12576D] hover:underline">{s.title}</a></li>))}
        </ul>
      </nav>
      <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2">
        {content.steps.map((s, i) => (
          <li key={`${i}-${s.title}`} id={`step-${i + 1}`} className="scroll-mt-4">
            <Card icon={iconFor(s.icon)} title={s.title} to={s.target} cta={s.cta}>{s.body}</Card>
          </li>
        ))}
      </ol>
      <aside className="mt-8 rounded-2xl border border-[#BFE3DC] bg-[#EAF7F4] p-5 text-[15px] leading-relaxed text-[#12576D]" aria-label={g.heading}>
        <strong className="block text-[#0A3340]">{g.heading}</strong>
        {g.before} <Link to={safeTarget(g.linkTarget)} className="font-semibold underline">{g.linkLabel}</Link>{g.after ? ` ${g.after}` : ''}
      </aside>
    </Shell>
  );
}

export function HowItWorksPage() { return <HowItWorksView content={usePublicContent('how_it_works')} />; }

export function AboutView({ content, embedded = false }: { content: AboutContent; embedded?: boolean }) {
  return (
    <Shell embedded={embedded} testId="page-about" eyebrow={content.eyebrow} title={content.title} intro={content.intro}>
      <section aria-labelledby="about-brand" className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#D7E7E4] bg-white p-5">
          <h2 id="about-brand" className="m-0 text-xl font-bold">{content.brand.heading}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#334155]">{content.brand.body}</p>
        </div>
        <div className="rounded-2xl border border-[#D7E7E4] bg-white p-5">
          <h2 className="m-0 text-xl font-bold">{content.focus.heading}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#334155]">{content.focus.body}</p>
        </div>
      </section>

      <section aria-labelledby="about-mission" className="mt-4 rounded-2xl bg-[#0A3340] p-6 text-white">
        <h2 id="about-mission" className="m-0 text-xl font-bold">{content.mission.heading}</h2>
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-[#CFE9E4]">{content.mission.body}</p>
      </section>

      <section aria-labelledby="about-eco" className="mt-10">
        <h2 id="about-eco" className="m-0 text-2xl font-extrabold">{content.ecosystem.heading}</h2>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[#475569]">{content.ecosystem.intro}</p>
        <ul className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-2">
          {content.ecosystem.items.map((e, i) => (<li key={`${i}-${e.title}`}><Card icon={iconFor(e.icon)} title={e.title}>{e.body}</Card></li>))}
        </ul>
      </section>

      <section aria-labelledby="about-trust" className="mt-10">
        <h2 id="about-trust" className="m-0 text-2xl font-extrabold">{content.trust.heading}</h2>
        <ul className="m-0 mt-4 grid list-none gap-4 p-0 md:grid-cols-3">
          {content.trust.items.map((e, i) => (<li key={`${i}-${e.title}`}><Card icon={iconFor(e.icon)} title={e.title}>{e.body}</Card></li>))}
        </ul>
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link to={safeTarget(content.primaryCta.target)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#13B8A6] px-5 text-sm font-extrabold text-[#06222B] hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]">{content.primaryCta.label}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        <Link to={safeTarget(content.secondaryCta.target)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#0D7187] px-5 text-sm font-extrabold text-[#0D7187] hover:bg-[#EEF7F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#13B8A6]">{content.secondaryCta.label}</Link>
      </div>
    </Shell>
  );
}

export function AboutPage() { return <AboutView content={usePublicContent('about')} />; }
