import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api.js';
import { getSession } from '../../../services/auth.js';
import BandBookingRequest from '../../../components/BandBookingRequest.jsx';
import BookingCalendar, { ScheduleRequestModal } from '../../../components/BookingCalendar.jsx';
import '../parent.css';
import './parentBook.css';

const LESSON_FEE     = 500;
const INSTRUMENT_CHOICES = ['Guitar', 'Bass', 'Voice', 'Piano', 'Drums'];

const CHILD_COLORS = ['#f87171','#fb923c','#facc15','#4ade80','#60a5fa','#c084fc','#f472b6'];
const childColor = name => CHILD_COLORS[(name?.charCodeAt(0)||0) % CHILD_COLORS.length];
const initials   = name => name?.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase() || '?';
const peso       = n => `₱${Number(n).toLocaleString('en-PH')}`;

const DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONTHS = ['January','February','March','April','May','June','July',
                'August','September','October','November','December'];

const getManilaDate = () => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date()).map(part => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const localIsoDate = date =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function getWeekDates(offset = 0) {
  const [year, month, day] = getManilaDate().split('-').map(Number);
  const today = new Date(year, month - 1, day, 12);
  today.setDate(today.getDate() + offset * 7);
  const dow = today.getDay();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    dates.push({ iso: localIsoDate(d), day: d.getDate(),
      name: DAYS[d.getDay()], month: MONTHS[d.getMonth()], year: d.getFullYear() });
  }
  return dates;
}

