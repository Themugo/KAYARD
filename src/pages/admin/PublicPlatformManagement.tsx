import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PublicContentEditor from './PublicContentEditor';
import type { ContentKind } from '../../content/usePublicContent';
import { PUBLIC_PLATFORM_GROUPS, STATUS_LABEL, allEntries, searchGroups, type ManagementStatus } from '../../config/publicPlatformRegistry';

const CHIP: Record<ManagementStatus, string> = {
  live: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  partial: 'border-warning/30 bg-warning/10 text-warning',
  inert: 'bg-rose-50 text-rose-800 border-rose-200',
  'code-only': 'bg-slate-100 text-slate-700 border-slate-200',
};
const SHORT: Record<ManagementStatus, string> = { live: 'Live', partial: 'Partial', inert: 'Not used publicly', 'code-only': 'Code-controlled' };

/**
 * One map of everything public-facing and where it is managed. It links to the canonical specialist screens (it never duplicates their controls)
 * and shows, from the registry, which controls are really connected to the public site.
 */
export default function PublicPlatformManagement() {
  const [params, setParams] = useSearchParams();
  const editing = params.get('edit');
  const [query, setQuery] = useState('');
  const groups = useMemo(() => searchGroups(query), [query]);
  const counts = useMemo(() => {
    const c: Record<ManagementStatus, number> = { live: 0, partial: 0, inert: 0, 'code-only': 0 };
    allEntries().forEach((e) => { c[e.status] += 1; });
    return c;
  }, []);

  if (editing === 'about' || editing === 'how_it_works' || editing === 'footer' || editing === 'partners' || editing === 'auto_services') {
    return <PublicContentEditor kind={editing as ContentKind} onClose={() => setParams({})} />;
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6" data-testid="public-platform-management">
      <header className="mb-5">
        <h1 className="m-0 text-2xl font-extrabold text-[#0A3340]">Public Platform Management</h1>
        <p className="mt-1 text-sm text-slate-600">Everything customers see on KAYARD.KE, grouped by what you are managing, with the one screen that controls each item.</p>
      </header>

      <section aria-label="Configuration health" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="ppm-health">
        {(Object.keys(counts) as ManagementStatus[]).map((s) => (
          <div key={s} className={`rounded-xl border p-3 ${CHIP[s]}`}>
            <div className="text-2xl font-extrabold">{counts[s]}</div>
            <div className="text-xs font-semibold">{STATUS_LABEL[s]}</div>
          </div>
        ))}
      </section>

      <label className="mb-5 block">
        <span className="sr-only">Search public management sections</span>
        <input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search sections, e.g. footer, FAQ, logo"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" data-testid="ppm-search"
        />
      </label>

      {groups.length === 0 && <p role="status" className="text-sm text-slate-600">No section matches “{query}”.</p>}

      <div className="space-y-5">
        {PUBLIC_PLATFORM_GROUPS.filter((g) => groups.some((x) => x.id === g.id)).map((g) => {
          const shown = groups.find((x) => x.id === g.id)!;
          return (
            <section key={g.id} aria-labelledby={`ppm-${g.id}`} className="rounded-2xl border border-slate-200 bg-white p-4" data-testid={`ppm-group-${g.id}`}>
              <h2 id={`ppm-${g.id}`} className="m-0 text-lg font-bold text-[#0A3340]">{g.number}. {g.label}</h2>
              <p className="mb-3 mt-0.5 text-sm text-slate-600">{g.summary}</p>
              <ul className="m-0 list-none space-y-2 p-0">
                {shown.entries.map((e) => (
                  <li key={e.id} className="rounded-xl border border-slate-100 p-3" data-testid={`ppm-entry-${e.id}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{e.label}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${CHIP[e.status]}`} title={STATUS_LABEL[e.status]}>{SHORT[e.status]}</span>
                    </div>
                    <p className="m-0 mt-1 text-xs text-slate-600">Stored in {e.source}. Shown on: {e.consumer}.{e.note ? ` ${e.note}` : ''}</p>
                    <p className="m-0 mt-2 text-sm">
                      {e.path
                        ? <Link to={e.path} className="font-semibold text-[#12576D] underline">Manage{e.where ? ` (${e.where})` : ''}</Link>
                        : <span className="text-slate-500">No admin screen yet. Changed by a developer release.</span>}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
