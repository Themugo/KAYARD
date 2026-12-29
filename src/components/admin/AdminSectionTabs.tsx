import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { canonicalAdminPath } from '../../utils/permissions';
import { permittedAdminPaths, sectionForPath } from './adminNavigation';

/**
 * Shared tab strip for a section of related admin destinations (see adminNavigation.ts). Shown above every member page when the
 * administrator may open at least two members, so related work is one click away instead of scattered across the sidebar.
 * Each tab is an ordinary link to the member's existing URL; permissions are the same rule the sidebar uses.
 */
export default function AdminSectionTabs() {
  const { user } = useAuth();
  const location = useLocation();
  const section = sectionForPath(location.pathname);
  if (!section || !user) return null;
  const permitted = permittedAdminPaths(user);
  const members = section.members.filter(member => permitted.has(member.to));
  if (members.length < 2) return null;
  return (
    <nav className="admin-section-tabs" aria-label={`${section.label} sections`} data-testid="admin-section-tabs">
      <span className="admin-section-tabs__title">{section.label}</span>
      <ul className="admin-section-tabs__list">
        {members.map(member => (
          <li key={member.to}>
            <NavLink
              to={member.to}
              end
              className={() => `admin-section-tabs__tab${canonicalAdminPath(location.pathname) === member.to ? ' is-active' : ''}${member.danger ? ' is-danger' : ''}`}
              aria-current={canonicalAdminPath(location.pathname) === member.to ? 'page' : undefined}
            >
              {member.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
