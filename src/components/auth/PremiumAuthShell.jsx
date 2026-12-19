import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import BrandMark from '../BrandMark';
import { buildAuthPath, readAuthContext } from '../../utils/authIntent';

/**
 * Shared frame for every authentication and onboarding screen.
 *
 * One task per screen: a focused card, with an optional "what happens next"
 * rail for the longer registration journey. There is deliberately no
 * advertising on these screens - they exist to finish one job.
 *
 * `rail` = { title, steps: [{ title, body }], note }.
 */
export default function PremiumAuthShell({ mode = 'signin', eyebrow, title, description, children, rail, headerAction }) {
  const location = useLocation();
  const isRegister = mode === 'register';
  const ctx = readAuthContext(location);
  const switchTo = headerAction?.to || buildAuthPath(isRegister ? 'login' : 'register', ctx);
  const switchPrompt = headerAction?.prompt ?? (isRegister ? 'Already have an account?' : 'New to KAYARD.KE?');
  const switchLabel = headerAction?.label ?? (isRegister ? 'Sign in' : 'Create account');

  return (
    <main className="kayard-auth-page" id="main-content">
      <header className="kayard-auth-header">
        <Link to="/" className="kayard-auth-brand" aria-label="Home">
          <BrandMark size={38} showTagline nameClassName="kayard-auth-brand-name" />
        </Link>
        <div className="kayard-auth-header-action">
          <span>{switchPrompt}</span>
          <Link to={switchTo} className="kayard-auth-header-link">{switchLabel} <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </div>
      </header>

      <section className="kayard-auth-layout" data-wide={rail ? 'true' : 'false'}>
        <div className="kayard-auth-card-wrap">
          <div className="kayard-auth-card">
            <div className="kayard-auth-intro">
              {eyebrow && <div className="kayard-auth-eyebrow">{eyebrow}</div>}
              <h1>{title}</h1>
              {description && <p>{description}</p>}
            </div>
            {children}
          </div>
        </div>

        {rail && (
          <aside className="kayard-auth-rail" aria-label={rail.title}>
            <h2>{rail.title}</h2>
            <ol>
              {rail.steps.map((step) => (
                <li key={step.title}><span><strong>{step.title}</strong>{step.body}</span></li>
              ))}
            </ol>
            {rail.note && <p>{rail.note}</p>}
          </aside>
        )}
      </section>

      <footer className="kayard-auth-footer">
        <span>© {new Date().getFullYear()} KAYARD.KE</span>
        <span><Link to="/?nav=support">Help and support</Link></span>
      </footer>
    </main>
  );
}
