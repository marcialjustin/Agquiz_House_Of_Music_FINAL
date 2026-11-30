import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../services/api.js';
import './analyticsPage.css';

const peso = n => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function analyticsDateRange(interval) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);

  if (interval === 'weekly') {
    from.setDate(from.getDate() - ((from.getDay() + 6) % 7));
  } else if (interval === 'monthly') {
    from.setDate(1);
  }

  const to = new Date(from);
  if (interval === 'daily') to.setDate(to.getDate() + 4);
  if (interval === 'weekly') to.setDate(to.getDate() + 34);
  if (interval === 'monthly') {
    to.setMonth(to.getMonth() + 5, 0);
  }

  return { from: dateKey(from), to: dateKey(to) };
}

// --- SVG Line Chart ---
function LineChart({ points, keys, colors, height = 170, categorical = false, weekly = false }) {
  if (!points || points.length === 0) return <div className="an__chartempty">No data for this period.</div>;
  const W = 560;
  const H = height;
  const pad = { top: 10, right: 10, bottom: categorical ? (weekly ? 42 : 24) : 28, left: 44 };
  const xw = W - pad.left - pad.right;
  const xh = H - pad.top - pad.bottom;

  const allVals = points.flatMap(p => keys.map(k => Number(p[k] || 0)));
  const maxVal = Math.max(...allVals, 1);

  const x = i => categorical
    ? pad.left + ((i + 0.5) / points.length) * xw
    : pad.left + (i / Math.max(points.length - 1, 1)) * xw;
  const y = v => pad.top + xh - (v / maxVal) * xh;

  const polyline = (key, i) => {
    if (points.length === 1) {
      const cx = x(0); const cy = y(Number(points[0][key] || 0));
      return <circle key={key} cx={cx} cy={cy} r={4} fill={colors[i]} />;
    }
    const pts = points.map((p, j) => `${x(j)},${y(Number(p[key] || 0))}`).join(' ');
    return <polyline key={key} points={pts} fill="none" stroke={colors[i]} strokeWidth={2} strokeDasharray={i > 0 ? '5,4' : undefined} />;
  };

  const labelIndexes = categorical
    ? points.map((_, index) => index)
    : [0, Math.floor(points.length / 2), points.length - 1].filter((value, i, all) => all.indexOf(value) === i && value < points.length);
  const xLabels = labelIndexes.map(i => {
    const label = points[i].labels || points[i].label || (points[i].day ? points[i].day.slice(5) : '');
    return { i, labels: Array.isArray(label) ? label : [label] };
  });

  // Y gridlines
  const ySteps = [0, 0.25, 0.5, 0.75, 1].map(f => ({ v: Math.round(maxVal * f), y: y(Math.round(maxVal * f)) }));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="an__chart" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      {ySteps.map((s, i) => (
        <g key={i}>
          <line x1={pad.left} y1={s.y} x2={W - pad.right} y2={s.y} stroke="#e4e7f0" strokeWidth={1} />
          <text x={pad.left - 4} y={s.y + 4} textAnchor="end" fontSize={categorical ? 8 : 10} fill="#9aaabb">{s.v}</text>
        </g>
      ))}
      {keys.map((k, i) => polyline(k, i))}
      {xLabels.map(({ i, labels }) => (
        <text key={i} x={x(i)} y={categorical ? H - (labels.length > 1 ? 22 : 12) : H - 4} textAnchor="middle" fontSize={categorical ? 8 : 10} fill="#9aaabb">
          {labels.map((label, line) => (
            <tspan key={line} x={x(i)} dy={line === 0 ? 0 : 12}>{label}</tspan>
          ))}
        </text>
      ))}
    </svg>
  );
}

