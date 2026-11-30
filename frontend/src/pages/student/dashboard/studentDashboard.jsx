import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../services/api.js';
import { getSession } from '../../../services/auth.js';
import './studentDashboard.css';

const getUpcoming = data => [...(data.lessons || []), ...(data.bandBookings || [])]
  .sort((a, b) => new Date(a.startsAtLocal) - new Date(b.startsAtLocal));

export default function StudentDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const firstName = (getSession()?.user?.name || 'Student').split(' ')[0];

  useEffect(() => {
    api.get('/student/dashboard').then(setData).catch(err => setError(err.message));
  }, []);

  if (error) return <div className="sd"><p className="sd__alert" role="alert">{error}</p></div>;
  if (!data) return <div className="sd"><p className="sd__muted">Loading your dashboard…</p></div>;

  const upcoming = getUpcoming(data);
  const nextLesson = upcoming[0];
  const unpaidCount = (data.lessons || []).filter(lesson => lesson.paymentStatus === 'unpaid').length;

  return (
    <main className="sd">
      <header className="sd__header">
        <div>
          <p className="sd__eyebrow">STUDENT HOME</p>
          <h1>Welcome back, {firstName}!</h1>
          <p className="sd__sub">Here’s what’s coming up at the studio.</p>
        </div>
        <Link className="sd__button" to="/student/book">Book a session</Link>
      </header>

      <section className="sd__stats" aria-label="Lesson summary">
        <article className="sd__stat">
          <span>Upcoming sessions</span>
          <strong>{upcoming.length}</strong>
        </article>
        <article className="sd__stat">
          <span>Unpaid lessons</span>
          <strong>{unpaidCount}</strong>
        </article>
      </section>

      <section className="sd__section">
        <div className="sd__sectionhead">
          <div>
            <p className="sd__eyebrow">COMING UP</p>
            <h2>Next session</h2>
          </div>
          <Link className="sd__textlink" to="/student/lessons">View all lessons</Link>
        </div>
        {nextLesson ? (
          <article className="sd__lesson">
            <div className="sd__date">
              <span>{nextLesson.monthAbbr}</span>
              <strong>{nextLesson.dayNum}</strong>
            </div>
            <div className="sd__lessoninfo">
              <strong>
                {nextLesson.lessonType === 'band'
                  ? `Studio Band · ${nextLesson.bandName}`
                  : `${nextLesson.instruments?.[0] || 'Drum'} lesson`}
              </strong>
              <span>{nextLesson.dateLabel} · {nextLesson.timeLabel}</span>
              <span>{nextLesson.coachName}</span>
            </div>
            {nextLesson.paymentStatus && (
              <span className={`sd__badge sd__badge--${nextLesson.paymentStatus}`}>
                {nextLesson.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
              </span>
            )}
          </article>
        ) : (
          <p className="sd__empty">No upcoming sessions. Book a lesson to get started.</p>
        )}
      </section>
    </main>
  );
}
