import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './AdminNotifications.css';

export default function AdminNotifications({ alerts }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef(null);

  // Close on outside click
  useEffect(() => {
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Fetch when opened
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    api.get('/admin/overview')
      .then(d => {
        const notifs = [];
        // Band booking requests
        if (d.bandRequests > 0) {
          notifs.push({ id: 'band', type: 'booking', text: `${d.bandRequests} band booking request${d.bandRequests > 1 ? 's' : ''} waiting for approval`, link: '/admin/band-bookings?tab=pending' });
        }
        // Attention items
        d.attention?.forEach(a => {
          notifs.push({ id: a.id, type: 'attention', text: a.title, sub: a.detail, link: a.actions?.[0]?.to });
        });
        // Payments not divided
        if (d.payments?.total > 0) {
          notifs.push({ id: 'pay', type: 'payment', text: 'Check band payments for undivided amounts', link: '/admin/payments' });
        }
        if (notifs.length === 0) notifs.push({ id: 'none', type: 'empty', text: 'All caught up! Nothing needs attention.' });
        setItems(notifs);
      })
      .catch(() => setItems([{ id: 'err', type: 'empty', text: 'Could not load notifications.' }]))
      .finally(() => setLoading(false));
  }, [open]);

  const ICONS = {
    booking: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
    attention: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>,
    payment: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>,
    empty: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>,
  };

  return (
    <div className="an__wrap" ref={ref}>
      <button
        className="an__bell"
        aria-label={alerts ? `${alerts} notifications` : 'Notifications'}
        onClick={() => setOpen(o => !o)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1c2456" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21h4"/>
        </svg>
        {alerts > 0 && <span className="an__dot" />}
      </button>

      {open && (
        <div className="an__panel">
          <div className="an__panelhead">
            <b>Notifications</b>
            {alerts > 0 && <span className="an__count">{alerts}</span>}
          </div>
          {loading && <div className="an__loading">Loading…</div>}
          {!loading && items.map(item => (
            <div
              key={item.id}
              className={`an__item an__item--${item.type}`}
              onClick={() => { if (item.link) { setOpen(false); navigate(item.link); } }}
              style={{ cursor: item.link ? 'pointer' : 'default' }}
            >
              <span className="an__itemicon">{ICONS[item.type]}</span>
              <div>
                <div className="an__itemtext">{item.text}</div>
                {item.sub && <div className="an__itemsub">{item.sub}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}