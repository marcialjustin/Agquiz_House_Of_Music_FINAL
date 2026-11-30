const db = require('../../config/db');
const lessonInstrumentModel = require('../shared/lessonInstrumentModel');
const { lessonInstruments } = require('../../utils/instruments');
const { isWithinRescheduleCutoff } = require('../../utils/dateTime');

const localDate = dateTime => {
  const [year, month, day] = dateTime.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};
const fmtDate = dateTime => localDate(dateTime).toLocaleDateString('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric'
});
const fmtDateLong = dateTime => localDate(dateTime).toLocaleDateString('en-PH', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
});
const fmtTime = dateTime => {
  const [hour, minute] = dateTime.slice(11, 16).split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
};
const monthAbbr = dateTime => localDate(dateTime).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase();
const dayNum = dateTime => localDate(dateTime).getDate();

// Solo lessons for children matched by name in users table
exports.getForChildren = async (childNames) => {
  if (!childNames.length) return [];
  await lessonInstrumentModel.ensureColumn();
  const placeholders = childNames.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT l.id, l.student_id, l.coach_id, l.starts_at, l.ends_at,
       DATE_FORMAT(l.starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local,
       DATE_FORMAT(l.ends_at, '%Y-%m-%d %H:%i:%s') AS ends_at_local,
       l.status, l.payment_status, l.amount, l.instrument AS lesson_instrument,
       TRIM(CONCAT(s.first_name,' ',s.last_name)) AS student_name,
       s.first_name AS student_first_name, s.last_name AS student_last_name,
       TRIM(CONCAT_WS(' ', NULLIF(TRIM(c.first_name), ''), NULLIF(TRIM(c.last_name), ''))) AS coach_name,
       COALESCE(cp.instruments,'') AS instruments,
       'solo' AS lesson_type
     FROM lessons l
     JOIN users s ON s.id = l.student_id
     JOIN users c ON c.id = l.coach_id
     LEFT JOIN coach_profiles cp ON cp.user_id = l.coach_id
     WHERE (
         TRIM(CONCAT(s.first_name,' ',s.last_name)) IN (${placeholders})
         OR (s.first_name = s.last_name AND s.first_name IN (${placeholders}))
       )
       AND COALESCE(l.status, 'scheduled') <> 'cancelled'
     ORDER BY l.starts_at DESC`,
    [...childNames, ...childNames]
  );
  return rows.map(r => shapeLesson(r, r.student_first_name === r.student_last_name &&
    childNames.includes(r.student_first_name) ? r.student_first_name : r.student_name));
};

// Band bookings from admin where for_name matches a child name
exports.getBandBookingsForChildren = async (childNames) => {
  if (!childNames.length) return [];
  const placeholders = childNames.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT b.id, b.for_name AS student_name, b.starts_at, b.ends_at,
       DATE_FORMAT(b.starts_at, '%Y-%m-%d %H:%i:%s') AS starts_at_local,
       DATE_FORMAT(b.ends_at, '%Y-%m-%d %H:%i:%s') AS ends_at_local,
       b.status, b.note,
       TRIM(CONCAT(u.first_name,' ',u.last_name)) AS requester_name
     FROM band_bookings b
     JOIN users u ON u.id = b.requested_by
     WHERE b.for_name IN (${placeholders})
       AND b.status IN ('approved','completed')
     ORDER BY b.starts_at DESC`,
    childNames
  );
  return rows.map(r => ({
    id: `band-${r.id}`,
    bandBookingId: r.id,
    studentId: null,
    studentName: r.student_name,
    coachName: 'Studio Band',
    instruments: ['All instruments'],
    startsAt: r.starts_at,
    startsAtLocal: r.starts_at_local,
    endsAtLocal: r.ends_at_local,
    canReschedule: !isWithinRescheduleCutoff(r.starts_at_local),
    endsAt: r.ends_at,
    status: r.status === 'approved' ? 'scheduled' : 'completed',
    paymentStatus: 'unpaid',
    amount: 500,
    dateLabel: fmtDate(r.starts_at_local),
    dateLong: fmtDateLong(r.starts_at_local),
    timeLabel: `${fmtTime(r.starts_at_local)} – ${fmtTime(r.ends_at_local)}`,
    monthAbbr: monthAbbr(r.starts_at_local),
    dayNum: dayNum(r.starts_at_local),
    lessonType: 'band'
  }));
};

function shapeLesson(r, studentName) {
  return {
    id: r.id,
    studentId: r.student_id,
    studentName,
    coachId: r.coach_id,
    coachName: r.coach_name,
    instruments: lessonInstruments(r.lesson_instrument, r.instruments),
    startsAt: r.starts_at,
    startsAtLocal: r.starts_at_local,
    endsAtLocal: r.ends_at_local,
    canReschedule: !isWithinRescheduleCutoff(r.starts_at_local),
    endsAt: r.ends_at,
    status: r.status || 'scheduled',
    paymentStatus: r.payment_status,
    amount: Number(r.amount || 500),
    dateLabel: fmtDate(r.starts_at_local),
    dateLong: fmtDateLong(r.starts_at_local),
    timeLabel: `${fmtTime(r.starts_at_local)} – ${fmtTime(r.ends_at_local)}`,
    monthAbbr: monthAbbr(r.starts_at_local),
    dayNum: dayNum(r.starts_at_local),
    lessonType: 'solo'
  };
}

exports.getStats = async (childNames) => {
  if (!childNames.length) return { upcoming: 0, unpaid: 0, paid: 0 };
  const placeholders = childNames.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT
       SUM(CASE WHEN l.status='scheduled' AND l.starts_at > NOW() THEN 1 ELSE 0 END) AS upcoming,
       SUM(CASE WHEN l.payment_status='unpaid' AND l.status!='cancelled' THEN COALESCE(l.amount,500) ELSE 0 END) AS unpaid,
       SUM(CASE WHEN l.payment_status='paid' THEN COALESCE(l.amount,500) ELSE 0 END) AS paid
     FROM lessons l
     JOIN users s ON s.id = l.student_id
     WHERE (
       TRIM(CONCAT(s.first_name,' ',s.last_name)) IN (${placeholders})
       OR (s.first_name = s.last_name AND s.first_name IN (${placeholders}))
     )`,
    [...childNames, ...childNames]
  );
  return {
    upcoming: Number(rows[0].upcoming || 0),
    unpaid: Number(rows[0].unpaid || 0),
    paid: Number(rows[0].paid || 0)
  };
};