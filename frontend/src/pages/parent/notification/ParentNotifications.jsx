import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './ParentNotifications.css';

export default function ParentNotifications() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef(null);

  const load = useCallback(() => api.get('/parent/notifications')
    .then(data => setNotifications(data.notifications || []))
    .catch(() => setNotifications([{
      id: 'error',
      type: 'empty',
      text: 'Could not load notifications.'
    }])), []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const handleOutsideClick = event => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const bellCount = notifications.filter(item => item.type !== 'empty').length;
  const toggle = () => {
    if (!open) {
      setLoading(true);
      load().finally(() => setLoading(false));
    }
    setOpen(value => !value);
  };

  return (
    <div className="pn__wrap" ref={ref}>
      <button
        className="pn__bell"
        aria-label={bellCount ? `${bellCount} notifications` : 'Notifications'}
        aria-expanded={open}
        onClick={toggle}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#1c2456" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10 21h4" />
        </svg>
        {bellCount > 0 && <span className="pn__dot" />}
      </button>

      {open && (
        <div className="pn__panel">
          <div className="pn__panelhead">
            <b>Notifications</b>
            {bellCount > 0 && <span className="pn__count">{bellCount}</span>}
          </div>
          {loading && <div className="pn__loading">Loading…</div>}
          {!loading && notifications.map(item => (
            <button
              key={item.id}
              className={`pn__item pn__item--${item.type}`}
              onClick={() => {
                if (!item.link) return;
                setOpen(false);
                navigate(item.link);
              }}
            >
              <span className="pn__icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {item.type === 'lesson'
                    ? <><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></>
                    : <><polyline points="20 6 9 17 4 12" /></>}
                </svg>
              </span>
              <span className="pn__copy">
                <span className="pn__text">{item.text}</span>
                {item.sub && <span className="pn__sub">{item.sub}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}