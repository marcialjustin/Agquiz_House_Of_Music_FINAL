const analyticsModel = require('../../models/admin/analyticsModel');
const bandBookingRatingModel = require('../../models/shared/bandBookingRatingModel');

/**
 * Returns the preceding period of equal length for comparison.
 * e.g. if from=2024-11-01, to=2024-11-30 → prev from=2024-10-02, prev to=2024-10-31
 */
function prevPeriod(from, to) {
  const f = new Date(`${from}T12:00:00`);
  const t = new Date(`${to}T12:00:00`);
  const days = Math.round((t - f) / 86400000) + 1;
  const pf = new Date(f); pf.setDate(f.getDate() - days);
  const pt = new Date(f); pt.setDate(f.getDate() - 1);
  const fmt = d => d.toLocaleDateString('en-CA');
  return { prevFrom: fmt(pf), prevTo: fmt(pt) };
}

function pct(curr, prev) {
  if (!prev) return curr > 0 ? 100 : 0;
  return Math.round(((curr - prev) / prev) * 100);
}

exports.getBookings = async (from, to, chartFrom = from, chartTo = to, coachId) => {
  const { prevFrom, prevTo } = prevPeriod(from, to);
  const [
    lessonDays, bandDays, chartLessonDays, chartBandDays, lessonPrev, bandPrev
  ] = await Promise.all([
    analyticsModel.lessonBookingsInRange(from, to, coachId),
    analyticsModel.bandBookingsInRange(from, to, coachId),
    analyticsModel.lessonBookingsInRange(chartFrom, chartTo, coachId),
    analyticsModel.bandBookingsInRange(chartFrom, chartTo, coachId),
    analyticsModel.lessonBookingsPrev(prevFrom, prevTo, coachId),
    analyticsModel.bandBookingsPrev(prevFrom, prevTo, coachId)
  ]);

  const totalLessons = lessonDays.reduce((s, r) => s + Number(r.total), 0);
  const totalBand = bandDays.reduce((s, r) => s + Number(r.total), 0);

  // Merge both series onto a single day axis
  const lessonMap = Object.fromEntries(chartLessonDays.map(r => [r.day, Number(r.total)]));
  const bandMap = Object.fromEntries(chartBandDays.map(r => [r.day, Number(r.total)]));
  const chartPoints = [];
  const endDate = new Date(`${chartTo}T00:00:00Z`);
  const currentDate = new Date(`${chartFrom}T00:00:00Z`);
  while (currentDate <= endDate) {
    const day = currentDate.toISOString().slice(0, 10);
    chartPoints.push({ day, lessons: lessonMap[day] || 0, band: bandMap[day] || 0 });
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  return {
    stats: {
      bookings: { value: totalLessons, change: pct(totalLessons, lessonPrev) },
      bandBookings: { value: totalBand, change: pct(totalBand, bandPrev) }
    },
    chart: chartPoints
  };
};

exports.getPayments = async (from, to, chartFrom = from, chartTo = to, coachId) => {
  const { prevFrom, prevTo } = prevPeriod(from, to);
  const [curr, prev, days] = await Promise.all([
    analyticsModel.paymentStatsSummary(from, to, coachId),
    analyticsModel.paymentStatsSummary(prevFrom, prevTo, coachId),
    analyticsModel.paymentsInRange(chartFrom, chartTo, coachId)
  ]);

  const chartPoints = days.map(r => ({ day: r.day, solo: Number(r.solo), band: Number(r.band) }));

  return {
    stats: {
      solo: { value: curr.solo, change: pct(curr.solo, prev.solo) },
      band: { value: curr.band, change: pct(curr.band, prev.band) }
    },
    chart: chartPoints
  };
};

exports.getRatings = async coachId => {
  const includeBandRatings = !coachId;
  if (includeBandRatings) await bandBookingRatingModel.ensureTable();

  const emptyBandSummary = {
    overall: null,
    teaching: null,
    punctuality: null,
    communication: null,
    encouragement: null,
    total: 0
  };
  const [curr, byCoach, comments, bandSummary, bandComments] = await Promise.all([
    analyticsModel.ratingsSummaryAllTime(coachId),
    analyticsModel.ratingsByCoach(coachId),
    analyticsModel.recentCommentsAllTime(3, coachId),
    includeBandRatings ? analyticsModel.bandRatingsSummaryAllTime() : emptyBandSummary,
    includeBandRatings ? analyticsModel.recentBandCommentsAllTime(3) : []
  ]);

  const soloCount = Number(curr.total || 0);
  const bandCount = Number(bandSummary.total || 0);
  const combinedCount = soloCount + bandCount;
  const combinedAverage = key => {
    if (combinedCount === 0) return null;
    const soloTotal = soloCount ? Number(curr[key] || 0) * soloCount : 0;
    const bandTotal = bandCount ? Number(bandSummary[key] || 0) * bandCount : 0;
    return Number(((soloTotal + bandTotal) / combinedCount).toFixed(2));
  };

  const coachRows = byCoach.map(r => ({
    id: r.coach_id,
    name: r.name,
    soloOverall: r.overall === null ? null : Number(r.overall),
    soloCount: Number(r.count),
    bandOverall: bandCount ? Number(bandSummary.overall) : null,
    bandCount
  }));

  const recentComments = [...comments, ...bandComments]
    .map(r => ({
      rater: r.rater,
      coach: r.coach,
      stars: Number(r.stars),
      comment: r.comment,
      createdAt: r.created_at
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 3);

  return {
    stats: {
      average: { value: combinedAverage('overall'), delta: null },
      teaching: { value: combinedAverage('teaching'), delta: null },
      punctuality: { value: combinedAverage('punctuality'), delta: null },
      communication: { value: combinedAverage('communication'), delta: null },
      encouragement: { value: combinedAverage('encouragement'), delta: null }
    },
    coachRows,
    recentComments
  };
};