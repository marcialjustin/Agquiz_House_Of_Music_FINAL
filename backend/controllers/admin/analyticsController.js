const analyticsService = require('../../services/admin/analyticsService');

const wrap = fn => async (req, res, next) => {
  try { res.json({ success: true, ...(await fn(req)) }); } catch (err) { next(err); }
};

// Default to current month
function defaultRange() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const last = new Date(y, now.getMonth() + 1, 0).getDate();
  return { from: `${y}-${m}-01`, to: `${y}-${m}-${last}` };
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

exports.getAnalytics = wrap(async req => {
  const { tab } = req.query;
  const { from, to } = req.query.from && req.query.to
    ? { from: req.query.from, to: req.query.to }
    : defaultRange();

  let chartFrom = from;
  let chartTo = to;
  if (req.query.chartFrom && req.query.chartTo) {
    chartFrom = req.query.chartFrom;
    chartTo = req.query.chartTo;
    const days = (new Date(`${chartTo}T00:00:00Z`) - new Date(`${chartFrom}T00:00:00Z`)) / 86400000 + 1;
    if (!validDate(chartFrom) || !validDate(chartTo) || days < 1 || days > 160) {
      throw Object.assign(new Error('Choose a valid analytics chart period.'), { status: 400 });
    }
  }

  let coachId = null;
  if (req.query.coachId !== undefined && req.query.coachId !== '') {
    coachId = Number(req.query.coachId);
    if (!Number.isInteger(coachId) || coachId <= 0) {
      throw Object.assign(new Error('Choose a valid coach.'), { status: 400 });
    }
  }

  if (tab === 'payments') {
    const data = await analyticsService.getPayments(from, to, chartFrom, chartTo, coachId);
    return { tab, from, to, ...data };
  }
  if (tab === 'ratings') {
    const data = await analyticsService.getRatings(coachId);
    return { tab, from, to, ...data };
  }
  // default: bookings
  const data = await analyticsService.getBookings(from, to, chartFrom, chartTo, coachId);
  return { tab: 'bookings', from, to, ...data };
});