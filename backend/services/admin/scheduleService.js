const coachModel = require('../../models/admin/coachModel');
const scheduleModel = require('../../models/admin/scheduleModel');
const { getManilaDateTime } = require('../../utils/dateTime');

const BASE_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const pad = n => String(n).padStart(2, '0');
const formatIsoDate = date =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Given an ISO week-start date (Monday), return the 7 dates of that week.
 */
function weekDates(weekStart) {
  const base = new Date(`${weekStart}T12:00:00`);
  const result = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    result.push(formatIsoDate(d));
  }
  return result;
}

/**
 * Returns the ISO date of the Monday of the week containing the given date.
 */
function toMonday(isoDate) {
  const d = new Date(`${isoDate}T12:00:00`);
  const dow = d.getDay(); // 0=Sun
  const diff = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diff);
  return formatIsoDate(d);
}

exports.getWeek = async ({ weekStart }) => {
  const monday = weekStart ? toMonday(weekStart) : toMonday(getManilaDateTime().date);
  const dates = weekDates(monday);
  const dateFrom = dates[0];
  const dateTo = dates[6];

  // Get all active, registered coaches who are in the band
  const bandCoaches = await coachModel.listBand();
  const coachIds = bandCoaches.map(c => c.id);

  const [bookedRows, bandRows, slotRows] = await Promise.all([
    scheduleModel.bookedHoursInRange(coachIds, dateFrom, dateTo),
    scheduleModel.bandBookingsInRange(dateFrom, dateTo),
    scheduleModel.coachSlotsInRange(coachIds, dateFrom, dateTo)
  ]);

  // Build lookup: { coachId: { 'YYYY-MM-DD': Set<hour> } }
  const coachBooked = {};
  coachIds.forEach(id => { coachBooked[id] = {}; });
  bookedRows.forEach(r => {
    if (!coachBooked[r.coach_id]) coachBooked[r.coach_id] = {};
    if (!coachBooked[r.coach_id][r.date]) coachBooked[r.coach_id][r.date] = new Set();
    coachBooked[r.coach_id][r.date].add(Number(r.hour));
  });

  // Build lookup: { 'YYYY-MM-DD': Set<hour> } for band bookings
  const bandBooked = {};
  bandRows.forEach(r => {
    if (!bandBooked[r.date]) bandBooked[r.date] = new Set();
    bandBooked[r.date].add(Number(r.hour));
  });

  const coachSlots = {};
  slotRows.forEach(slot => {
    if (!coachSlots[slot.coach_id]) coachSlots[slot.coach_id] = {};
    if (!coachSlots[slot.coach_id][slot.date]) coachSlots[slot.coach_id][slot.date] = {};
    if (!coachSlots[slot.coach_id][slot.date][Number(slot.hour)]) {
      coachSlots[slot.coach_id][slot.date][Number(slot.hour)] = [];
    }
    coachSlots[slot.coach_id][slot.date][Number(slot.hour)].push(slot);
  });

  const hours = [...new Set([
    ...BASE_HOURS,
    ...bookedRows.map(row => Number(row.hour)),
    ...bandRows.map(row => Number(row.hour)),
    ...slotRows.map(row => Number(row.hour))
  ])].sort((a, b) => a - b);

  // Build the grid
  const days = dates.map(date => {
    const d = new Date(`${date}T12:00:00`);
    const dayLabel = d.toLocaleDateString('en-PH', { weekday: 'short', day: 'numeric' }); // "Mon 9"

    const dayHours = [];
    for (const h of hours) {
      const timeLabel = `${pad(h)}:00`;
      const coaches = bandCoaches.map(c => {
        const slots = coachSlots[c.id]?.[date]?.[h] || [];
        const lessonBooked = coachBooked[c.id]?.[date]?.has(h);
        const bandIsBooked = bandBooked[date]?.has(h);
        const availableSlots = lessonBooked || bandIsBooked
          ? []
          : slots.filter(slot => Number(slot.is_booked) !== 1);
        const isBooked = lessonBooked || bandIsBooked ||
          slots.some(slot => Number(slot.is_booked) === 1);
        return {
          id: c.id,
          name: c.name,
          booked: isBooked,
          available: availableSlots.length > 0,
          slots: availableSlots.map(slot => ({
            id: slot.id,
            startTime: slot.start_time,
            endTime: slot.end_time
          }))
        };
      });
      const allFree = coaches.length > 0 && coaches.every(c => !c.booked);
      dayHours.push({ hour: h, timeLabel, endLabel: `${pad(h + 1)}:00`, coaches, allFree });
    }

    return { date, dayLabel, hours: dayHours };
  });

  return {
    weekStart: monday,
    weekEnd: dates[6],
    coaches: bandCoaches,
    days
  };
};