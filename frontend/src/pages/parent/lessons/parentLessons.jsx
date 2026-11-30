import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api.js';
import Staff from '../../student/Staff.jsx';
import '../../student/staff.css';
import '../parent.css';
import './parentLessons.css';

const PAGE_SIZE = 5;
const CHILD_COLORS = ['#f87171','#fb923c','#facc15','#4ade80','#60a5fa','#c084fc','#f472b6'];
const childColor = name => CHILD_COLORS[(name?.charCodeAt(0)||0) % CHILD_COLORS.length];
const initials = name => name?.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase() || '?';
const dow = d => new Date(d).toLocaleDateString('en-PH', { weekday: 'short' });

function Pagination({ total, page, onPage }) {
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  return (
    <div className="pl2__pagination">
      <span className="pl2__paginfo">{total === 0 ? 'No records' : `Page ${page} of ${totalPages}`}</span>
      <div className="pl2__pagbtns">
        <button aria-label="Previous page" className="pl2__pagbtn" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
        <button aria-label="Next page" className="pl2__pagbtn" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

function LessonRow({ l, onReschedule, lastWithPlaceholders, notificationTarget }) {
  const [open, setOpen] = useState(notificationTarget);
  const isReschedulePending = !!l.reschedule;
  const isConfirmed = l.status === 'scheduled' && !isReschedulePending;

  const statusLabel = isReschedulePending ? 'Pending'
    : l.status === 'scheduled' ? 'Confirmed'
    : 'Completed';
  const statusClass = isReschedulePending ? 'pending'
    : l.status === 'scheduled' ? 'confirmed'
    : 'completed';
  const payClass = l.paymentStatus === 'paid' ? 'paid' : 'unpaid';

  return (
    <div
      id={`parent-lesson-${l.id}`}
      className={`pl2__rowgroup ${lastWithPlaceholders ? 'pl2__rowgroup--last-content' : ''} ${notificationTarget ? 'pl2__rowgroup--notification-target' : ''}`}>
      <div className="pl2__row" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <div className="pl2__datecell">
          <div className="month">{l.monthAbbr}</div>
          <div className="day">{l.dayNum}</div>
          <div className="dow">{dow(l.startsAt)}</div>
        </div>

        <div className="pl2__avatar" style={{ background: childColor(l.studentName) }}>
          {initials(l.studentName)}
        </div>

        <div className="pl2__info">
          <b>{l.lessonType === 'band' ? `${l.studentName} · Studio Band` : `${l.studentName} · ${l.instruments?.[0] || 'Drum'} Lesson`}</b>
          <small>{l.timeLabel} · Coach: {l.coachName}</small>
          {isReschedulePending && (
            <small className="pl2__infopending">Reschedule requested · waiting for coach</small>
          )}
        </div>

        <span className={`pl2__badge pl2__badge--${payClass}`}>
          {l.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
        </span>

        {isConfirmed && l.lessonType !== 'band' ? (
          <button
            className="pl2__reschedulebtn"
            onClick={event => {
              event.stopPropagation();
              onReschedule(l);
            }}
            disabled={!l.canReschedule}
            title={!l.canReschedule ? 'Rescheduling is unavailable within 24 hours of the lesson.' : ''}>
            Reschedule
          </button>
        ) : isConfirmed ? (
          <span className="pl2__badge pl2__badge--confirmed">Contact studio</span>
        ) : (
          <span className={`pl2__badge pl2__badge--${statusClass}`}>{statusLabel}</span>
        )}
      </div>

      {open && (
        <div className="pl2__detail">
          <b className="pl2__detailtitle">Lesson details</b>
          <div className="pl2__detailitem">
            <span>Child</span>
            <b>{l.studentName}</b>
          </div>
          <div className="pl2__detailitem">
            <span>{l.lessonType === 'band' ? 'Session' : 'Lesson'}</span>
            <b>{l.lessonType === 'band' ? 'Studio Band' : `${l.instruments?.[0] || 'Drum'} Lesson`}</b>
          </div>
          <div className="pl2__detailitem"><span>When</span><b>{l.dateLong} · {l.timeLabel}</b></div>
          <div className="pl2__detailitem"><span>Coach</span><b>{l.coachName}</b></div>
          <div className="pl2__detailitem"><span>Fee</span><b>₱ {l.amount}</b></div>
          {isReschedulePending && l.reschedule?.newDateLabel && (
            <div className="pl2__detailitem">
              <span>Requested time</span>
              <b>{l.reschedule.newDateLabel} · {l.reschedule.newTimeLabel}</b>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ParentLessons() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusLessonId = searchParams.get('lessonId') || '';
  const focusBandBookingId = searchParams.get('bandBookingId') || '';
  const focusRowId = focusBandBookingId ? `band-${focusBandBookingId}` : focusLessonId;
  const [data, setData]           = useState(null);
  const [tab, setTab]             = useState('all');
  const [page, setPage]           = useState(1);
  const [error, setError]         = useState('');
  const [flash, setFlash]         = useState('');

  const load = useCallback(() => api.get('/parent/lessons').then(nextData => {
    setData(nextData);
    if (!focusRowId) return;

    const upcomingIndex = nextData.upcoming.findIndex(lesson => String(lesson.id) === focusRowId);
    if (upcomingIndex >= 0) {
      setTab('upcoming');
      setPage(Math.floor(upcomingIndex / PAGE_SIZE) + 1);
      return;
    }

    const completedIndex = nextData.completed.findIndex(lesson => String(lesson.id) === focusRowId);
    if (completedIndex >= 0) {
      setTab('completed');
      setPage(Math.floor(completedIndex / PAGE_SIZE) + 1);
    }
  }).catch(e => setError(e.message)), [focusRowId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!data || !focusRowId) return;
    window.requestAnimationFrame(() => {
      document.getElementById(`parent-lesson-${focusRowId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [data, tab, page, focusRowId]);

  if (error) return <div className="pp"><p className="pp__alert">{error}</p></div>;
  if (!data)  return <div className="pp"><p className="pp__muted">Loading…</p></div>;

  const { upcoming, completed } = data;
  const pending = upcoming.filter(l => !!l.reschedule);

  const TABS = [
    { key: 'all',       label: 'All',             count: upcoming.length + completed.length },
    { key: 'upcoming',  label: 'Upcoming',         count: upcoming.length },
    { key: 'pending',   label: 'Pending',          count: pending.length },
    { key: 'completed', label: 'Completed',        count: completed.length },
  ];

  const rows = tab === 'all'       ? [...upcoming, ...completed]
             : tab === 'upcoming'  ? upcoming
             : tab === 'pending'   ? pending
             :                      completed;
  const totalPages = Math.ceil(rows.length / PAGE_SIZE) || 1;
  const currentPage = Math.min(page, totalPages);
  const pagedRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="pp">
      <h1>My Lessons</h1>
      <p className="pp__sub">View your children's upcoming lessons, requests, and history.</p>
      <Staff />

      {flash && <p className="pl2__flash app-toast" role="status" aria-live="polite">{flash}</p>}

      <div className="pl2__tabs">
        {TABS.map(t => (
          <button key={t.key} className={`pl2__tab ${tab === t.key ? 'on' : ''}`} onClick={() => { setTab(t.key); setPage(1); }}>
            {t.label}
            {t.count > 0 && <span className="pl2__tabcount">· {t.count}</span>}
          </button>
        ))}
      </div>

      <div className="pl2__section">
        <div className="pl2__sectiontitle">
          {tab === 'all'       ? 'All Lessons'
         : tab === 'upcoming'  ? 'Upcoming Lessons'
         : tab === 'pending'   ? 'Pending Reschedule Requests'
         :                      'Completed Lessons'}
        </div>

        <div className="pl2__table">
          <div className="pl2__thead">
            <span>Date</span>
            <span />
            <span>Lesson / Schedule</span>
            <span>Payment</span>
            <span>Status</span>
          </div>

          {rows.length === 0 && (
            <p className="pl2__empty">
              {tab === 'pending' ? 'No pending reschedule requests.' : `No ${tab} lessons yet.`}
            </p>
          )}

          {pagedRows.map((l, index) => (
            <LessonRow
              key={l.id}
              l={l}
              onReschedule={lesson => navigate(`/parent/lessons/${lesson.id}/reschedule`)}
              lastWithPlaceholders={index === pagedRows.length - 1 && pagedRows.length < PAGE_SIZE}
              notificationTarget={String(l.id) === focusRowId}
            />
          ))}
          {Array.from(
            { length: Math.max(0, PAGE_SIZE - pagedRows.length - (rows.length === 0 ? 1 : 0)) },
            (_, index) => <div key={`lesson-placeholder-${index}`} className="pl2__row pl2__row--placeholder" aria-hidden="true" />
          )}
        </div>
        <Pagination total={rows.length} page={currentPage} onPage={setPage} />
      </div>
    </div>
  );
}