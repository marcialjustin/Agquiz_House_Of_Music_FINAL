// Database queries for the coach schedule grid
const db = require('../../config/db');

/**
 * Returns all lessons for a given coach_id within a date range.
 * Each row gives the coach_id, the date, and the starting hour.
 */
exports.bookedHoursInRange = async (coachIds, dateFrom, dateTo) => {
  if (!coachIds.length) return [];
  const marks = coachIds.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT coach_id, DATE_FORMAT(starts_at, '%Y-%m-%d') AS date, HOUR(starts_at) AS hour
     FROM lessons
     WHERE status != 'cancelled'
       AND coach_id IN (${marks})
       AND DATE(starts_at) BETWEEN ? AND ?`,
    [...coachIds, dateFrom, dateTo]
  );
  return rows;
};

exports.coachSlotsInRange = async (coachIds, dateFrom, dateTo) => {
  if (!coachIds.length) return [];
  const marks = coachIds.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT id, coach_id, DATE_FORMAT(slot_date, '%Y-%m-%d') AS date,
       HOUR(start_time) AS hour,
       TIME_FORMAT(start_time, '%H:%i') AS start_time,
       TIME_FORMAT(end_time, '%H:%i') AS end_time,
       COALESCE(is_booked, 0) AS is_booked
     FROM coach_available_slots
     WHERE coach_id IN (${marks}) AND slot_date BETWEEN ? AND ?
     ORDER BY slot_date, start_time`,
    [...coachIds, dateFrom, dateTo]
  );
  return rows;
};

/**
 * Returns approved band bookings within a date range (they block the whole band).
 */
exports.bandBookingsInRange = async (dateFrom, dateTo) => {
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(starts_at, '%Y-%m-%d') AS date, HOUR(starts_at) AS hour
     FROM band_bookings
     WHERE status = 'approved'
       AND DATE(starts_at) BETWEEN ? AND ?`,
    [dateFrom, dateTo]
  );
  return rows;
};