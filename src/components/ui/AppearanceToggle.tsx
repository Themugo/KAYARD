import { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { readThemePreference, resolveTheme, saveThemePreference, watchSystemTheme } from '../../theme/themePreference';

/** Explicit light/dark selection: the persisted system mode still works if previously chosen. */
export default function AppearanceToggle() {
  const [dark, setDark] = useState(() => resolveTheme(readThemePreference()) === 'dark');
  useEffect(() => {
    const sync = () => setDark(document.documentElement.getAttribute('data-theme') === 'dark');
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    sync();
    const unwatch = watchSystemTheme();
    return () => { observer.disconnect(); unwatch(); };
  }, []);
  return <div className="kayard-home-theme" role="group" aria-label="Site appearance">
    <button type="button" aria-label="Light mode" aria-pressed={!dark} onClick={() => saveThemePreference('light')}><Sun aria-hidden="true" size={18} /></button>
    <button type="button" aria-label="Dark mode" aria-pressed={dark} onClick={() => saveThemePreference('dark')}><Moon aria-hidden="true" size={18} /></button>
  </div>;
}
