import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getSession, logout } from '../../services/auth.js';
import LogoutConfirmation from '../../components/LogoutConfirmation.jsx';
import AccountProfileDialog from '../../components/AccountProfileDialog.jsx';
import StudentNotifications from './notifications/StudentNotifications.jsx';
import './studentLayout.css';

const NAV = [
  { to: '/student/dashboard', label: 'Home', icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
  )},
  { to: '/student/book', label: 'Book a Session', icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="12" y1="14" x2="12" y2="18"/><line x1="10" y1="16" x2="14" y2="16"/></svg>
  )},
  { to: '/student/lessons', label: 'My Lessons', icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
  )},
  { to: '/student/payments', label: 'Payments', icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
  )},
];

export default function StudentLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [user, setUser] = useState(() => getSession()?.user);
  const name = user?.name || 'Student';
  const initials = name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

  const PAGE_LABELS = {
    '/student/dashboard': 'Home',
    '/student/book':      'Book a Session',
    '/student/lessons':   'My Lessons',
    '/student/payments':  'Payments',
    '/student/rate':      'Rate your Coach',
  };
  const pageLabel = Object.entries(PAGE_LABELS).find(([path]) => pathname.startsWith(path))?.[1] || 'Student';
  const todayLabel = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const confirmLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="sl">
      <aside className="sl__side">
        <div className="sl__brand">
          <img src="/images/RemDrumStudiologo.png" alt="" className="sl__brandimg" onError={e => { e.currentTarget.hidden = true; }} />
          <span className="sl__brandname">
            <span className="sl__rem">Rem</span><span className="sl__drum">Drum</span><span className="sl__studio">Studio</span>
          </span>
        </div>
        <div className="sl__label">STUDENT WORKSPACE</div>
        <nav className="sl__nav">
          {NAV.map(({ to, label, icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `sl__link ${isActive ? 'on' : ''}`}>
              <span className="sl__icon">{icon}</span>{label}
            </NavLink>
          ))}
        </nav>
        <div className="sl__user">
          <button type="button" className="sl__profile" onClick={() => setProfileOpen(true)} aria-haspopup="dialog">
            <span className="sl__avatar">{initials}</span>
            <span className="sl__userinfo">
              <b>{name}</b>
              <small>Student Account</small>
            </span>
          </button>
          <button type="button" className="sl__logout" onClick={() => setLogoutDialogOpen(true)} aria-haspopup="dialog" aria-expanded={logoutDialogOpen}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Log out
          </button>
        </div>
      </aside>
      <div className="sl__main">
        <header className="sl__topbar">
          <div className="sl__topinfo">
            <span className="sl__toppage">{pageLabel}</span>
            <span className="sl__topdate">{todayLabel}</span>
          </div>
          <div className="sl__topactions">
            <StudentNotifications />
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
          role="student"
          onClose={() => setProfileOpen(false)}
          onUpdated={setUser}
        />
      )}
    </div>
  );
}