function groupAnalyticsPoints(points, interval, from, to) {
  const pointsByDay = new Map((points || []).map(point => [point.day, point]));
  const completePoints = [];
  const currentDate = new Date(`${from}T00:00:00`);
  const endDate = new Date(`${to}T00:00:00`);
  while (currentDate <= endDate) {
    const day = dateKey(currentDate);
    completePoints.push(pointsByDay.get(day) || { day, lessons: 0, band: 0 });
    currentDate.setDate(currentDate.getDate() + 1);
  }

  const groups = new Map();
  completePoints.forEach((point, index) => {
    const date = new Date(`${point.day}T00:00:00Z`);
    const key = interval === 'monthly'
      ? point.day.slice(0, 7)
      : interval === 'weekly'
        ? `week-${Math.floor(index / 7)}`
        : point.day;

    if (!groups.has(key)) {
      const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(date);
      const dayNumber = date.getUTCDate();
      const weekEnd = new Date(date);
      weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
      const weekEndMonth = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(weekEnd);
      groups.set(key, {
        labels: interval === 'monthly'
          ? [monthName]
          : interval === 'weekly'
            ? [`${monthName} ${dayNumber} -`, `${weekEndMonth} ${weekEnd.getUTCDate()}`]
            : [`${monthName} ${dayNumber}`],
        title: interval === 'monthly'
          ? monthName
          : interval === 'weekly'
            ? `${monthName} ${dayNumber} - ${weekEndMonth} ${weekEnd.getUTCDate()}`
            : `${monthName} ${dayNumber}`,
        solo: 0,
        band: 0
      });
    }

    const group = groups.get(key);
    group.solo += Number(point.lessons || 0);
    group.band += Number(point.band || 0);
  });
  return [...groups.values()];
}

function GroupedBarChart({ buckets, interval }) {
  if (!buckets.length) return <div className="an__chartempty">No data for this period.</div>;
  const W = 560;
  const H = 200;
  const pad = { top: 10, right: 10, bottom: interval === 'weekly' ? 42 : 24, left: 44 };
  const xw = W - pad.left - pad.right;
  const xh = H - pad.top - pad.bottom;
  const maxVal = Math.max(...buckets.flatMap(point => [point.solo, point.band]), 1);
  const scaleBase = Math.pow(10, Math.floor(Math.log10(maxVal / 4)));
  const step = maxVal <= 4
    ? 1
    : [1, 2, 5, 10].find(multiplier => multiplier * scaleBase >= maxVal / 4) * scaleBase;
  const axisMax = step * 4;
  const groupWidth = xw / buckets.length;
  const barWidth = Math.min(12, groupWidth * 0.32);
  const barGap = Math.min(4, groupWidth * 0.08);
  const y = value => pad.top + xh - (value / axisMax) * xh;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="an__chart" role="img" aria-label="Solo and band bookings over time">
      {Array.from({ length: 5 }, (_, i) => {
        const value = step * i;
        const lineY = y(value);
        return (
          <g key={i}>
            <line x1={pad.left} y1={lineY} x2={W - pad.right} y2={lineY} stroke="#e4e7f0" strokeWidth={1} />
            <text x={pad.left - 4} y={lineY + 4} textAnchor="end" fontSize={8} fill="#9aaabb">{value}</text>
          </g>
        );
      })}
      {buckets.map((point, index) => {
        const center = pad.left + (index + 0.5) * groupWidth;
        const firstX = center - barWidth - barGap / 2;
        const secondX = center + barGap / 2;
        const baseline = pad.top + xh;
        const soloHeight = point.solo === 0 ? 2 : baseline - y(point.solo);
        const bandHeight = point.band === 0 ? 2 : baseline - y(point.band);
        return (
          <g key={`${point.title}-${index}`}>
            <title>{`${point.title}: ${point.solo} solo, ${point.band} band`}</title>
            <rect x={firstX} y={baseline - soloHeight} width={barWidth} height={soloHeight} fill="#1c2456" opacity={point.solo === 0 ? 0.4 : 1} />
            <rect x={secondX} y={baseline - bandHeight} width={barWidth} height={bandHeight} fill="#f0b429" opacity={point.band === 0 ? 0.4 : 1} />
          </g>
        );
      })}
      {buckets.map((point, index) => (
        <text key={index} x={pad.left + (index + 0.5) * groupWidth} y={H - (point.labels.length > 1 ? 22 : 12)} textAnchor="middle" fontSize={8} fill="#9aaabb">
          {point.labels.map((label, line) => (
            <tspan key={line} x={pad.left + (index + 0.5) * groupWidth} dy={line === 0 ? 0 : 12}>{label}</tspan>
          ))}
        </text>
      ))}
    </svg>
  );
}

