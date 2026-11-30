import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './bandbooking.css';

const REASONS = ['A band member is booked', 'Studio is closed', 'Outside lesson hours'];
const HOURS   = Array.from({ length: 10 }, (_, index) => `${String(index + 7).padStart(2, '0')}:00`);
const END_HOURS = Array.from({ length: 11 }, (_, index) => `${String(index + 7).padStart(2, '0')}:00`);
const hourEnd = s => `${String(Number(s.slice(0,2))+1).padStart(2,'0')}:00`;
const timeMinutes = time => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};
const timeAfterDuration = (start, duration) => {
  const minutes = timeMinutes(start) + duration;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};
const fmtDate = d => new Date(`${d}T12:00:00`).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'});
const fmtTime = (s,e) => `${s} – ${e}`;
const manilaNow = () => Object.fromEntries(
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value])
);
const today = () => {
  const now = manilaNow();
  return `${now.year}-${now.month}-${now.day}`;
};
const isPastStart = (date, start) => {
  const now = manilaNow();
  return date === today() && start <= `${now.hour}:${now.minute}`;
};
const isAtLeastHoursAhead = (date, start, hoursAhead) => {
  if (!date || !start) return false;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = start.split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour - 8, minute) - Date.now() >= hoursAhead * 60 * 60 * 1000;
};
const initials = n => (n||'').split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
const fmtMonth = d => new Date(`${d}T12:00:00`).toLocaleDateString('en-PH',{month:'short'}).toUpperCase();
const fmtDay   = d => new Date(`${d}T12:00:00`).getDate();
const fmtDow   = d => new Date(`${d}T12:00:00`).toLocaleDateString('en-PH',{weekday:'short'}).toUpperCase();
const AVATAR_COLORS = ['#dbeafe','#d1fae5','#ede9fe','#fce7f3','#fef3c7'];
const avatarColor = name => AVATAR_COLORS[(name?.charCodeAt(0)||0) % AVATAR_COLORS.length];

function Avatar({ name }) {
  return <span className="bb__avatar" style={{ background: avatarColor(name) }}>{initials(name)}</span>;
}

