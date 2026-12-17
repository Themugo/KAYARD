import { useEffect, useState } from 'react';
import { api } from '../api/api';
import { DEFAULT_ABOUT, DEFAULT_HOW_IT_WORKS, DEFAULT_FOOTER, type AboutContent, type HowItWorksContent, type FooterContent } from './publicContentDefaults';

export type ContentKind = 'about' | 'how_it_works' | 'footer';
type Map = { about: AboutContent; how_it_works: HowItWorksContent; footer: FooterContent };
export const DEFAULTS: Map = { about: DEFAULT_ABOUT, how_it_works: DEFAULT_HOW_IT_WORKS, footer: DEFAULT_FOOTER };

/** Internal targets only (defence in depth: the server also allow-lists them). */
export const safeTarget = (t: unknown): string => (typeof t === 'string' && /^\/(?!\/)[\w\-./?=&]*$/.test(t) ? t : '/');

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Cheap structural guard so a malformed payload can never break the page; the server is the validation authority. */
export function plausible(kind: ContentKind, v: unknown): boolean {
  if (!isObj(v)) return false;
  if (kind === 'about') return typeof v.title === 'string' && isObj(v.brand) && isObj(v.ecosystem) && Array.isArray(v.ecosystem.items) && isObj(v.trust) && Array.isArray(v.trust.items) && isObj(v.primaryCta) && isObj(v.secondaryCta);
  if (kind === 'how_it_works') return typeof v.title === 'string' && Array.isArray(v.steps) && v.steps.length > 0 && isObj(v.goodToKnow);
  return Array.isArray(v.groups) && Array.isArray(v.legal) && isObj(v.copyright) && isObj(v.contact) && Array.isArray(v.social) && isObj(v.appearance);
}

/** Published content for a kind. Starts as (and falls back to) the built-in default; never reads a draft. */
export function usePublicContent<K extends ContentKind>(kind: K): Map[K] {
  const [content, setContent] = useState<Map[K]>(DEFAULTS[kind]);
  useEffect(() => {
    let live = true;
    Promise.resolve(api.get(`/public-content/${kind}`)).then((res: any) => {
      const body = res?.data;
      const data = isObj(body) && 'data' in body ? body.data : body;
      if (live && plausible(kind, data)) setContent(data as Map[K]);
    }).catch(() => { /* 404 (nothing published) or offline: keep the default */ });
    return () => { live = false; };
  }, [kind]);
  return content;
}
