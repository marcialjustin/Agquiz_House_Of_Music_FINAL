import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getSession, logout } from '../../services/auth.js';
import LogoutConfirmation from '../../components/LogoutConfirmation.jsx';
import AdminNotifications from './notifications/AdminNotifications.jsx';
import './adminlayout.css';

const NAV = [
  {
    to: 'overview', label: 'Overview',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
  },
  {
    to: 'band-bookings', label: 'Band Bookings',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
  },
  {
    to: 'schedules', label: 'Coach Schedules',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
  },
  {
    to: 'payments', label: 'Payments',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
  },
  {
    to: 'analytics', label: 'Analytics',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
  },
  { divider: true },
  {
    to: 'coaches', label: 'Coaches',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
  },
  {
    to: 'people', label: 'Parents & Students',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
  },
];

const todayLabel = new Date().toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export default function AdminLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [alerts, setAlerts] = useState(0);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const user = getSession()?.user;
  const initials = (user?.name || 'AD').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const activeNav = NAV.filter(n => !n.divider).find(n => pathname.startsWith(`/admin/${n.to}`));
  const title = activeNav?.label || 'Overview';
  const confirmLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="adm">
      <aside className="adm__side">
        {/* Brand */}
        <div className="adm__brand">
          <img src="/images/RemDrumStudiologo.png" alt="" className="adm__brandimg" onError={e => { e.currentTarget.hidden = true; }} />
          <span className="adm__brandname">
            <span className="adm__rem">Rem</span><span className="adm__drum">Drum</span><span className="adm__studio">Studio</span>
          </span>
        </div>

        <div className="adm__label">ADMIN WORKSPACE</div>

        {/* Nav */}
        <nav aria-label="Admin navigation">
          {NAV.map((item, i) =>
            item.divider
              ? <div key={i} className="adm__divider" />
              : (
                <NavLink key={item.to} to={`/admin/${item.to}`} className={({ isActive }) => `adm__link ${isActive ? 'on' : ''}`}>
                  {item.icon}{item.label}
                </NavLink>
              )
          )}
        </nav>

        {/* User */}
        <div className="adm__user">
          <div className="adm__who">
            <span className="adm__avatar">{initials}</span>
            <span>
              <b>{user?.name || 'Admin'}</b>
              <small>Administrator</small>
            </span>
          </div>
          <button type="button" className="adm__logout" onClick={() => setLogoutDialogOpen(true)} aria-haspopup="dialog" aria-expanded={logoutDialogOpen}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{marginRight:6,verticalAlign:'middle'}}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            Log out
          </button>
        </div>
      </aside>

      <div className="adm__main">
        {/* Top bar */}
        <header className="adm__top">
          <div className="adm__topleft">
            <span className="adm__title">{title}</span>
            <span className="adm__topdate">{todayLabel}</span>
          </div>
          <div className="adm__topright">
            <span className="adm__topuser">Signed in as <b>{user?.name || 'Admin'}</b></span>
            <AdminNotifications alerts={alerts} />
          </div>
        </header>

        <main className="adm__content">
          <Outlet context={{ setAlerts }} />
        </main>
      </div>
      {logoutDialogOpen && (
        <LogoutConfirmation
          onCancel={() => setLogoutDialogOpen(false)}
          onConfirm={confirmLogout}
        />
      )}
    </div>
  );
}