/* ═══════════════════════════════════════════════════
   ADD REQUEST FORM
═══════════════════════════════════════════════════ */
function AddRequest({ onBack }) {
  const [params] = useSearchParams();
  const requestedDate = params.get('date') || '';
  const prefillDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && requestedDate >= today()
    ? requestedDate
    : '';
  const prefillStart = params.get('start') || '';
  const prefillEnd = params.get('end') || '';

  const [people, setPeople]                     = useState([]);
  const [children, setChildren]                 = useState([]);
  const [childrenLoading, setChildrenLoading]   = useState(false);
  const [form, setForm] = useState({
    requestedBy: '', forName: '', date: prefillDate, start: prefillStart, end: prefillEnd, note: ''
  });
  const [availabilityCheck, setAvailabilityCheck] = useState(null);
  const checkKey = `${form.date}:${form.start}:${form.end}`;
  const canCheckAvailability = Boolean(
    form.date &&
    form.start &&
    form.end &&
    timeMinutes(form.end) > timeMinutes(form.start) &&
    isAtLeastHoursAhead(form.date, form.start, 48)
  );
  const currentCheck = availabilityCheck?.key === checkKey ? availabilityCheck.result : null;
  const availabilityCheckError = availabilityCheck?.key === checkKey ? availabilityCheck.error : '';
  const checking = Boolean(canCheckAvailability && availabilityCheck?.key !== checkKey);
  const [error, setError]       = useState('');
  const [flash, setFlash]       = useState('');
  const [busy, setBusy]         = useState(false);

  useEffect(() => {
    api.get('/admin/band-bookings/people')
      .then(r => setPeople(r.people))
      .catch(e => setError(e.message));
  }, []);

  useEffect(() => {
    if (!canCheckAvailability) return;
    const requestKey = `${form.date}:${form.start}:${form.end}`;
    let active = true;
    api.get(`/admin/band-bookings/check?date=${form.date}&start=${form.start}&end=${form.end}`)
      .then(result => {
        if (active) setAvailabilityCheck({ key: requestKey, result, error: '' });
      })
      .catch(error => {
        if (active) {
          setAvailabilityCheck({
            key: requestKey,
            result: null,
            error: error.message || 'Could not check coach availability.'
          });
        }
      });
    return () => { active = false; };
  }, [form.date, form.start, form.end, canCheckAvailability]);

  const pickRequester = async e => {
    const id = e.target.value;
    const person = people.find(x => String(x.id) === id);
    if (!id) {
      setForm(f => ({ ...f, requestedBy: '', forName: '' }));
      setChildren([]);
      return;
    }
    if (person?.role === 'student') {
      setForm(f => ({ ...f, requestedBy: id, forName: person.name }));
      setChildren([]);
    } else if (person?.role === 'parent') {
      setForm(f => ({ ...f, requestedBy: id, forName: '' }));
      setChildren([]);
      setChildrenLoading(true);
      try {
        const r = await api.get(`/admin/people/${id}/children`);
        setChildren(r.children || []);
      } catch { setChildren([]); }
      finally { setChildrenLoading(false); }
    }
  };

  const selectedPerson = people.find(x => String(x.id) === form.requestedBy);
  const isStudent = selectedPerson?.role === 'student';
  const isParent  = selectedPerson?.role === 'parent';

  const toAmPm = time => {
    const [hr, minute] = time.split(':').map(Number);
    const ap = hr < 12 ? 'AM' : 'PM';
    const d  = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr;
    return `${d}:${String(minute).padStart(2, '0')} ${ap}`;
  };

  const availTimeLabel = () => {
    if (!form.date) return '';
    const dateLabel = new Date(`${form.date}T12:00:00`).toLocaleDateString('en-PH',
      { month: 'long', day: 'numeric', year: 'numeric' });
    return `${dateLabel}, ${toAmPm(form.start)} – ${toAmPm(form.end)}`;
  };

  const resetForm = () => {
    setForm({ requestedBy: '', forName: '', date: '', start: '', end: '', note: '' });
    setChildren([]);
    setAvailabilityCheck(null);
    setError('');
  };

  const updateBookingDate = date => {
    if (date && date < today()) return;
    setForm(current => {
      const start = !current.start || isAtLeastHoursAhead(date, current.start, 48)
        ? current.start
        : HOURS.find(hour => isAtLeastHoursAhead(date, hour, 48)) || current.start;
      return {
        ...current,
        date,
        start,
        end: current.end && start && timeMinutes(current.end) <= timeMinutes(start)
          ? hourEnd(start)
          : current.end
      };
    });
  };

  const showFlash = msg => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 5000);
  };

  const save = async () => {
    setError('');
    if (!form.requestedBy) return setError('Select who is requesting.');
    if (!form.forName.trim()) return setError('Select who the lesson is for.');
    if (!form.date) return setError('Choose a date.');
    if (!form.start) return setError('Choose a start time.');
    if (!form.end) return setError('Choose an end time.');
    if (form.date < today()) return setError('Choose a date that is today or later.');
    if (!isAtLeastHoursAhead(form.date, form.start, 48)) {
      return setError('Choose a start time at least 48 hours ahead.');
    }
    if (timeMinutes(form.end) <= timeMinutes(form.start) || timeMinutes(form.end) > 17 * 60) {
      return setError('Choose an end time after the start, no later than 5:00 PM.');
    }
    setBusy(true);
    try {
      await api.post('/admin/band-bookings', {
        requestedBy: Number(form.requestedBy),
        forName: form.forName,
        date: form.date,
        start: form.start,
        end: form.end,
        note: form.note || undefined,
        approve: false
      });
      showFlash('Request sent to the active coaches. It will appear under Waiting for Approval.');
      resetForm();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="bb">
      <div className="bb__head">
        <div>
          <h1>Add a Band Booking</h1>
          <p className="bb__sub">Enter a walk-in request or one that came in by message. Coaches must accept before admin approval; send requests at least 48 hours ahead.</p>
        </div>
        <button className="bb__btn" onClick={onBack}>← Back to bookings</button>
      </div>

      {flash && <p className="bb__flash bb__flash--toast app-toast" role="status" aria-live="polite">{flash}</p>}

      <section className="bb__addcard">
        {prefillDate && (
          <div className="bb__prefillnote">
            Date and time pre-filled from Coach Schedules.
          </div>
        )}

        {/* Row 1: Requested by + Who is the lesson for */}
        <div className="bb__formgrid">
          <div className="bb__fieldblock">
            <label className="bb__fieldlabel">Requested by</label>
            <select className="bb__fieldinput" value={form.requestedBy} onChange={pickRequester}>
              <option value="">Select a parent or student</option>
              <optgroup label="Students">
                {people.filter(p=>p.role==='student').map(p=>
                  <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
              <optgroup label="Parents">
                {people.filter(p=>p.role==='parent').map(p=>
                  <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            </select>
          </div>

          <div className="bb__fieldblock">
            <label className="bb__fieldlabel">Who is the lesson for</label>
            {(!form.requestedBy || isStudent) && (
              <input
                className={`bb__fieldinput ${isStudent ? 'bb__fieldinput--readonly' : ''}`}
                value={isStudent ? form.forName : ''}
                readOnly
                disabled={!form.requestedBy || isStudent}
                placeholder={isStudent ? '' : 'Select a requester first'}
              />
            )}
            {isParent && (
              childrenLoading
                ? <input className="bb__fieldinput bb__fieldinput--readonly" value="Loading children…" readOnly />
                : children.length === 0
                  ? <input className="bb__fieldinput bb__fieldinput--readonly" value="No children enrolled under this parent" readOnly />
                  : <select className="bb__fieldinput" value={form.forName}
                      onChange={e=>setForm(f=>({...f,forName:e.target.value}))}>
                      <option value="">Select a student</option>
                      {children.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}
                    </select>
            )}
          </div>
        </div>

        {/* Row 2: Date + Start time */}
        <div className="bb__formgrid bb__formgrid--bookingtime">
          <div className="bb__fieldblock">
            <label className="bb__fieldlabel">Booking date</label>
            <input type="date" className="bb__fieldinput" min={today()}
              value={form.date} onChange={e=>updateBookingDate(e.target.value)} />
          </div>
          <div className="bb__timepair">
            <div className="bb__fieldblock">
              <label className="bb__fieldlabel">Start time</label>
              <select className="bb__fieldinput" value={form.start}
                onChange={e=>setForm(f=>({
                  ...f,
                  start:e.target.value,
                  end:f.end && timeMinutes(f.end) <= timeMinutes(e.target.value)
                    ? hourEnd(e.target.value)
                    : f.end
                }))}>
                <option value="">Select start time</option>
                {HOURS.map(h=>(
                  <option key={h} value={h} disabled={Boolean(form.date && !isAtLeastHoursAhead(form.date,h,48))}>
                    {toAmPm(h)}
                  </option>
                ))}
              </select>
            </div>
            <div className="bb__fieldblock">
              <label className="bb__fieldlabel">End time</label>
              <select className="bb__fieldinput" value={form.end}
                onChange={e=>setForm(f=>({...f,end:e.target.value}))}>
                <option value="">Select end time</option>
                {END_HOURS.map(end => (
                  <option key={end} value={end} disabled={timeMinutes(end) <= timeMinutes(form.start)}>
                    {toAmPm(end)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Row 3: Note */}
        <div className="bb__fieldblock" style={{marginBottom:20}}>
          <label className="bb__fieldlabel">Note (optional)</label>
          <textarea className="bb__fieldinput bb__fieldinput--textarea" rows={3}
            value={form.note} onChange={e=>setForm(f=>({...f,note:e.target.value}))}
            placeholder="Enter any additional instructions or preferences" />
        </div>

        {/* ── Coach Availability — inside form ── */}
        <div className="bb__availsection">
          <div className="bb__availhead">
            <span className="bb__availtitle">Coach Schedule Check</span>
            {form.date && <span className="bb__availtime">{availTimeLabel()}</span>}
          </div>

          {(!form.date || !form.start || !form.end) && (
            <p className="bb__availhint">Select a date, start time, and end time to check coach availability.</p>
          )}
          {form.date && form.start && form.end && !canCheckAvailability && (
            <p className="bb__availhint">Choose a valid range with at least 48 hours’ notice.</p>
          )}
          {canCheckAvailability && checking && (
            <p className="bb__availhint">Checking availability…</p>
          )}
          {canCheckAvailability && availabilityCheckError && (
            <p className="bb__availerror" role="alert">
              Could not check coach availability: {availabilityCheckError}
            </p>
          )}
          {currentCheck && !checking && (
            currentCheck.noBand ? (
              <p className="bb__availwarn">No band coaches have been set up. Go to Coaches and turn on the Band switch.</p>
            ) : (
              <>
                <div className="bb__coachlist">
                  {currentCheck.members.map(c => {
                    const noConflict = c.free || c.reason === 'No availability uploaded';
                    return (
                      <div key={c.id} className={`bb__coachrow ${noConflict ? 'free' : 'busy'}`}>
                        <span className={`bb__coachdot ${noConflict ? 'free' : 'busy'}`} />
                        <div className="bb__coachinfo">
                          <span className="bb__coachname">{c.name}</span>
                          <span className="bb__coachstatus">
                            {c.reason === 'No availability uploaded'
                              ? 'No solo availability; will be asked to accept'
                              : noConflict ? 'No conflict' : c.reason || 'Unavailable'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {currentCheck.clear ? (
                  <div className="bb__availok">No existing lesson or band booking conflicts. All active coaches will still be asked to accept.</div>
                ) : (
                  <div className="bb__availbusy">
                    An existing lesson or band booking conflicts with this range.
                    {currentCheck.suggestions.length > 0 && (
                      <div className="bb__availsugg">
                        <span className="bb__availsugglabel">Other available times on this day:</span>
                        <div className="bb__chips" style={{marginTop:6}}>
                          {currentCheck.suggestions.map(s => (
                            <button key={s} className="bb__chip" disabled={isPastStart(form.date,s)}
                              onClick={()=>setForm(f=>({...f,start:s}))}>
                              {toAmPm(s)} – {toAmPm(hourEnd(s))}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          )}
          {canCheckAvailability && !checking && !currentCheck && !availabilityCheckError && (
            <p className="bb__availerror" role="alert">Coach availability could not be loaded. Try changing the date or time.</p>
          )}
        </div>

        {error && <p className="bb__alert">{error}</p>}
        {/* Actions */}
        <div className="bb__formacts">
          <button className="bb__btn bb__btn--p" disabled={busy||!canCheckAvailability||!currentCheck?.clear} onClick={save}>
            {busy ? 'Sending…' : 'Send to Coaches'}
          </button>
          <button className="bb__btn" onClick={onBack}>Cancel</button>
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   CONFIRMED BOOKINGS TABLE
═══════════════════════════════════════════════════ */
const PAGE_SIZE = 5;

function Pagination({ total, page, onPage }) {
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  return (
    <div className="bb__pagination">
      <span className="bb__paginfo">
        {total === 0 ? 'No records' : `Showing page ${page} of ${totalPages}`}
      </span>
      <div className="bb__pagbtns">
        <button className="bb__pagbtn" disabled={page <= 1}
          onClick={() => onPage(page - 1)} aria-label="Previous page">‹</button>
        <button className="bb__pagbtn" disabled={page >= totalPages}
          onClick={() => onPage(page + 1)} aria-label="Next page">›</button>
      </div>
    </div>
  );
}

function BookingDetails({ booking, onClose }) {
  return (
    <div className="bb__detailsbackdrop" onClick={onClose}>
      <section
        className="bb__detailsmodal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bb-booking-details-title"
        onClick={event => event.stopPropagation()}>
        <div className="bb__detailshead">
          <div>
            <span className="bb__eyebrow">Confirmed Booking</span>
            <h2 id="bb-booking-details-title">Booking Details</h2>
          </div>
          <button type="button" className="bb__detailsclose" onClick={onClose} aria-label="Close booking details">×</button>
        </div>
        <dl className="bb__detailslist">
          <div><dt>Band / student</dt><dd>{booking.forName}</dd></div>
          <div><dt>Requested by</dt><dd>{booking.requester}</dd></div>
          <div><dt>Date</dt><dd>{fmtDate(booking.date)}</dd></div>
          <div><dt>Schedule</dt><dd>{fmtTime(booking.start, booking.end)}</dd></div>
          <div><dt>Status</dt><dd>{booking.completed ? 'Completed' : 'Confirmed'}</dd></div>
          {booking.note && <div className="bb__detailsnote"><dt>Note</dt><dd>{booking.note}</dd></div>}
        </dl>
        <div className="bb__detailsactions">
          <button type="button" className="bb__btn" onClick={onClose}>Close</button>
        </div>
      </section>
    </div>
  );
}

function ConfirmedTable({ bookings, loading, focusBookingId }) {
  const [viewing, setViewing] = useState(null);
  const focusIndex = bookings?.findIndex(booking => String(booking.id) === focusBookingId) ?? -1;
  const [page, setPage] = useState(() => focusIndex >= 0 ? Math.floor(focusIndex / PAGE_SIZE) + 1 : 1);

  const total = bookings?.length || 0;
  const paged = bookings?.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) || [];

  // If current page becomes empty after a deletion, go back one page
  useEffect(() => {
    if (page > 1 && paged.length === 0) setPage(p => p - 1);
  }, [paged.length, page]);
  useEffect(() => {
    if (!focusBookingId || !paged.some(booking => String(booking.id) === focusBookingId)) return;
    document.getElementById(`admin-band-booking-${focusBookingId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusBookingId, paged]);

  return (
    <>
      <div className="bb__inner">
      <div className="bb__innerthead">
        <div className="bb__trow bb__trow--head">
          <span>Booking Date</span>
          <span>Band / Customer</span>
          <span>Schedule</span>
          <span>Payment</span>
          <span>Status</span>
          <span>Actions</span>
        </div>
      </div>
      <div className="bb__innerbody">
        {loading && <div className="bb__innerempty">Loading bookings…</div>}
        {!loading && !bookings?.length && <div className="bb__innerempty">No confirmed bookings yet.</div>}
        {paged.map(b => (
          <div key={b.id} id={`admin-band-booking-${b.id}`} className={String(b.id) === focusBookingId ? 'bb__notification-target' : ''}>
            <div className="bb__trow">
              <div className="bb__datechip">
                <span className="month">{fmtMonth(b.date)}</span>
                <span className="day">{fmtDay(b.date)}</span>
                <span className="dow">{fmtDow(b.date)}</span>
              </div>
              <div className="bb__tcustomer">
                <Avatar name={b.forName} />
                <div><b>{b.forName}</b><small>{b.requester}</small></div>
              </div>
              <div><small>{fmtTime(b.start,b.end)}</small></div>
              <span className="bb__badge bb__badge--pending">Unpaid</span>
              <span className="bb__badge bb__badge--confirmed">
                <span className="bb__badgedot" />
                {b.completed ? 'Completed' : 'Confirmed'}
              </span>
              <div className="bb__tacts">
                <button
                  type="button"
                  className="bb__viewbtn"
                  onClick={() => setViewing(b)}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  View
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
    <Pagination total={total} page={page} onPage={setPage} />
    {viewing && <BookingDetails
      booking={viewing}
      onClose={() => setViewing(null)}
    />}
    </>
  );
}

/* ═══════════════════════════════════════════════════
   PENDING TABLE
═══════════════════════════════════════════════════ */
function PendingTable({ bookings, loading, onApprove, onSuggest, onDecline, focusBookingId, expired = false }) {
  const [openAction, setOpenAction]           = useState(null);
  const [rescheduleForm, setRescheduleForm]   = useState({});
  const [declineReasons, setDeclineReasons]   = useState({});
  const focusIndex = bookings?.findIndex(booking => String(booking.id) === focusBookingId) ?? -1;
  const [page, setPage]                       = useState(() => focusIndex >= 0 ? Math.floor(focusIndex / PAGE_SIZE) + 1 : 1);
  const availabilityCheckIds = useRef({});

  const total = bookings?.length || 0;
  const paged = bookings?.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) || [];

  const checkRescheduleAvailability = (id, date, start) => {
    const requestId = (availabilityCheckIds.current[id] || 0) + 1;
    availabilityCheckIds.current[id] = requestId;
    setRescheduleForm(current => ({
      ...current,
      [id]: { ...(current[id] || {}), check: null, checking: Boolean(date), error: '' }
    }));
    if (!date) return;

    api.get(`/admin/band-bookings/check?date=${date}&start=${start}&bookingId=${id}`)
      .then(check => {
        if (availabilityCheckIds.current[id] !== requestId) return;
        setRescheduleForm(current => ({
          ...current,
          [id]: { ...(current[id] || {}), check, checking: false, error: '' }
        }));
      })
      .catch(error => {
        if (availabilityCheckIds.current[id] !== requestId) return;
        setRescheduleForm(current => ({
          ...current,
          [id]: { ...(current[id] || {}), check: null, checking: false, error: error.message }
        }));
      });
  };

  useEffect(() => {
    if (page > 1 && paged.length === 0) setPage(p => p - 1);
  }, [paged.length, page]);
  useEffect(() => {
    if (!focusBookingId || !paged.some(booking => String(booking.id) === focusBookingId)) return;
    document.getElementById(`admin-band-booking-${focusBookingId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusBookingId, paged]);

  return (
    <>
      <div className="bb__inner">
      <div className="bb__innerthead">
        <div className="bb__trow bb__trow--head bb__trow--pending">
          <span>Request Date</span>
          <span>Student</span>
          <span>Pref. Date</span>
          <span>Pref. Time</span>
          <span>Members</span>
          <span>Notes</span>
          <span>{expired ? 'Status' : 'Actions'}</span>
        </div>
      </div>
      <div className="bb__innerbody">
        {loading && <div className="bb__innerempty">Loading requests…</div>}
        {!loading && !bookings?.length && <div className="bb__innerempty">{expired ? 'No expired requests.' : 'No pending requests.'}</div>}
        {paged.map(b => {
          const a = b.availability;
          const hasCoachResponses = Boolean(b.coachResponses?.total);
          const rescheduleInProgress = ['pending_coaches', 'pending_requester'].includes(b.reschedule?.status);
          const canApprove = b.canBeApproved && !a?.noBand &&
            (hasCoachResponses ? a?.clear : a?.free);
          const isOpenReschedule = openAction?.id === b.id && openAction?.type === 'reschedule';
          const isOpenDecline = openAction?.id === b.id && openAction?.type === 'decline';

          return (
            <div key={b.id} id={`admin-band-booking-${b.id}`} className={String(b.id) === focusBookingId ? 'bb__notification-target' : ''}>
              <div className="bb__trow bb__trow--pending">
                <div className="bb__datechip">
                  <span className="month">{fmtMonth(today())}</span>
                  <span className="day">{new Date().getDate()}</span>
                  <span className="dow">{new Date().toLocaleDateString('en-PH',{weekday:'short'}).toUpperCase()}</span>
                </div>
                <div className="bb__tcustomer">
                  <Avatar name={b.requester} />
                  <div><b>{b.requester}</b><small>{b.forName}</small></div>
                </div>
                <div><b>{fmtDate(b.date)}</b></div>
                <div><small>{fmtTime(b.start,b.end)}</small></div>
                <div className="bb__tmembers">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  4
                </div>
                <div className="bb__tnote" title={expired ? (b.declineReason || '') : (b.note || '')}>
                  {expired ? (b.declineReason || b.note || '—') : (b.note || '—')}
                </div>
                <div className="bb__tacts">
                  {expired ? (
                    <span className="bb__badge bb__badge--expired">Expired</span>
                  ) : (
                    <>
                      <button className="bb__btn bb__btn--p"
                        title={!canApprove
                          ? (!b.canBeApproved
                            ? (hasCoachResponses && !b.coachResponses.allAccepted
                              ? 'All active band coaches must accept before admin approval.'
                              : 'Band bookings require at least 24 hours lead time.')
                            : a?.noBand ? 'No coaches set up' : 'One or more coaches are busy or unavailable.')
                          : ''}
                        disabled={!canApprove}
                        onClick={()=>{setOpenAction(null);onApprove(b.id);}}>Approve</button>
                      {b.canReschedule ? (
                        <button className="bb__btn bb__btn--reschedule"
                          disabled={rescheduleInProgress}
                          onClick={()=>setOpenAction(openAction?.id===b.id&&openAction?.type==='reschedule'?null:{id:b.id,type:'reschedule'})}>
                          Reschedule
                        </button>
                      ) : (
                        <button className="bb__btn bb__btn--d"
                          onClick={()=>setOpenAction(openAction?.id===b.id&&openAction?.type==='decline'?null:{id:b.id,type:'decline'})}>
                          Decline
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {!expired && b.reschedule && (
                <div className={`bb__strip ${b.reschedule.status === 'accepted' ? 'bb__strip--reschedule' : 'bb__strip--conflict'}`}>
                  <b>Proposed range: {fmtDate(b.reschedule.date)} · {fmtTime(b.reschedule.start, b.reschedule.end)}</b>
                  {b.reschedule.status === 'pending_coaches' && (
                    <small>
                      Coach responses: {b.reschedule.responses.accepted}/{b.reschedule.responses.total} accepted
                      {b.reschedule.responses.pending > 0 ? ` · ${b.reschedule.responses.pending} waiting` : ''}
                    </small>
                  )}
                  {b.reschedule.status === 'pending_requester' && (
                    <small>All coaches accepted. Waiting for the parent/student to confirm this range.</small>
                  )}
                  {b.reschedule.status === 'declined' && (
                    <small>A coach declined this range. The booking time was not changed and the hold was released.</small>
                  )}
                  {b.reschedule.status === 'timed_out' && (
                    <small>The response or confirmation deadline passed. The booking time was not changed and the hold was released.</small>
                  )}
                  {b.reschedule.status === 'accepted' && (
                    <small>The requester confirmed this range. The admin can now approve the updated booking.</small>
                  )}
                </div>
              )}

              {!expired && hasCoachResponses && !rescheduleInProgress && (
                <div className={`bb__strip ${b.coachResponses.allAccepted ? 'bb__strip--reschedule' : 'bb__strip--conflict'}`}>
                  <b>
                    Coach responses: {b.coachResponses.accepted}/{b.coachResponses.total} accepted
                  </b>
                  {b.coachResponses.pending > 0 && <span> · {b.coachResponses.pending} waiting</span>}
                  {b.coachResponses.declined > 0 && <span> · {b.coachResponses.declined} declined</span>}
                  {b.coachResponses.timedOut > 0 && <span> · {b.coachResponses.timedOut} timed out</span>}
                  {b.coachResponses.declined > 0 && <small>Coach declined; the temporary hold was released. Reschedule or decline this request.</small>}
                  {b.coachResponses.timedOut > 0 && <small>Coach response deadline passed; the temporary hold was released.</small>}
                </div>
              )}

              {!expired && isOpenDecline && (
                <div className="bb__strip bb__strip--red bb__declinestrip">
                  <b>Decline this last-minute request</b>
                  <small>This request is within 24 hours of its start time. Enter a reason to share with the requester.</small>
                  <label htmlFor={`bb-decline-reason-${b.id}`}>Reason for declining</label>
                  <textarea
                    id={`bb-decline-reason-${b.id}`}
                    rows={3}
                    maxLength={500}
                    required
                    value={declineReasons[b.id] || ''}
                    onChange={event => setDeclineReasons(reasons => ({ ...reasons, [b.id]: event.target.value }))}
                    placeholder="For example: The coaches are unavailable on short notice."
                  />
                  <div className="bb__acts">
                    <button className="bb__btn" onClick={() => setOpenAction(null)}>Cancel</button>
                    <button className="bb__btn bb__btn--dr"
                      disabled={!declineReasons[b.id]?.trim()}
                      onClick={() => {
                        onDecline(b.id, declineReasons[b.id].trim());
                        setOpenAction(null);
                      }}>
                      Decline request
                    </button>
                  </div>
                </div>
              )}

              {/* Reschedule strip — admin picks a new date/time where all coaches are free */}
              {!expired && isOpenReschedule && (
                <div className="bb__strip bb__strip--reschedule">
                  <b>Propose a new schedule for {b.requester}</b>
                  <small>
                    The original session duration is kept. Coaches must accept the full range, then the parent/student confirms it.
                    Send proposals at least 48 hours ahead.
                  </small>
                  <div className="bb__rescheduleform">
                    <div className="bb__reschedulefield">
                      <label>New date</label>
                      <input type="date" min={today()}
                        value={rescheduleForm[b.id]?.date || ''}
                        onChange={e => {
                          const newDate = e.target.value;
                          const currentStart = rescheduleForm[b.id]?.start || b.start;
                          const nextStart = isPastStart(newDate, currentStart)
                            ? HOURS.find(hour => !isPastStart(newDate, hour)) || currentStart
                            : currentStart;
                          setRescheduleForm(f => ({...f, [b.id]: {...(f[b.id]||{}), date: newDate, start: nextStart, check: null}}));
                          checkRescheduleAvailability(b.id, newDate, nextStart);
                        }}
                      />
                    </div>
                    <div className="bb__reschedulefield">
                      <label>New start time</label>
                      <select
                        value={rescheduleForm[b.id]?.start || b.start}
                        onChange={e => {
                          const start = e.target.value;
                          setRescheduleForm(f => ({...f, [b.id]: {...(f[b.id]||{}), start, check: null}}));
                          const date = rescheduleForm[b.id]?.date;
                          checkRescheduleAvailability(b.id, date, start);
                        }}>
                        {HOURS.filter(h =>
                          timeMinutes(h) + timeMinutes(b.end) - timeMinutes(b.start) <= 17 * 60
                        ).map(h => <option key={h} value={h} disabled={isPastStart(rescheduleForm[b.id]?.date,h)}>{h} – {timeAfterDuration(h, timeMinutes(b.end) - timeMinutes(b.start))}</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Show availability for the new time */}
                  {rescheduleForm[b.id]?.checking && (
                    <div className="bb__reschedulecheck">Checking coach availability…</div>
                  )}
                  {rescheduleForm[b.id]?.error && (
                    <div className="bb__reschedulecheck busy" role="alert">{rescheduleForm[b.id].error}</div>
                  )}
                  {rescheduleForm[b.id]?.check && (
                    <div className={`bb__reschedulecheck ${rescheduleForm[b.id].check.free?'ok':'busy'}`}>
                      {rescheduleForm[b.id].check.reschedule
                        ? rescheduleForm[b.id].check.clear
                          ? `Range ${fmtTime(rescheduleForm[b.id].check.start, rescheduleForm[b.id].check.end)} is clear. It will be held while coaches respond; uploaded availability is not required.`
                          : 'This range conflicts with another booking or a coach lesson.'
                        : rescheduleForm[b.id].check.noBand
                        ? 'No band coaches set up.'
                        : rescheduleForm[b.id].check.free
                        ? 'All coaches are available at this time.'
                        : 'Some coaches are unavailable or have not uploaded availability at this time.'}
                      {!rescheduleForm[b.id].check.free && !rescheduleForm[b.id].check.noBand && (
                        <div className="bb__conflictcoaches" style={{marginTop:6}}>
                          {rescheduleForm[b.id].check.members.map(m => (
                            <span key={m.id} className={`bb__coachstatus ${m.free?'free':'busy'}`}>
                              <span className="bb__coachdot2" />{m.name} — {m.free ? 'Available' : m.reason || 'Unavailable'}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="bb__acts">
                    <button className="bb__btn" onClick={()=>setOpenAction(null)}>Cancel</button>
                    <button className="bb__btn bb__btn--p"
                      disabled={!rescheduleForm[b.id]?.date || rescheduleForm[b.id]?.checking || isPastStart(rescheduleForm[b.id]?.date,rescheduleForm[b.id]?.start || b.start) || !rescheduleForm[b.id]?.check?.clear}
                      onClick={() => {
                        const f = rescheduleForm[b.id];
                        onSuggest(b.id, f.date, f.start);
                        setOpenAction(null);
                      }}>
                      Send to coaches
                    </button>
                  </div>
                </div>
              )}

            </div>
          );
        })}
      </div>
    </div>
    <Pagination total={total} page={page} onPage={p => { setPage(p); setOpenAction(null); }} />
    </>
  );
}

/* ═══════════════════════════════════════════════════
   MAIN PAGE
═══════════════════════════════════════════════════ */
export default function BandBookingsPage() {
  const [params, setParams] = useSearchParams();
  const requestedSubTab = ['pending', 'expired'].includes(params.get('tab')) ? params.get('tab') : 'confirmed';
  const focusBookingId = params.get('bookingId') || '';
  const [selectedSubTab, setSelectedSubTab] = useState(requestedSubTab);
  const subTab = params.has('tab') ? requestedSubTab : selectedSubTab;
  const [view, setView]       = useState(params.get('add')==='1'?'add':'list');
  const [confirmed, setConfirmed] = useState(null);
  const [pending, setPending]     = useState(null);
  const [expired, setExpired]     = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [expiredCount, setExpiredCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [flash, setFlash]     = useState('');
  const flashTimer = useRef(null);

  useEffect(() => () => {
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
  }, []);

  const clearFlash = () => {
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = null;
    setFlash('');
  };

  const showFlash = msg => {
    clearFlash();
    setFlash(msg);
    flashTimer.current = window.setTimeout(() => {
      setFlash('');
      flashTimer.current = null;
    }, 5000);
  };

  const loadConfirmed = useCallback(() => {
    setLoading(true);
    api.get('/admin/band-bookings?tab=approved')
      .then(d => setConfirmed(d.bookings))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const loadPending = useCallback((showLoading = true) => {
    if (showLoading) setLoading(true);
    api.get('/admin/band-bookings?tab=pending')
      .then(d => {
        setPending(d.bookings);
        setPendingCount(d.counts?.pending || 0);
        setExpiredCount(d.counts?.expired || 0);
      })
      .catch(e => setError(e.message))
      .finally(() => {
        if (showLoading) setLoading(false);
      });
  }, []);

  const loadExpired = useCallback(() => {
    setLoading(true);
    api.get('/admin/band-bookings?tab=expired')
      .then(d => {
        setExpired(d.bookings);
        setExpiredCount(d.counts?.expired || 0);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (subTab === 'confirmed') loadConfirmed();
    else if (subTab === 'expired') loadExpired();
    else loadPending();
  }, [subTab, loadConfirmed, loadPending, loadExpired]);

  useEffect(() => {
    if (subTab !== 'pending' && subTab !== 'expired') return undefined;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (subTab === 'pending') loadPending(false);
      else loadExpired();
    };
    const timerId = window.setInterval(refresh, subTab === 'pending' ? 15_000 : 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timerId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [subTab, loadExpired, loadPending]);

  const run = async (fn, msg) => {
    setError('');
    clearFlash();
    try { await fn(); showFlash(msg); } catch(e) { setError(e.message); }
    if (subTab === 'confirmed') loadConfirmed();
    else if (subTab === 'expired') loadExpired();
    else loadPending();
  };

  const selectSubTab = nextSubTab => {
    setSelectedSubTab(nextSubTab);
    if (params.has('tab')) {
      const nextParams = new URLSearchParams(params);
      nextParams.delete('tab');
      setParams(nextParams, { replace: true });
    }
    setError('');
    clearFlash();
  };

  if (view==='add') {
    return <AddRequest onBack={() => {
      setView('list');
      selectSubTab('pending');
      loadPending();
    }} />;
  }

  return (
    <div className="bb">
      <div className="bb__head">
        <div>
          <h1>Band Bookings</h1>
          <p className="bb__sub">View and manage all band bookings and requests.</p>
        </div>
      </div>

      <div className="bb__subnav">
        <button className={`bb__subnavtab ${subTab==='confirmed'?'on':''}`}
          onClick={()=>selectSubTab('confirmed')}>
          Confirmed Bookings
        </button>
        <button className={`bb__subnavtab ${subTab==='pending'?'on':''}`}
          onClick={()=>selectSubTab('pending')}>
          Waiting for Approval
          {pendingCount>0 && <span className="bb__subnavbadge">{pendingCount}</span>}
        </button>
        <button className={`bb__subnavtab ${subTab==='expired'?'on':''}`}
          onClick={()=>selectSubTab('expired')}>
          Expired
          {expiredCount>0 && <span className="bb__subnavbadge">{expiredCount}</span>}
        </button>
      </div>
      <div className="bb__subnavdivider" />

      {error && <p className="bb__alert">{error}</p>}
      {flash && <p className="bb__flash bb__flash--toast app-toast" role="status" aria-live="polite">{flash}</p>}

      <div className="bb__outer">
        {subTab==='confirmed' && <ConfirmedTable
          key={`${focusBookingId}-${confirmed === null ? 'loading' : confirmed.map(booking => booking.id).join(',')}`}
          bookings={confirmed}
          loading={loading}
          focusBookingId={focusBookingId}
        />}
        {subTab==='pending'   && <PendingTable
          key={`${focusBookingId}-${pending === null ? 'loading' : pending.map(booking => booking.id).join(',')}`}
          bookings={pending} loading={loading}
          focusBookingId={focusBookingId}
          onApprove={id=>run(()=>api.post(`/admin/band-bookings/${id}/approve`),'Request approved and confirmed.')}
          onDecline={(id, reason)=>run(
            ()=>api.post(`/admin/band-bookings/${id}/decline`, { reason }),
            'Request declined and reason recorded.'
          )}
          onSuggest={(id,date,start)=>run(
            ()=>api.post(`/admin/band-bookings/${id}/suggest`, { date, start }),
            'Reschedule request sent to all active coaches.'
          )} />}
        {subTab==='expired' && <PendingTable
          key={`expired-${focusBookingId}-${expired === null ? 'loading' : expired.map(booking => booking.id).join(',')}`}
          bookings={expired}
          loading={loading}
          focusBookingId={focusBookingId}
          expired
        />}
      </div>
    </div>
  );
}