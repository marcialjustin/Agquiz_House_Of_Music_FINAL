import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../../services/api.js';
import { getSession } from '../../../services/auth.js';
import '../parent.css';
import './parentDashboard.css';

const peso = n => `₱${Number(n).toLocaleString('en-PH')}`;
const CHILD_COLORS = ['#f87171','#fb923c','#facc15','#4ade80','#60a5fa','#c084fc','#f472b6'];
const childColor = name => CHILD_COLORS[(name?.charCodeAt(0) || 0) % CHILD_COLORS.length];
const initials = name => name?.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase() || '?';

function StatCard({ mod, icon, label, value }) {
  return (
    <div className={`pd__stat pd__stat--${mod}`}>
      <div className="pd__staticon">{icon}</div>
      <div className="pd__stattext">
        <div className="pd__statlabel">{label}</div>
        <div className="pd__statval">{value}</div>
      </div>
    </div>
  );
}

export default function ParentDashboard() {
  const [data, setData]   = useState(null);
  const [error, setError] = useState('');
  const navigate          = useNavigate();
  const user              = getSession()?.user;
  const firstName         = (user?.name || 'Parent').split(' ')[0];

  useEffect(() => {
    api.get('/parent/dashboard').then(setData).catch(e => setError(e.message));
  }, []);

  if (error) return <div className="pp"><p className="pp__alert">{error}</p></div>;
  if (!data)  return <div className="pp"><p className="pp__muted">Loading…</p></div>;

  const { children, nextLesson, upcomingLessons, stats, unpaidLessons } = data;

  return (
    <div className="pp">
      <h1>Hi, {firstName}!</h1>
      <p className="pp__sub">Here is what is coming up at the studio for your family.</p>
      <div className="pd__accent" />

      {/* Next lesson banner */}
      {nextLesson ? (
        <div className="pp__next">
          <div className="pp__nextdate">
            <div className="month">{nextLesson.monthAbbr}</div>
            <div className="day">{nextLesson.dayNum}</div>
          </div>
          <div className="pp__nextinfo">
            <div className="pp__nexttag">NEXT LESSON · {nextLesson.when}</div>
            <div className="pp__nexttitle">
              {nextLesson.studentName} · {nextLesson.instruments[0] || 'Drum'} with Coach {nextLesson.coachName.split(' ')[0]}
            </div>
            <div className="pp__nexttime">{nextLesson.dateLong} · {nextLesson.timeLabel}</div>
            {nextLesson.paymentStatus === 'unpaid' && (
              <span className="pp__nextpay">Bring {peso(nextLesson.amount)} cash</span>
            )}
          </div>
          <button className="pp__viewbtn" onClick={() => navigate('/parent/lessons')}>View lesson</button>
        </div>
      ) : (
        <div className="pp__next pd__next--empty">
          <div className="pp__nextinfo">
            <div className="pp__nexttitle">No upcoming lessons yet.</div>
            <div className="pp__nexttime">Book a session for your child.</div>
          </div>
          <button className="pp__viewbtn" onClick={() => navigate('/parent/book')}>Book now</button>
        </div>
      )}

      <div className="pd__stats">
        <StatCard
          mod="upcoming" label="Coming Up"
          value={stats.upcoming}
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>}
        />
        <StatCard
          mod="completed" label="Completed"
          value={stats.completed}
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>}
        />
        <StatCard
          mod="topay" label="To Pay"
          value={peso(stats.unpaid)}
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>}
        />
      </div>

      <section className="pd__childrensection">
        <div className="pd__childsectionhead">
          <span className="pd__childsectiontitle">Your children</span>
        </div>
        <div className="pd__childgrid">
          {children.map(c => (
            <div key={c.id} className="pd__childcard">
              <div className="pd__childtop">
                <div className="pp__avatar" style={{ background: childColor(c.name), color: '#1c2456', width:42, height:42, fontSize:'1rem' }}>
                  {initials(c.name)}
                </div>
                <div className="pd__childdetails">
                  <b className="pd__childname">{c.name}</b>
                  {c.age && <div className="pd__childage">{c.age} years old</div>}
                </div>
                {c.instrument && <span className="pd__childpill">{c.instrument}</span>}
              </div>
              <div className="pd__childmeta">
                <span>Next lesson</span>
                <b>{c.nextLessonLabel || 'None booked'}</b>
              </div>
              <button className="pp__btn pp__btn--gold pd__childbookbtn" onClick={() => navigate('/parent/book')}>
                Book a session
              </button>
            </div>
          ))}
          <button type="button" className="pd__addchild" onClick={() => navigate('/parent/children')}>
            <span className="pd__addicon" aria-hidden="true">+</span>
            <b>Add a child</b>
            <small>Enrol another child in the studio.</small>
            <span className="pd__addchildcta">Add child</span>
          </button>
        </div>
      </section>
      <div className="pp__body">
        {/* Upcoming lessons */}
        <div className="pd__dashboardcard">
          <div className="pd__dashhead">
            <span className="pd__dashtitle">Upcoming Lessons</span>
            <Link className="pd__dashlink" to="/parent/lessons">View all →</Link>
          </div>
          <div className="pd__lessonlist" role="region" aria-label="Upcoming lessons" tabIndex={0}>
            {upcomingLessons.length === 0 && <p className="pp__empty">No upcoming lessons.</p>}
            {upcomingLessons.map(l => (
              <div key={l.id} className="pp__row" onClick={() => navigate('/parent/lessons')}>
                <div className="pp__datechip">
                  <div className="month">{l.monthAbbr}</div>
                  <div className="day">{l.dayNum}</div>
                </div>
                <div className="pp__rowinfo">
                  <b>{l.studentName} · {l.instruments[0] || 'Drum'} Lesson</b>
                  <small>{l.dateLabel} · {l.timeLabel}</small>
                  <div className="pd__lessoncoach">with Coach {l.coachName}</div>
                </div>
                <span className="pp__badge pp__badge--confirmed">Confirmed</span>
              </div>
            ))}
          </div>
        </div>

        {/* Payments */}
        <div className="pd__dashboardcard">
          <div className="pd__dashhead">
            <span className="pd__dashtitle">Payments</span>
          </div>
          <div className="pd__paytotal">{peso(stats.unpaid)}</div>
          <p className="pd__paysub">
            {unpaidLessons.length === 0
              ? "You're all paid up!"
              : 'Hand cash to the coach after each lesson.'}
          </p>
          <div className="pd__paylist" role="region" aria-label="Unpaid lessons" tabIndex={0}>
            {unpaidLessons.map(l => (
              <div key={l.id} className="pd__payrow">
                <div>
                  <span>{l.dateLabel}</span>
                  <small>{l.studentName} · Pay Coach {l.coachName}</small>
                </div>
                <b>{peso(l.amount)}</b>
              </div>
            ))}
          </div>
          {stats.unpaid > 0 && (
            <button className="pd__viewpay" onClick={() => navigate('/parent/payments')}>
              View Payments
            </button>
          )}
        </div>
      </div>
    </div>
  );
}