const toDate   = iso => iso?.includes('T') ? new Date(iso) : new Date((iso||'')+'T12:00:00');
const fmtShort = iso => toDate(iso).toLocaleDateString('en-PH', { month:'short', day:'numeric', year:'numeric' });
const toAmPm   = t => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h < 12 ? 'AM' : 'PM';
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hr}:${String(m).padStart(2,'0')} ${ap}`;
};
const timeToMinutes = time => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/* ── Confirm booking overlay ── */
function BookConfirm({ slot, instrument, coach, selectedChild, onConfirm, onCancel, busy }) {
  return (
    <div className="pb__overlay" onClick={onCancel}>
      <div className="pb__confirmcard" onClick={e => e.stopPropagation()}>
        <h3 className="pb__confirmcardtitle">Confirm Booking</h3>
        <p className="pb__confirmcardsub">Please review the lesson details before confirming.</p>

        <div className="pb__confirmcardrows">
          <div className="pb__confirmcardrow"><span>Child</span><b>{selectedChild}</b></div>
          <div className="pb__confirmcardrow"><span>Teacher</span><b>Teacher {coach.name}</b></div>
          <div className="pb__confirmcardrow"><span>Instrument</span><b>{instrument}</b></div>
          <div className="pb__confirmcardrow"><span>Date</span><b>{slot.dateLabel}</b></div>
          <div className="pb__confirmcardrow"><span>Time</span><b>{toAmPm(slot.start)} – {toAmPm(slot.end)}</b></div>
          <div className="pb__confirmcardrow"><span>Duration</span><b>60 minutes</b></div>
          <div className="pb__confirmcardfee"><span>Lesson Fee</span><b>{peso(LESSON_FEE)}</b></div>
        </div>

        <div className="pb__confirmcardnote">
          Pay cash to Teacher {coach.name.split(' ')[0]} after the lesson. Nothing is charged now.
        </div>

        <div className="pb__confirmcardbtns">
          <button className="pb__confirmcardcancel" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="pb__confirmcardok" onClick={onConfirm} disabled={busy}>
            {busy ? 'Booking…' : 'Confirm Booking'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Receipt overlay — REMOVED (toast replaces it) ── */

export default function ParentBook() {
  const [searchParams] = useSearchParams();
  const requestedChild = searchParams.get('child') || '';
  const focusedDate = searchParams.get('date') || '';
  const focusedTime = searchParams.get('time') || '';
  const focusedCoachId = searchParams.get('coachId') || '';
  const requestedInstrument = searchParams.get('instrument') || '';
  const [children, setChildren]           = useState([]);
  const [selectedChild, setSelectedChild] = useState('');
  const [bookingMode, setBookingMode]     = useState(() => searchParams.get('mode') === 'band' ? 'band' : 'solo');
  const [coaches, setCoaches]             = useState([]);
  const [coachesLoaded, setCoachesLoaded] = useState(false);
  const [instrument, setInstrument]       = useState('Guitar');
  const [allSlots, setAllSlots]           = useState([]);
  const [coachBusyIntervals, setCoachBusyIntervals] = useState([]);
  const [busyIntervals, setBusyIntervals] = useState([]);
  const [scheduleRequests, setScheduleRequests] = useState([]);
  const [loadedSlotsKey, setLoadedSlotsKey] = useState('');
  const [loadedRequestsKey, setLoadedRequestsKey] = useState('');
  const [weekOffset, setWeekOffset]       = useState(0);
  const [confirmSlot, setConfirmSlot]     = useState(null);
  const [requestSlot, setRequestSlot]     = useState(null);
  const [requestCoachId, setRequestCoachId] = useState('');
  const [busy, setBusy]                   = useState(false);
  const [requestBusy, setRequestBusy]     = useState(false);
  const [error, setError]                 = useState('');
  const [flash, setFlash]                 = useState('');
  const bookingRevision = useRef(0);
  const requesterName = getSession()?.user?.name;
  const focusSlot = focusedDate && /^\d{2}:\d{2}$/.test(focusedTime) && focusedCoachId
    ? { date: focusedDate, time: focusedTime, coachId: focusedCoachId }
    : null;

  const weekDates  = getWeekDates(weekOffset);

  const availableInstruments = INSTRUMENT_CHOICES;

  const matchedCoaches = useMemo(
    () => coaches.filter(c => c.instruments.includes(instrument)),
    [coaches, instrument]
  );
  const dataKey = `${instrument}:${matchedCoaches.map(c => c.id).join(',')}:${selectedChild}:${weekOffset}`;
  const slotsLoaded = Boolean(matchedCoaches.length && loadedSlotsKey === dataKey);
  const requestsLoaded = Boolean(matchedCoaches.length && loadedRequestsKey === dataKey);
  const bookingDataLoading = Boolean(matchedCoaches.length && selectedChild && (!slotsLoaded || !requestsLoaded));
  const confirmCoach = coaches.find(c => String(c.id) === String(confirmSlot?.coachId));
  const requestCoach = matchedCoaches.find(c => String(c.id) === String(requestCoachId));
  const isTimeBlocked = (date, start, end, intervals = busyIntervals) =>
    intervals.some(interval =>
      interval.date === date &&
      timeToMinutes(interval.startTime) < timeToMinutes(end) &&
      timeToMinutes(interval.endTime) > timeToMinutes(start)
    );
  const isCoachTimeBlocked = (coachId, date, start, end) =>
    coachBusyIntervals.some(interval =>
      String(interval.coachId) === String(coachId) &&
      interval.date === date &&
      timeToMinutes(interval.startTime) < timeToMinutes(end) &&
      timeToMinutes(interval.endTime) > timeToMinutes(start)
    );

  useEffect(() => {
    api.get('/parent/children')
      .then(d => {
        const kids = d.children || [];
        setChildren(kids);
        if (kids.length) setSelectedChild(kids.find(child => child.name === requestedChild)?.name || kids[0].name);
      })
      .catch(e => setError(e.message));
    api.get('/parent/book/coaches')
      .then(d => {
        const list = d.coaches || [];
        setCoaches(list);
        setCoachesLoaded(true);
      })
      .catch(e => setError(e.message));
  }, []);

  useEffect(() => {
    if (children.length && requestedChild) {
      const child = children.find(item => item.name === requestedChild);
      if (child) setSelectedChild(child.name);
    }
    if (requestedInstrument && INSTRUMENT_CHOICES.includes(requestedInstrument)) {
      setInstrument(requestedInstrument);
    }
    if (focusedDate && /^\d{4}-\d{2}-\d{2}$/.test(focusedDate)) {
      const [year, month, day] = focusedDate.split('-').map(Number);
      const target = new Date(year, month - 1, day, 12);
      const mondayOffset = target.getDay() === 0 ? -6 : 1 - target.getDay();
      target.setDate(target.getDate() + mondayOffset);
      const [currentYear, currentMonth, currentDay] = getManilaDate().split('-').map(Number);
      const today = new Date(currentYear, currentMonth - 1, currentDay, 12);
      const currentMondayOffset = today.getDay() === 0 ? -6 : 1 - today.getDay();
      today.setDate(today.getDate() + currentMondayOffset);
      setWeekOffset(Math.round((target - today) / (7 * 24 * 60 * 60 * 1000)));
    }
  }, [children, requestedChild, requestedInstrument, focusedDate]);

  useEffect(() => {
    if (!focusSlot || !slotsLoaded) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('bcal__focused-slot')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusSlot?.date, focusSlot?.time, focusSlot?.coachId, slotsLoaded]);

  useEffect(() => {
    if (!selectedChild) return undefined;
    let active = true;
    const refresh = async () => {
      const requestRevision = bookingRevision.current;
      try {
        const currentWeek = new Set(getWeekDates(weekOffset).map(day => day.iso));
        const [coachData, lessonData, activeRequestData] = await Promise.all([
          Promise.all(matchedCoaches.map(async currentCoach => {
            const [dateData, requestData] = await Promise.all([
              api.get(`/parent/book/dates?coachId=${currentCoach.id}`),
              api.get(`/parent/book/schedule-requests?coachId=${currentCoach.id}`)
            ]);
            const dates = (dateData.dates || []).filter(date => currentWeek.has(date));
            const slotGroups = await Promise.all(dates.map(async date => {
              const result = await api.get(
                `/parent/book/slotsByDate?coachId=${currentCoach.id}&date=${date}&childName=${encodeURIComponent(selectedChild)}`
              );
              return {
                slots: (result.slots || []).map(slot => ({
                  ...slot,
                  coachId: currentCoach.id,
                  coachName: currentCoach.name,
                  instrument,
                  date,
                  dateLabel: fmtShort(date)
                })),
                coachBusyIntervals: (result.coachBusyIntervals || []).map(interval => ({
                  ...interval,
                  coachId: currentCoach.id,
                  coachName: currentCoach.name
                }))
              };
            }));
            return {
              slots: slotGroups.flatMap(group => group.slots),
              coachBusyIntervals: slotGroups.flatMap(group => group.coachBusyIntervals),
              requests: (requestData.requests || []).filter(request =>
                request.instrument === instrument && request.requestedFor === selectedChild
              )
            };
          })),
          api.get(`/parent/lessons?child=${encodeURIComponent(selectedChild)}&tab=calendar`),
          api.get(`/parent/book/schedule-requests/active?child=${encodeURIComponent(selectedChild)}`)
        ]);
        if (!active || requestRevision !== bookingRevision.current) return;
        setAllSlots(coachData.flatMap(item => item.slots));
        setCoachBusyIntervals(coachData.flatMap(item => item.coachBusyIntervals));
        setScheduleRequests(coachData.flatMap(item => item.requests));
        const scheduledIntervals = (lessonData.scheduled || [])
          .filter(lesson => lesson.lessonType === 'solo' && lesson.startsAtLocal && lesson.endsAtLocal)
          .map(lesson => ({
            date: lesson.startsAtLocal.slice(0, 10),
            startTime: lesson.startsAtLocal.slice(11, 16),
            endTime: lesson.endsAtLocal.slice(11, 16),
            instrument: lesson.instruments?.[0] || '',
            coachName: lesson.coachName,
            kind: 'lesson'
          }));
        const pendingRequestIntervals = (activeRequestData.requests || []).map(request => ({
          date: request.date,
          startTime: request.startTime,
          endTime: request.endTime,
          instrument: request.instrument,
          coachName: request.coachName,
          kind: 'request'
        }));
        setBusyIntervals([...scheduledIntervals, ...pendingRequestIntervals]);
        setLoadedSlotsKey(dataKey);
        setLoadedRequestsKey(dataKey);
      } catch (e) {
        if (!active || requestRevision !== bookingRevision.current) return;
        setAllSlots([]);
        setCoachBusyIntervals([]);
        setScheduleRequests([]);
        setBusyIntervals([]);
        setError(e.message);
        setLoadedSlotsKey(dataKey);
        setLoadedRequestsKey(dataKey);
      }
    };
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    const intervalId = window.setInterval(refreshIfVisible, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [dataKey, instrument, matchedCoaches, selectedChild, weekOffset]);

  const handleInstrumentPick = ins => {
    if (ins === instrument) return;
    setInstrument(ins);
    setAllSlots([]);
    setCoachBusyIntervals([]);
    setScheduleRequests([]);
    setConfirmSlot(null);
    setRequestSlot(null);
    setRequestCoachId('');
  };

  const handleBook = async () => {
    if (!confirmSlot || !confirmCoach || !selectedChild) return;
    setBusy(true); setError('');
    try {
      const [lessonData, activeRequestData] = await Promise.all([
        api.get(`/parent/lessons?child=${encodeURIComponent(selectedChild)}&tab=calendar&_=${Date.now()}`),
        api.get(`/parent/book/schedule-requests/active?child=${encodeURIComponent(selectedChild)}&_=${Date.now()}`)
      ]);
      const scheduledIntervals = (lessonData.scheduled || [])
        .filter(lesson => lesson.lessonType === 'solo' && lesson.startsAtLocal && lesson.endsAtLocal)
        .map(lesson => ({
          date: lesson.startsAtLocal.slice(0, 10),
          startTime: lesson.startsAtLocal.slice(11, 16),
          endTime: lesson.endsAtLocal.slice(11, 16),
          instrument: lesson.instruments?.[0] || '',
          coachName: lesson.coachName,
          kind: 'lesson'
        }));
      const pendingRequestIntervals = (activeRequestData.requests || []).map(request => ({
        date: request.date,
        startTime: request.startTime,
        endTime: request.endTime,
        instrument: request.instrument,
        coachName: request.coachName,
        kind: 'request'
      }));
      const currentBusyIntervals = [...scheduledIntervals, ...pendingRequestIntervals];
      setBusyIntervals(currentBusyIntervals);
      if (isTimeBlocked(confirmSlot.date, confirmSlot.start, confirmSlot.end, currentBusyIntervals)) {
        setError('This child already has a lesson scheduled during that time. Choose another slot.');
        setConfirmSlot(null);
        return;
      }

      await api.post('/parent/book/slot', {
        childName: selectedChild,
        coachId:   confirmCoach.id,
        instrument,
        date:      confirmSlot.date,
        hour:      confirmSlot.hour,
        slotId:    confirmSlot.slotId,
      });
      bookingRevision.current += 1;
      setConfirmSlot(null);
      const bookedStart = timeToMinutes(confirmSlot.start);
      const bookedEnd = timeToMinutes(confirmSlot.end);
      setAllSlots(current => current.filter(slot =>
        slot.date !== confirmSlot.date ||
        timeToMinutes(slot.start) >= bookedEnd ||
        timeToMinutes(slot.end) <= bookedStart
      ));
      setBusyIntervals(current => [...current, {
        date: confirmSlot.date,
        startTime: confirmSlot.start,
        endTime: confirmSlot.end,
        instrument,
        coachName: confirmCoach.name
      }]);
      api.get(`/parent/lessons?child=${encodeURIComponent(selectedChild)}&tab=calendar&_=${Date.now()}`)
        .then(lessonData => {
          const scheduledIntervals = (lessonData.scheduled || [])
            .filter(lesson => lesson.lessonType === 'solo' && lesson.startsAtLocal && lesson.endsAtLocal)
            .map(lesson => ({
              date: lesson.startsAtLocal.slice(0, 10),
              startTime: lesson.startsAtLocal.slice(11, 16),
              endTime: lesson.endsAtLocal.slice(11, 16),
              instrument: lesson.instruments?.[0] || '',
              coachName: lesson.coachName,
              kind: 'lesson'
            }));
          setBusyIntervals(scheduledIntervals);
        }).catch(() => {});
      setFlash('Booked successfully! Check My Lessons for details.');
      setTimeout(() => setFlash(''), 4000);
    } catch(e) { setError(e.message); setConfirmSlot(null); }
    finally { setBusy(false); }
  };

  const handleRequestSchedule = async () => {
    if (!requestSlot || !requestCoach || !requestSlot.requestedFor) return;
    const requestEnd = `${String(Number(requestSlot.startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`;
    if (isCoachTimeBlocked(requestCoach.id, requestSlot.date, requestSlot.startTime, requestEnd)) {
      setError(`Teacher ${requestCoach.name} is already booked at that time. Choose another teacher or time.`);
      setRequestSlot(null);
      return;
    }
    if (isTimeBlocked(requestSlot.date, requestSlot.startTime, requestEnd)) {
      setError('This child already has a lesson scheduled during that time.');
      setRequestSlot(null);
      return;
    }
    setRequestBusy(true);
    setError('');
    try {
      const result = await api.post('/parent/book/schedule-requests', {
        coachId: requestCoach.id,
        instrument,
        requestedFor: requestSlot.requestedFor,
        date: requestSlot.date,
        startTime: requestSlot.startTime
      });
      setScheduleRequests(current => [result.request, ...current]);
      setRequestSlot(null);
      setRequestCoachId('');
      setFlash(`Request sent! ${requestSlot.requestedFor}'s teacher will review it.`);
      setTimeout(() => setFlash(''), 4000);
    } catch (e) {
      setError(e.message);
    } finally {
      setRequestBusy(false);
    }
  };

  const openScheduleRequest = slot => {
    if (!selectedChild) {
      setError('Add and select a child before requesting a schedule.');
      return;
    }
    const endTime = `${String(Number(slot.startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`;
    if (isTimeBlocked(slot.date, slot.startTime, endTime)) {
      setError('This child already has a lesson scheduled during that time.');
      return;
    }
    setRequestSlot({ ...slot, requestedFor: selectedChild });
    setRequestCoachId(matchedCoaches.length === 1 ? String(matchedCoaches[0].id) : '');
  };

  const openBookingConfirmation = slot => {
    if (isTimeBlocked(slot.date, slot.start, slot.end)) {
      setError('This child already has a lesson scheduled during that time.');
      return;
    }
    setConfirmSlot({ ...slot, instrument });
  };

  const switchBookingMode = mode => {
    if (mode === bookingMode) return;
    setBookingMode(mode);
    setConfirmSlot(null);
    setRequestSlot(null);
    setRequestCoachId('');
    setError('');
  };

  const pageHeader = (
    <div className="pb__pagehead">
      <div>
        <h1>Book a Session</h1>
        <p className="pp__sub">Choose a solo lesson or a band booking below. Requests need at least 24 hours&apos; notice.</p>
      </div>
    </div>
  );

  return (
    <div className="pp">
      {pageHeader}

      <div className="pb__booking-switch" role="group" aria-label="Booking type">
        <button
          type="button"
          className={bookingMode === 'solo' ? 'on' : ''}
          aria-pressed={bookingMode === 'solo'}
          onClick={() => switchBookingMode('solo')}>
          Solo lesson
        </button>
        <button
          type="button"
          className={bookingMode === 'band' ? 'on' : ''}
          aria-pressed={bookingMode === 'band'}
          onClick={() => switchBookingMode('band')}>
          Band booking
        </button>
      </div>

      <div hidden={bookingMode !== 'solo'}>
        {error && <p className="pp__alert">{error}</p>}
        {flash && <p className="pb__flash app-toast" role="status" aria-live="polite">{flash}</p>}

        {/* Confirm overlay */}
        {confirmSlot && confirmCoach && (
          <BookConfirm
            slot={confirmSlot}
            instrument={instrument}
            coach={confirmCoach}
            selectedChild={selectedChild}
            busy={busy}
            onConfirm={handleBook}
            onCancel={() => setConfirmSlot(null)}
          />
        )}
        {requestSlot && matchedCoaches.length > 0 && (
          <ScheduleRequestModal
            request={requestSlot}
            coaches={matchedCoaches}
            coachBusyIntervals={slotsLoaded ? coachBusyIntervals : []}
            coachId={requestCoachId}
            onCoachChange={setRequestCoachId}
            instrument={instrument}
            requestedFor={requestSlot.requestedFor}
            busy={requestBusy}
            onCancel={() => setRequestSlot(null)}
            onSubmit={handleRequestSchedule}
          />
        )}

        {/* ── Step 1 — Who is it for? ── */}
        <div className="pb__stepbox">
          <div className="pb__stephead">
            <div className="pb__stepnum">1</div>
            <div className="pb__steptitleblock">
              <span className="pb__steplabel">Who is it for?</span>
              <span className="pb__stepsub">Select the child who will take the lesson.</span>
            </div>
          </div>
          <div className="pb__childpills">
            {children.length === 0 && <p className="pp__muted">No children added yet. Go to My Children to add one.</p>}
            {children.map(c => (
              <button key={c.id}
                className={`pb__childpill ${selectedChild === c.name ? 'on' : ''}`}
                onClick={() => {
                  if (selectedChild === c.name) return;
                  setSelectedChild(c.name);
                  setAllSlots([]);
                  setCoachBusyIntervals([]);
                  setBusyIntervals([]);
                  setScheduleRequests([]);
                  setConfirmSlot(null);
                  setRequestSlot(null);
                  setRequestCoachId('');
                }}>
                <span className="pb__childavatar" style={{ background: childColor(c.name) }}>{initials(c.name)}</span>
                {c.name.split(' ')[0]}
                {selectedChild === c.name && <span className="pb__checkmark">✓</span>}
              </button>
            ))}
          </div>
        </div>

        {/* ── Step 2 — Pick an Instrument ── */}
        <div className="pb__stepbox">
          <div className="pb__stephead">
            <div className="pb__stepnum">2</div>
            <div className="pb__steptitleblock">
              <span className="pb__steplabel">Pick an Instrument</span>
              <span className="pb__stepsub">We'll show available schedules from teachers who teach this instrument.</span>
            </div>
          </div>
          <div className="pb__inspills">
            {availableInstruments.map(ins => (
              <button key={ins}
                className={`pb__inspill ${instrument === ins ? 'on' : ''}`}
                onClick={() => handleInstrumentPick(ins)}>
                {ins}
              </button>
            ))}
          </div>
          {coachesLoaded && matchedCoaches.length === 0 && (
            <p className="pb__no-coach" role="status">
              No coach available for {instrument}
            </p>
          )}
        </div>

        {/* ── Step 3 — Pick a Schedule ── */}
        <div className="pb__stepbox">
          <div className="pb__stephead">
            <div className="pb__stepnum">3</div>
            <div className="pb__steptitleblock">
              <span className="pb__steplabel">Pick a Schedule</span>
              <span className="pb__stepsub">Choose from all available schedules for {instrument}.</span>
            </div>
          </div>

          <BookingCalendar
            weekDates={weekDates}
            weekOffset={weekOffset}
            onShiftWeek={setWeekOffset}
            slots={slotsLoaded ? allSlots : []}
            coachBusyIntervals={slotsLoaded ? coachBusyIntervals : []}
            requests={requestsLoaded ? scheduleRequests : []}
            busyIntervals={busyIntervals}
            showUpdates={false}
            focusSlot={focusSlot}
            canRequest={Boolean(matchedCoaches.length && selectedChild && !bookingDataLoading)}
            canBook={Boolean(matchedCoaches.length && selectedChild && !bookingDataLoading)}
            loading={bookingDataLoading}
            hint={!selectedChild
              ? 'Add and select a child before requesting a schedule.'
              : ''}
            onBook={openBookingConfirmation}
            onRequest={openScheduleRequest}
          />
        </div>
      </div>

      <BandBookingRequest
        key={selectedChild}
        requesterRole="parent"
        requesterName={requesterName}
        childName={selectedChild}
        isActive={bookingMode === 'band'}
        weekDates={weekDates}
        weekOffset={weekOffset}
        onShiftWeek={setWeekOffset}
      />
    </div>
  );
}