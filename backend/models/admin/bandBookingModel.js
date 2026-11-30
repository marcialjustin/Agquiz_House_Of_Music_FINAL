// Database queries for band bookings
const db = require('../../config/db');

let ensureCoachAssignmentPromise;

exports.ensureCoachAssignmentSchema = async () => {
  if (!ensureCoachAssignmentPromise) {
    ensureCoachAssignmentPromise = (async () => {
      const [columns] = await db.execute("SHOW COLUMNS FROM band_bookings LIKE 'coach_id'");
      if (!columns.length) {
        await db.execute('ALTER TABLE band_bookings ADD COLUMN coach_id INT NULL AFTER requested_by');
      }

      const [indexes] = await db.execute(
        "SHOW INDEX FROM band_bookings WHERE Key_name = 'idx_band_bookings_coach_starts_at'"
      );
      if (!indexes.length) {
        await db.execute('ALTER TABLE band_bookings ADD INDEX idx_band_bookings_coach_starts_at (coach_id, starts_at)');
      }

      const [statusColumns] = await db.execute("SHOW COLUMNS FROM band_bookings LIKE 'status'");
      if (statusColumns.length && !statusColumns[0].Type.includes("'expired'")) {
        await db.execute(
          "ALTER TABLE band_bookings MODIFY COLUMN status ENUM('pending','approved','declined','cancelled','expired') NOT NULL DEFAULT 'pending'"
        );
      }
    })();
  }

  try {
    await ensureCoachAssignmentPromise;
  } catch (error) {
    ensureCoachAssignmentPromise = null;
    throw error;
  }
};

const SELECT = `SELECT b.id, b.requested_by, TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS requester, u.role AS requester_role,
  b.for_name, DATE_FORMAT(b.starts_at, '%Y-%m-%d') AS date, DATE_FORMAT(b.starts_at, '%H:%i') AS start_time,
  DATE_FORMAT(b.ends_at, '%H:%i') AS end_time, b.status, b.note, b.decline_reason, b.suggestion,
  DATE_FORMAT(b.decided_at, '%Y-%m-%d') AS decided_on, (b.ends_at < NOW()) AS past
  FROM band_bookings b
  JOIN users u ON u.id = b.requested_by`;

exports.list = async (statuses, order = 'ASC') => {
  await exports.ensureCoachAssignmentSchema();
  const marks = statuses.map(() => '?').join(',');
  const dir = order === 'DESC' ? 'DESC' : 'ASC';
  return (await db.execute(`${SELECT} WHERE b.status IN (${marks}) ORDER BY b.starts_at ${dir}`, statuses))[0];
};

exports.findById = async (id, connection = db) => {
  await exports.ensureCoachAssignmentSchema();
  return (await connection.execute(`${SELECT} WHERE b.id = ? LIMIT 1`, [id]))[0][0] || null;
};

exports.findByIdForUpdate = async (id, connection) => {
  await exports.ensureCoachAssignmentSchema();
  return (await connection.execute(`${SELECT} WHERE b.id = ? LIMIT 1 FOR UPDATE`, [id]))[0][0] || null;
};

exports.counts = async () => {
  const [rows] = await db.execute('SELECT status, COUNT(*) AS total FROM band_bookings GROUP BY status');
  return Object.fromEntries(rows.map(r => [r.status, Number(r.total)]));
};

exports.expirePastPending = async now => {
  await exports.ensureCoachAssignmentSchema();
  const [result] = await db.execute(
    `UPDATE band_bookings
     SET status = 'expired', decline_reason = ?, decided_at = ?
     WHERE status = 'pending' AND starts_at <= ?`,
    ['Automatically expired because the requested start time passed before admin review.', now, now]
  );
  return result.affectedRows;
};

exports.create = async ({ requestedBy, forName, startsAt, endsAt, note, status }, connection = db) => {
  await exports.ensureCoachAssignmentSchema();
  const [r] = await connection.execute(
    'INSERT INTO band_bookings (requested_by, coach_id, for_name, starts_at, ends_at, note, status, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [requestedBy, null, forName, startsAt, endsAt, note || null, status, status === 'approved' ? new Date() : null]
  );
  return r.insertId;
};

exports.setStatus = async (id, status, declineReason = null, connection = db) => {
  await exports.ensureCoachAssignmentSchema();
  const decided = status === 'pending' ? null : new Date();
  if (status === 'approved') {
    await connection.execute('UPDATE band_bookings SET status = ?, decline_reason = ?, decided_at = ?, coach_id = NULL WHERE id = ?', [status, declineReason, decided, id]);
    return;
  }
  await connection.execute('UPDATE band_bookings SET status = ?, decline_reason = ?, decided_at = ? WHERE id = ?', [status, declineReason, decided, id]);
};

exports.setSuggestion = async (id, text) => {
  await db.execute('UPDATE band_bookings SET suggestion = ? WHERE id = ?', [text, id]);
};

exports.setSchedule = async (id, startsAt, endsAt, connection = db) => {
  await connection.execute(
    'UPDATE band_bookings SET starts_at = ?, ends_at = ? WHERE id = ?',
    [startsAt, endsAt, id]
  );
};

// Approved bookings that overlap a time range (they block the whole band)
exports.findOverlapping = async (startsAt, endsAt, excludeId = 0, connection = db) =>
  (await connection.execute("SELECT id FROM band_bookings WHERE status = 'approved' AND starts_at < ? AND ends_at > ? AND id <> ? FOR UPDATE", [endsAt, startsAt, excludeId]))[0];

exports.findCoachLessonConflicts = async (coachIds, startsAt, endsAt, connection = db) => {
  if (!coachIds.length) return [];
  const marks = coachIds.map(() => '?').join(',');
  return (await connection.execute(
    `SELECT DISTINCT coach_id FROM lessons
     WHERE COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed') AND coach_id IN (${marks})
       AND starts_at < ? AND ends_at > ? FOR UPDATE`,
    [...coachIds, endsAt, startsAt]
  ))[0];
};

// Hours already taken by approved bookings on a date, e.g. [14, 15]
exports.takenHours = async (date, excludeId = 0) => {
  const [booked] = await db.execute(
    "SELECT HOUR(starts_at) AS h FROM band_bookings WHERE status = 'approved' AND DATE(starts_at) = ? AND id <> ?",
    [date, excludeId]
  );
  const [reserved] = await db.execute(
    `SELECT HOUR(starts_at) AS h FROM band_availability_slots
     WHERE status = 'requested' AND COALESCE(booking_id, 0) <> ? AND DATE(starts_at) = ?`,
    [excludeId, date]
  );
  return [...booked, ...reserved].map(row => Number(row.h));
};

exports.takenCoachLessonHours = async (coachIds, date) => {
  if (!coachIds.length) return [];
  const marks = coachIds.map(() => '?').join(',');
  return (await db.execute(
    `SELECT DISTINCT HOUR(starts_at) AS h FROM lessons
     WHERE status != 'cancelled' AND coach_id IN (${marks}) AND DATE(starts_at) = ?`,
    [...coachIds, date]
  ))[0].map(r => Number(r.h));
};

exports.approvedThisMonth = async () => {
  const [rows] = await db.execute("SELECT COUNT(*) AS total FROM band_bookings WHERE status = 'approved' AND YEAR(starts_at) = YEAR(NOW()) AND MONTH(starts_at) = MONTH(NOW())");
  return Number(rows[0].total);
};