// --- Stat card ---
function StatCard({ label, value, change, format = 'number', primary = false }) {
  const display = value === null ? '—' : format === 'peso' ? peso(value) : format === 'rating' ? (value?.toFixed(1) || '—') : value;
  const up = change > 0;
  const down = change < 0;
  return (
    <div className={`an__stat${primary ? ' an__stat--primary' : ''}`}>
      <div className="an__statlabel">{label}</div>
      <div className="an__statval">{display}</div>
      {change !== undefined && change !== null && (
        <div className={`an__delta ${up ? 'up' : down ? 'down' : ''}`}>
          {up ? '↑' : down ? '↓' : '—'} {Math.abs(change)}{format === 'rating' ? '' : '%'} vs prev period
        </div>
      )}
      {(change === undefined || change === null) && <div className="an__delta an__delta--empty" aria-hidden="true" />}
    </div>
  );
}

function AnalyticsOverview({ data, interval, from, to }) {
  if (!data?.bookings || !data?.payments) return <p className="an__muted">Loading analytics data…</p>;
  const { bookings, payments } = data;
  const bookingBuckets = groupAnalyticsPoints(bookings.chart, interval, from, to);
  const earningsPoints = groupAnalyticsPoints(
    payments.chart.map(point => ({ day: point.day, lessons: point.solo, band: point.band })),
    interval,
    from,
    to
  ).map(point => ({ labels: point.labels, solo: point.solo, band: point.band }));
  const legend = (
    <div className="an__legend">
      <span className="an__legenditem">
        <span className="an__legendmark an__legendmark--solo" aria-hidden="true" />
        Solo
      </span>
      <span className="an__legenditem">
        <span className="an__legendmark an__legendmark--band" aria-hidden="true" />
        Band
      </span>
    </div>
  );

  return (
    <div className="an__content">
      <div className="an__statrow an__statrow--four">
        <StatCard label="Solo bookings" value={bookings.stats.bookings.value} change={bookings.stats.bookings.change} primary />
        <StatCard label="Band bookings" value={bookings.stats.bandBookings.value} change={bookings.stats.bandBookings.change} />
        <StatCard label="Solo payments" value={payments.stats.solo.value} change={payments.stats.solo.change} format="peso" />
        <StatCard label="Band payments" value={payments.stats.band.value} change={payments.stats.band.change} format="peso" />
      </div>
      <div className="an__splitlayout">
        <section className="an__card an__card--pad an__trendcard">
          <div className="an__trendhead">
            <h3>Bookings Over Time</h3>
          </div>
          {legend}
          <GroupedBarChart buckets={bookingBuckets} interval={interval} />
        </section>
        <section className="an__card an__card--pad an__trendcard">
          <div className="an__trendhead">
            <h3>Earnings Over Time (₱)</h3>
          </div>
          {legend}
          <LineChart points={earningsPoints} keys={['solo', 'band']} colors={['#1c2456', '#f0b429']} height={200} categorical weekly={interval === 'weekly'} />
        </section>
      </div>
    </div>
  );
}

