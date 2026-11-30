import { useEffect, useState } from 'react';
import { api } from '../../../services/api.js';
import Staff from '../../student/Staff.jsx';
import '../../student/staff.css';
import './parentPayments.css';

const PAGE_SIZE = 5;
const peso = n => `₱${Number(n).toLocaleString('en-PH')}`;
const CHILD_COLORS = ['#f87171','#fb923c','#facc15','#4ade80','#60a5fa','#c084fc','#f472b6'];
const childColor = name => CHILD_COLORS[(name?.charCodeAt(0)||0) % CHILD_COLORS.length];
const initials = name => name?.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase() || '?';

function Pagination({ total, page, onPage }) {
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  return (
    <div className="ppay__pagination">
      <span className="ppay__paginfo">Page {page} of {totalPages}</span>
      <div className="ppay__pagbtns">
        <button aria-label="Previous page" className="ppay__pagbtn" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
        <button aria-label="Next page" className="ppay__pagbtn" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

export default function ParentPayments() {
  const [data, setData]     = useState(null);
  const [filter, setFilter] = useState('all');
  const [error, setError]   = useState('');
  const [page, setPage]     = useState(1);

  useEffect(() => {
    api.get('/parent/payments')
      .then(setData)
      .catch(e => setError(e.message));
  }, []);

  if (error) return <div className="ppay"><p className="ppay__alert">{error}</p></div>;
  if (!data)  return <div className="ppay"><p className="ppay__muted">Loading…</p></div>;

  const { payments, stats } = data;
  const unpaidCount = payments.filter(p => p.paymentStatus === 'unpaid').length;
  const filtered = filter === 'all' ? payments : payments.filter(p => p.paymentStatus === filter);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE) || 1;
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="ppay">
      <h1>Payments</h1>
      <p className="ppay__sub">Track your family’s payments, one lesson at a time.</p>
      <Staff />

      {/* Stats */}
      <div className="ppay__stats">
        <div className="ppay__stat">
          <div className="ppay__statlabel">Owed now</div>
          <div className="ppay__statval">{peso(stats.owed)}</div>
          <div className="ppay__stathint">
            {stats.owed > 0 ? `${unpaidCount} lesson${unpaidCount !== 1 ? 's' : ''} already done, not paid` : 'All paid up ✓'}
          </div>
        </div>
        <div className="ppay__stat">
          <div className="ppay__statlabel">Paid so far</div>
          <div className="ppay__statval">{peso(stats.paid)}</div>
          <div className="ppay__stathint">{payments.filter(p => p.paymentStatus === 'paid').length} sessions</div>
        </div>
        <div className="ppay__stat">
          <div className="ppay__statlabel">Due on upcoming lessons</div>
          <div className="ppay__statval">{peso(stats.upcoming)}</div>
          <div className="ppay__stathint">Pay on the day</div>
        </div>
      </div>

      <div>
          <div className="ppay__section">
            <div className="ppay__sectiontitle">Session Payment History</div>

            {/* Filters */}
            <div className="ppay__filters">
              {['all', 'unpaid', 'paid'].map(f => (
                <button key={f} className={`ppay__filter ${filter === f ? 'on' : ''}`} onClick={() => { setFilter(f); setPage(1); }}>
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>

            {/* Table */}
            <div className="ppay__table">
              <div className="ppay__thead">
                <span aria-hidden="true" />
                <span>Lesson / Schedule</span><span>Amount</span><span>Status</span>
              </div>
              {filtered.length === 0 && (
                <p className="ppay__empty">No {filter === 'all' ? '' : filter} payments.</p>
              )}
              {paged.map(p => (
                <div key={p.id} className="ppay__row">
                  {/* Child avatar */}
                  <div className="ppay__avatar" style={{ background: childColor(p.studentName) }}>
                    {initials(p.studentName)}
                  </div>
                  {/* Lesson info */}
                  <div>
                    <b>{p.studentName} · {p.instruments?.[0] || 'Drum'} Lesson</b>
                    <small>{[p.dateLabel, p.timeLabel, p.coachName ? `pay to ${p.coachName}` : ''].filter(Boolean).join(' · ')}</small>
                  </div>
                  {/* Amount */}
                  <span className="ppay__amount">{peso(p.amount)}</span>
                  {/* Status badge */}
                  <span className={`ppay__badge ppay__badge--${p.paymentStatus}`}>
                    {p.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                  </span>
                </div>
              ))}
              {Array.from(
                { length: filtered.length === 0 ? 0 : Math.max(0, PAGE_SIZE - paged.length) },
                (_, index) => <div key={`payment-placeholder-${index}`} className="ppay__row ppay__row--placeholder" aria-hidden="true" />
              )}
            </div>

            <Pagination total={filtered.length} page={currentPage} onPage={setPage} />
          </div>
      </div>
    </div>
  );
}