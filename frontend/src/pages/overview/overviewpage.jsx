import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api } from '../../../services/api.js';
import './overviewpage.css';

const peso = n => `₱${Number(n).toLocaleString('en-PH')}`;

function OverviewSparkline({ points, color }) {
  const width = 150;
  const height = 46;
  const padding = 3;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const coordinates = points.map((value, index) => {
    const x = padding + (index / Math.max(points.length - 1, 1)) * (width - padding * 2);
    const y = max === min
      ? height / 2
      : height - padding - ((value - min) / (max - min)) * (height - padding * 2);
    return `${x},${y}`;
  }).join(' ');

  return (
    <svg className={`ov__sparkline ov__sparkline--${color}`} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={coordinates} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function OverviewMetricCard({ card }) {
  const changeClass = card.change > 0 ? 'up' : card.change < 0 ? 'down' : 'same';
  const changeLabel = card.change === null
    ? ''
    : `${card.change > 0 ? '↑' : card.change < 0 ? '↓' : '→'} ${Math.abs(card.change).toFixed(1)}%`;
  const value = card.format === 'peso' ? peso(card.value) : Number(card.value).toLocaleString('en-PH');

  return (
    <article className="ov__metric">
      <div className="ov__metrichead">
        <span className="ov__metriclabel">{card.label}</span>
        {card.change !== null && (
          <span className={`ov__metricchange ov__metricchange--${changeClass}`} title="Compared with last month">
            {changeLabel}
          </span>
        )}
      </div>
      <div className="ov__metricbody">
        <div className="ov__metricnumber">
          <strong>{value}</strong>
          <span>{card.change === null ? 'No previous month to compare' : 'This month'}</span>
        </div>
        <OverviewSparkline points={card.trend} color={card.color} />
      </div>
    </article>
  );
}

export default function OverviewPage() {
  const { setAlerts } = useOutletContext();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/admin/overview')
      .then(response => {
        if (!Array.isArray(response.analyticsCards) || !Array.isArray(response.attention)) {
          throw new Error('Overview data is outdated. Restart the backend, then refresh this page.');
        }
        setData(response);
        setAlerts(response.attention.length);
      })
      .catch(e => setError(e.message));
  }, [setAlerts]);

  if (error) return <p className="ov__alert" role="alert">{error}</p>;
  if (!data) return <p className="ov__muted">Loading overview...</p>;

  const { analyticsCards, attention } = data;

  return (
    <div className="ov">
      <div className="ov__eyebrow">Overview</div>
      <h1>Studio Overview</h1>
      <p className="ov__sub">What needs your attention, and how the month is going.</p>

      <div className="ov__glancehead">
        <h2>Studio Performance</h2>
        <Link to="/admin/analytics" className="ov__link">View all analytics →</Link>
      </div>
      <div className="ov__stats">
        {analyticsCards.map(card => <OverviewMetricCard key={card.key} card={card} />)}
      </div>

      <section className="ov__card ov__attention">
        <div className="ov__attentionhead">
          <div>
            <div className="ov__attentioneyebrow">Priority Queue</div>
            <h2 className="ov__cardtitle">Needs Attention</h2>
          </div>
        </div>
        {attention.length === 0 && <div className="ov__row ov__row--empty">Nothing needs your attention right now.</div>}
        {attention.map((a, index) => (
          <div className={`ov__row ${index === 0 ? 'ov__row--priority' : ''}`} key={a.id}>
            <div><b>{a.title}</b><small>{a.detail}</small></div>
            <div className="ov__acts">
              {a.actions.map(x => <Link key={x.label} to={x.to} className={`ov__btn ${x.primary ? 'ov__btn--p' : ''}`}>{x.label}</Link>)}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}