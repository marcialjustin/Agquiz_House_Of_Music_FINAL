import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getSession, logout } from '../../services/auth.js';
import LogoutConfirmation from '../../components/LogoutConfirmation.jsx';
import AccountProfileDialog from '../../components/AccountProfileDialog.jsx';
import ParentNotifications from './notifications/ParentNotifications.jsx';
import './parentLayout.css';

const NAV = [
  { to: '/parent/dashboard', label: 'Home',         icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> },
  { to: '/parent/children',  label: 'My Children',  icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg> },
  { to: '/parent/book',      label: 'Book a Session', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="12" y1="14" x2="12" y2="18"/><line x1="10" y1="16" x2="14" y2="16"/></svg> },
  { to: '/parent/lessons',   label: 'My Lessons',   icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg> },
  { to: '/parent/payments',  label: 'Payments',     icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg> },
];

const CHILD_COLORS = ['var(--avatar-coral)','var(--avatar-orange)','var(--avatar-yellow)','var(--avatar-green)','var(--avatar-blue)','var(--avatar-purple)','var(--avatar-pink)'];
const childColor = name => CHILD_COLORS[(name?.charCodeAt(0) || 0) % CHILD_COLORS.length];
const initials = name => name?.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase() || '?';

const todayLabel = new Date().toLocaleDateString('en-PH',
  { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export default function ParentLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  const isRatePage = pathname.startsWith('/parent/rate');
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [user, setUser] = useState(() => getSession()?.user);
  const name = user?.name || 'Parent';
  const userInitials = initials(name);

  const PAGE_LABELS = {
    '/parent/dashboard': 'Home',
    '/parent/children':  'My Children',
    '/parent/book':      'Book a Session',
    '/parent/lessons':   'My Lessons',
    '/parent/rate':      'Rate a Coach',
    '/parent/payments':  'Payments',
  };
  const pageLabel = Object.entries(PAGE_LABELS)
    .find(([path]) => pathname.startsWith(path))?.[1] || 'Home';
  const isChildrenPage = pathname.startsWith('/parent/children');
  const confirmLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="pl">
      <aside className="pl__side">
        {/* Brand */}
        <div className="pl__brand">
          <img src="/images/RemDrumStudiologo.png" alt="" className="pl__logoimg"
            onError={e => { e.currentTarget.hidden = true; }} />
          <span className="pl__brandname">
            <span className="pl__rem">Rem</span><span className="pl__drum">Drum</span><span className="pl__studio">Studio</span>
          </span>
        </div>

        <div className="pl__label">PARENT WORKSPACE</div>

        {/* Nav */}
        <nav className="pl__nav">
          {NAV.map(({ to, label, icon }) => (
            <NavLink key={to} to={to}
              className={({ isActive }) => `pl__link ${isActive ? 'on' : ''}`}>
              <span className="pl__icon">{icon}</span>{label}
            </NavLink>
          ))}
        </nav>

        {/* User */}
        <div className="pl__user">
          <button type="button" className="pl__profile" onClick={() => setProfileOpen(true)} aria-haspopup="dialog">
            <span className="pl__avatar" style={{ background: childColor(name) }}>
              {userInitials}
            </span>
            <span className="pl__userinfo">
              <b>{name}</b>
              <small>Parent Account</small>
            </span>
          </button>
          <button type="button" className="pl__logout" onClick={() => setLogoutDialogOpen(true)} aria-haspopup="dialog" aria-expanded={logoutDialogOpen}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Log out
          </button>
        </div>
      </aside>

      <div className="pl__main">
        {/* Top bar */}
        <header className="pl__topbar">
          <div className="pl__topinfo">
            {isChildrenPage ? (
              <nav className="pl__breadcrumb" aria-label="Breadcrumb">
                <NavLink to="/parent/dashboard">Parent</NavLink>
                <span aria-hidden="true">/</span>
                <span aria-current="page">My Children</span>
              </nav>
            ) : <span className="pl__toppage">{pageLabel}</span>}
            <span className="pl__topdate">{todayLabel}</span>
          </div>
          <div className="pl__topactions">
            <button
              className="pl__ratebtn"
              onClick={() => isRatePage
                ? navigate(location.state?.from || '/parent/dashboard')
                : navigate('/parent/rate', { state: { from: pathname } })}
              aria-pressed={isRatePage}
              aria-label={isRatePage ? 'Close rating form' : 'Open rating form'}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--yellow)" stroke="var(--yellow)" strokeWidth="1.5">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
              </svg>
              {isRatePage ? 'Close' : 'Rate'}
            </button>
            <ParentNotifications />
          </div>
        </header>

        <Outlet />
      </div>
      {logoutDialogOpen && (
        <LogoutConfirmation
          onCancel={() => setLogoutDialogOpen(false)}
          onConfirm={confirmLogout}
        />
      )}
      {profileOpen && (
        <AccountProfileDialog
          user={user}
          role="parent"
          onClose={() => setProfileOpen(false)}
          onUpdated={setUser}
        />
      )}
    </div>
  );
}