function CoachRatingsChart({ rows }) {
  const series = [
    { key: 'solo', label: 'Solo', color: 'solo' },
    { key: 'band', label: 'Band', color: 'band' }
  ];
  const studioBandRow = rows.find(row => String(row.id) === 'studio-band');
  const coachRows = rows
    .filter(row => String(row.id) !== 'studio-band')
    .map(row => {
      const rowBandCount = Number(row.bandCount || 0);
      return {
        ...row,
        soloOverall: row.soloOverall ?? row.overall ?? null,
        soloCount: Number(row.soloCount ?? row.count ?? 0),
        bandOverall: rowBandCount > 0 ? Number(row.bandOverall) : studioBandRow?.bandOverall ?? null,
        bandCount: rowBandCount || Number(studioBandRow?.bandCount || 0)
      };
    });

  return (
    <div className="an__ratingchart">
      <div className="an__legend">
        {series.map(item => (
          <span key={item.key} className="an__legenditem">
            <span className={`an__legendmark an__legendmark--${item.color}`} aria-hidden="true" />
            {item.label}
          </span>
        ))}
      </div>
      <p className="an__muted">The Band rating is shared across the team and shown below each coach&apos;s Solo rating.</p>
      <div className="an__ratingaxis">
        <span>Coach</span>
        <div className="an__ratingaxislabels" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map(value => <span key={value}>{value}</span>)}
        </div>
      </div>
      {coachRows.map(row => {
        const values = {
          solo: row.soloCount > 0 ? row.soloOverall : null,
          band: row.bandCount > 0 ? row.bandOverall : null
        };
        const counts = { solo: row.soloCount, band: row.bandCount };
        return (
          <div className="an__ratingrow" key={row.id}>
            <div className="an__ratingcoach" title={row.name}>{row.name}</div>
            <div className="an__ratingseries">
              {series.map(item => {
                const value = values[item.key];
                const count = counts[item.key];
                return (
                  <div className="an__ratingline" key={item.key}>
                    <span className="an__ratinglabel">{item.label}</span>
                    <div className="an__ratingtrack" aria-label={`${item.label}: ${value === null ? 'no ratings' : `${value.toFixed(1)} out of 5`}`}>
                      {value !== null && (
                        <span
                          className={`an__ratingfill an__ratingfill--${item.color}`}
                          style={{ width: `${Math.min(100, Math.max(0, value / 5 * 100))}%` }}
                        />
                      )}
                    </div>
                    <b className="an__ratingvalue">
                      {value === null ? '—' : `${value.toFixed(1)} · ${count}`}
                    </b>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---- Ratings tab ----
function RatingsTab({ data }) {
  if (!data) return null;
  const { stats, coachRows, recentComments } = data;
  if (!stats || !Array.isArray(coachRows)) {
    return <p className="an__alert" role="alert">Ratings data could not be displayed. Refresh the page and try again.</p>;
  }
  const fmtDelta = d => d === null ? null : d;
  return (
    <div className="an__content">
      <div className="an__statrow an__statrow--five">
        <StatCard label="Average rating" value={stats.average?.value ?? null} change={fmtDelta(stats.average?.delta)} format="rating" primary />
        <StatCard label="Teaching" value={stats.teaching?.value ?? null} change={fmtDelta(stats.teaching?.delta)} format="rating" />
        <StatCard label="Punctuality" value={stats.punctuality?.value ?? null} change={fmtDelta(stats.punctuality?.delta)} format="rating" />
        <StatCard label="Communication" value={stats.communication?.value ?? null} change={fmtDelta(stats.communication?.delta)} format="rating" />
        <StatCard label="Encouragement" value={stats.encouragement?.value ?? null} change={fmtDelta(stats.encouragement?.delta)} format="rating" />
      </div>
      <div className="an__splitlayout an__splitlayout--ratings">
        <section className="an__card an__card--pad an__trendcard">
          <div className="an__trendhead">
            <h3>Coach &amp; Band Ratings Overview</h3>
          </div>
          {coachRows.length === 0
            ? <p className="an__empty">No coaches available.</p>
            : (
              <div className="an__ratingchart-scroll" role="region" aria-label="Coach and band ratings" tabIndex={0}>
                <CoachRatingsChart rows={coachRows} />
              </div>
            )}
        </section>
        <section className="an__card an__card--pad an__trendcard">
          <div className="an__trendhead">
            <h3>Recent Comments</h3>
          </div>
          {Array.isArray(recentComments) && recentComments.length > 0 ? (
            <div className="an__comments" role="region" aria-label="Recent rating comments" tabIndex={0}>
              {recentComments.map((c, i) => (
                <div key={i} className="an__comment">
                  <div className="an__commentstars">{'★'.repeat(c.stars)}{'☆'.repeat(5 - c.stars)}</div>
                  <p className="an__commenttext">"{c.comment}"</p>
                  <div className="an__commentmeta">{c.rater} → {c.coach}</div>
                </div>
              ))}
            </div>
          ) : <p className="an__empty">No recent comments.</p>}
        </section>
      </div>
    </div>
  );
}

// ---- Main page ----
export default function AnalyticsPage() {
  const [tab, setTab] = useState('overview');
  const [interval, setInterval] = useState('daily');
  const [coachId, setCoachId] = useState('');
  const [coaches, setCoaches] = useState([]);
  const [coachError, setCoachError] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);

  const { from, to } = analyticsDateRange(interval);

  const load = useCallback(() => {
    const currentRequestId = ++requestId.current;
    setError('');
    setLoading(true);
    const chartParams = `&chartFrom=${from}&chartTo=${to}`;
    const coachParam = tab === 'overview' && coachId
      ? `&coachId=${encodeURIComponent(coachId)}`
      : '';
    const request = tab === 'overview'
      ? Promise.all([
        api.get(`/admin/analytics?tab=bookings&from=${from}&to=${to}${chartParams}${coachParam}`),
        api.get(`/admin/analytics?tab=payments&from=${from}&to=${to}${chartParams}${coachParam}`)
      ]).then(([bookings, payments]) => ({ bookings, payments }))
      : api.get(`/admin/analytics?tab=${tab}&from=${from}&to=${to}${coachParam}`);
    request
      .then(d => {
        if (currentRequestId === requestId.current) {
          setData({ result: d, tab, from, to, interval });
        }
      })
      .catch(e => {
        if (currentRequestId === requestId.current) setError(e.message);
      })
      .finally(() => {
        if (currentRequestId === requestId.current) setLoading(false);
      });
  }, [tab, from, to, interval, coachId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    api.get('/admin/coaches')
      .then(response => {
        if (!Array.isArray(response.coaches)) throw new Error('Unable to load coach list.');
        if (active) setCoaches(response.coaches);
      })
      .catch(e => {
        if (active) setCoachError(e.message);
      });
    return () => { active = false; };
  }, []);

  const TABS = [['overview', 'Bookings & Payments'], ['ratings', 'Ratings']];
  const currentData = data?.tab === tab ? data : null;

  return (
    <div className="an">
      <div className="an__eyebrow">Analytics</div>
      <h1>Analytics</h1>
      <p className="an__sub">Bookings, payments, and ratings for your studio.</p>

      {/* Tabs */}
      <div className="an__tabbar">
        <div className="an__tabs" role="tablist">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key}
              className={`an__tab ${tab === key ? 'on' : ''}`}
              onClick={() => {
                if (key === tab) return;
                setError('');
                setLoading(true);
                setTab(key);
              }}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'overview' && (
          <div className="an__filters">
            <select className="an__coachselect" aria-label="Filter by coach" value={coachId} onChange={e => setCoachId(e.target.value)}>
              <option value="">All Coaches</option>
              {coaches.filter(coach => coach.status === 'active').map(coach => (
                <option key={coach.id} value={coach.id}>{coach.name}</option>
              ))}
            </select>
            <select className="an__rangesel" aria-label="Analytics time period" value={interval} onChange={e => setInterval(e.target.value)}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        )}
      </div>

      {error && <p className="an__alert" role="alert">{error}</p>}
      {coachError && <p className="an__alert" role="alert">{coachError}</p>}
      {loading && !currentData && <p className="an__muted">Loading analytics…</p>}

      {currentData && tab === 'overview' && <AnalyticsOverview
        data={currentData.result}
        interval={currentData.interval}
        from={currentData.from}
        to={currentData.to}
      />}
      {currentData && tab === 'ratings' && <RatingsTab data={currentData.result} />}
    </div>
  );
}