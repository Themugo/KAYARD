import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {DEFAULT_AUTO_SERVICES} from '../../content/publicContentDefaults';
import {validatePublicContent} from '../../../backend/schemas/publicContent.schema.js';
import {plausible} from '../../content/usePublicContent';
import {AutoServicesHomeView} from '../../features/InspectionsView/AutoServicesHome';
vi.mock('../../api/api',()=>({api:{get:vi.fn()}}));
describe('managed Auto Services public copy',()=>{
 it('validates the actual build defaults and forbids external assets, arbitrary links and unsafe fields',()=>{
  expect(validatePublicContent('auto_services',DEFAULT_AUTO_SERVICES).ok).toBe(true);
  expect(plausible('auto_services',DEFAULT_AUTO_SERVICES)).toBe(true);
  for(const content of [
   {...DEFAULT_AUTO_SERVICES,heroImage:'https://example.com/banner.jpg'},
   {...DEFAULT_AUTO_SERVICES,headline:'<script>alert(1)</script>'},
   {...DEFAULT_AUTO_SERVICES,cards:{...DEFAULT_AUTO_SERVICES.cards,match:{...DEFAULT_AUTO_SERVICES.cards.match,href:'https://example.com'}}},
  ]) expect(validatePublicContent('auto_services',content).ok).toBe(false);
 });
 it('uses configured copy, obeys section visibility, and retains fixed destinations',()=>{
  const openFinder=vi.fn();
  render(<AutoServicesHomeView content={{...DEFAULT_AUTO_SERVICES,headline:'Updated headline',showPartners:false,showJourney:false}} actions={{openFinder}}/>);
  expect(screen.getByRole('heading',{level:1}).textContent).toContain('Updated headline');
  expect(screen.queryByRole('heading',{name:'Our Trusted Partners'})).toBeNull();
  expect(screen.queryByRole('heading',{name:'How It Works'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Find a Provider'}));
  expect(openFinder).toHaveBeenCalledWith('match');
 });
});
