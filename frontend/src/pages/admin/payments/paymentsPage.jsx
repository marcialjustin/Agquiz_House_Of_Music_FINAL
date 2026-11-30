import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../services/api.js';
import './paymentsPage.css';

const peso = n => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = iso => iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const today = () => new Date().toLocaleDateString('en-CA');
const PAGE_SIZE = 6;

function Pagination({ total, page, onPage }) {
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  return (
    <div className="bp__pagination">
      <span className="bp__paginfo">
        {total === 0 ? 'No records' : `Page ${page} of ${totalPages}`}
      </span>
      <div className="bp__pagbtns">
        <button type="button" className="bp__pagbtn" aria-label="Previous page"
          disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
        <button type="button" className="bp__pagbtn" aria-label="Next page"
          disabled={page >= totalPages} onClick={() => onPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

function DivisionOverlay({ payment, shares, previewShares, error, flash, busy, onClose, onConfirm }) {
  const displayedShares = shares || previewShares(payment);

  return (
    <div className="bp__overlay" onClick={busy ? undefined : onClose}>
      <section
        className="bp__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bp-division-title"
        onClick={event => event.stopPropagation()}>
        <div className="bp__dialoghead">
          <div>
            <div className="bp__eyebrow">Payment Division</div>
            <h2 id="bp-division-title">Division Summary</h2>
          </div>
          <button type="button" className="bp__close" onClick={onClose} disabled={busy} aria-label="Close division summary">×</button>
        </div>

        {error && <p className="bp__alert" role="alert">{error}</p>}
        {flash && <p className="bp__flash app-toast" role="status" aria-live="polite">{flash}</p>}

        <div className="bp__dialogmeta">
          <div>
            <span>Booking</span>
            <b>{payment.forName}</b>
          </div>
          <div>
            <span>Lesson</span>
            <b>{fmtDate(payment.bookingDate)} · {payment.bookingStart}</b>
          </div>
          <div className="bp__dialogamount">
            <span>Amount received</span>
            <b>{peso(payment.amount)}</b>
          </div>
        </div>

        <div className="bp__shares">
          {displayedShares.map((share, index) => (
            <div key={share.coachId || share.name || index} className="bp__share">
              <span>{share.name}</span>
              <b className="bp__shareamount">{peso(share.amount)}</b>
            </div>
          ))}
          {displayedShares.length === 0 && <p className="bp__empty">No band coaches are configured.</p>}
        </div>

        <div className="bp__sharetotal">
          <span>Total to divide</span>
          <b>{peso(payment.amount)}</b>
        </div>
        <p className="bp__panelnote">Shares use exact centavos. Any leftover centavo goes to the first band member.</p>

        <div className="bp__dialogactions">
          <button type="button" className="bp__btn" onClick={onClose} disabled={busy}>
            {payment.divided ? 'Close' : 'Cancel'}
          </button>
          {!payment.divided && (
            <button type="button" className="bp__btn bp__btn--p" onClick={onConfirm} disabled={busy || !displayedShares.length}>
              {busy ? 'Dividing…' : 'Confirm division'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export default function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [unpaidBookings, setUnpaidBookings] = useState([]);
  const [bandCoaches, setBandCoaches] = useState([]);
  const [form, setForm] = useState({ bandBookingId: '', amount: '', receivedAt: today() });
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const [shares, setShares] = useState(null);
  const [dividing, setDividing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [recordFormOpen, setRecordFormOpen] = useState(false);

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get('/admin/payments'),
      api.get('/admin/coaches')
    ])
      .then(([d, c]) => {
        setPayments(d.payments);
        setUnpaidBookings(d.unpaidBookings);
        // Only active, registered band coaches
        setBandCoaches((c.coaches || []).filter(coach => coach.status === 'active' && coach.inBand));
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!flash) return undefined;
    const timeoutId = window.setTimeout(() => setFlash(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [flash]);

  const previewShares = payment => {
    if (!payment || bandCoaches.length === 0) return [];
    const coaches = bandCoaches;
    const totalCents = Math.round(payment.amount * 100);
    const count = coaches.length;
    const base = Math.floor(totalCents / count);
    const remainder = totalCents % count;
    return coaches.map((c, i) => ({
      name: c.name,
      amount: (base + (i === 0 ? remainder : 0)) / 100
    }));
  };

  const record = async () => {
    setError(''); setFlash('');
    if (!form.bandBookingId) return setError('Choose a band booking.');
    if (!form.amount || Number(form.amount) <= 0) return setError('Enter a positive amount.');
    if (!form.receivedAt) return setError('Choose a date received.');
    setBusy(true);
    try {
      await api.post('/admin/payments', {
        bandBookingId: Number(form.bandBookingId),
        amount: Number(form.amount),
        receivedAt: form.receivedAt
      });
      setFlash('Payment recorded.');
      setForm({ bandBookingId: '', amount: '', receivedAt: today() });
      setPage(1);
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const confirmDivide = async () => {
    if (!selected) return;
    setDividing(true); setError(''); setFlash('');
    try {
      const res = await api.post(`/admin/payments/${selected.id}/divide`);
      setShares(res.shares);
      setFlash('Payment divided between band members.');
      load();
      setSelected(prev => ({ ...prev, divided: true }));
    } catch (e) { setError(e.message); } finally { setDividing(false); }
  };

  const openDivision = p => {
    setError('');
    setFlash('');
    setSelected(p);
    setShares(null);
  };

  const closeDivision = () => {
    if (dividing) return;
    setSelected(null);
    setShares(null);
    setError('');
    setFlash('');
  };

  const totalPages = Math.ceil(payments.length / PAGE_SIZE) || 1;
  const currentPage = Math.min(page, totalPages);
  const pagedPayments = payments.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="bp">
      <div className="bp__head">
        <div>
          <div className="bp__eyebrow">Payments</div>
          <h1>Band Payments</h1>
          <p className="bp__sub">Record cash collected for band lessons and divide it between coaches.</p>
        </div>
      </div>

      {error && !selected && <p className="bp__alert" role="alert">{error}</p>}
      {flash && !selected && <p className="bp__flash app-toast" role="status" aria-live="polite">{flash}</p>}

      <div className="bp__layout">
        <section className="bp__card bp__form">
          <h2 className="bp__formheading">
            <button
              type="button"
              className="bp__formtoggle"
              aria-expanded={recordFormOpen}
              aria-controls="bp-record-payment-form"
              onClick={() => setRecordFormOpen(open => !open)}>
              <span>Record a Payment</span>
              <span className="bp__formtoggleicon" aria-hidden="true">{recordFormOpen ? '−' : '+'}</span>
            </button>
          </h2>
          <div id="bp-record-payment-form" className="bp__formbody" hidden={!recordFormOpen}>
            <label>Band booking
              <select value={form.bandBookingId} onChange={set('bandBookingId')}>
                <option value="">— Choose an approved booking —</option>
                {unpaidBookings.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.date_label} · {b.for_name} · Band lesson
                  </option>
                ))}
              </select>
            </label>
            {unpaidBookings.length === 0 && !loading && (
              <p className="bp__hint">No approved bookings without a payment yet.</p>
            )}
            <div className="bp__formrow">
              <label>Amount received (₱)
                <input type="number" min="1" step="0.01" value={form.amount} onChange={set('amount')} placeholder="0.00" />
              </label>
              <label>Date received
                <input type="date" value={form.receivedAt} onChange={set('receivedAt')} max={today()} />
              </label>
            </div>
            <div className="bp__formacts">
              <button className="bp__btn bp__btn--p" onClick={record} disabled={busy}>
                {busy ? 'Saving…' : 'Record payment'}
              </button>
            </div>
          </div>
        </section>

        <div className="bp__paymentlist">
          <section className="bp__card bp__table">
            <h2 className="bp__tabletitle">All Payments</h2>
            <div className="bp__row bp__row--head">
              <span>Date</span><span>Booking</span><span>Amount</span><span>Status</span><span>Action</span>
            </div>
            <div className="bp__tablebody">
              {loading && <div className="bp__empty">Loading…</div>}
              {!loading && payments.length === 0 && <div className="bp__empty">No payments recorded yet.</div>}
              {!loading && pagedPayments.map((p, index) => (
                <div key={p.id} className={`bp__row ${index === pagedPayments.length - 1 ? 'bp__row--last' : ''}`}>
                  <span>{fmtDate(p.receivedAt)}</span>
                  <div>
                    <b>{p.forName}</b>
                    <small>{fmtDate(p.bookingDate)} · {p.bookingStart}</small>
                  </div>
                  <span className="bp__amount">{peso(p.amount)}</span>
                  <span>
                    {p.divided
                      ? <span className="bp__badge bp__badge--green">Divided</span>
                      : <span className="bp__badge bp__badge--amber">Not divided</span>}
                  </span>
                  <span>
                    {!p.divided && (
                      <button
                        type="button"
                        className="bp__btn bp__btn--divide"
                        onClick={() => openDivision(p)}
                        disabled={!bandCoaches.length}
                        title={!bandCoaches.length ? 'Add band coaches before dividing payments.' : ''}>
                        Divide
                      </button>
                    )}
                    {p.divided && <span className="bp__muted">—</span>}
                  </span>
                </div>
              ))}
              {Array.from(
                { length: Math.max(0, PAGE_SIZE - (loading ? 0 : pagedPayments.length) - (loading || payments.length === 0 ? 1 : 0)) },
                (_, index) => <div key={`payment-placeholder-${index}`} className="bp__row bp__row--placeholder" aria-hidden="true" />
              )}
            </div>
          </section>
          {!loading && <Pagination total={payments.length} page={currentPage} onPage={setPage} />}
        </div>
      </div>

      {selected && (
        <DivisionOverlay
          payment={selected}
          shares={shares}
          previewShares={previewShares}
          error={error}
          flash={flash}
          busy={dividing}
          onClose={closeDivision}
          onConfirm={confirmDivide}
        />
      )}
    </div>
  );
}