// Database queries for the analytics page
const db = require('../../config/db');
const bandBookingModel = require('./bandBookingModel');

// ---- Bookings ----

exports.bandBookingsInRange = async (from, to, coachId) => {
  await bandBookingModel.ensureCoachAssignmentSchema();
  const coachFilter = coachId
    ? `AND b.coach_id = ? AND EXISTS (
         SELECT 1 FROM users c
         WHERE c.id = b.coach_id AND c.role = 'coach'
           AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       )`
    : '';
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(b.starts_at,'%Y-%m-%d') AS day, COUNT(*) AS total
     FROM band_bookings b
     WHERE b.status IN ('approved','completed')
       AND DATE(b.starts_at) BETWEEN ? AND ?
       ${coachFilter}
     GROUP BY day ORDER BY day`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return rows;
};

exports.bandBookingsPrev = async (from, to, coachId) => {
  await bandBookingModel.ensureCoachAssignmentSchema();
  const coachFilter = coachId
    ? `AND b.coach_id = ? AND EXISTS (
         SELECT 1 FROM users c
         WHERE c.id = b.coach_id AND c.role = 'coach'
           AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       )`
    : '';
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS total
     FROM band_bookings b
     WHERE b.status IN ('approved','completed')
       AND DATE(b.starts_at) BETWEEN ? AND ?
       ${coachFilter}`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return Number(rows[0].total);
};

exports.lessonBookingsInRange = async (from, to, coachId) => {
  const coachFilter = coachId ? 'AND l.coach_id = ?' : '';
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(l.starts_at,'%Y-%m-%d') AS day, COUNT(*) AS total
     FROM lessons l
     JOIN users c ON c.id = l.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       AND l.status != 'cancelled'
       AND DATE(l.starts_at) BETWEEN ? AND ?
       ${coachFilter}
     GROUP BY day ORDER BY day`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return rows;
};

exports.lessonBookingsPrev = async (from, to, coachId) => {
  const coachFilter = coachId ? 'AND l.coach_id = ?' : '';
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS total
     FROM lessons l
     JOIN users c ON c.id = l.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       AND l.status != 'cancelled'
       AND DATE(l.starts_at) BETWEEN ? AND ?
       ${coachFilter}`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return Number(rows[0].total);
};

// ---- Payments ----

exports.paymentsInRange = async (from, to, coachId) => {
  const soloCoachFilter = coachId ? 'AND l.coach_id = ?' : '';
  const [soloRows, bandRows] = await Promise.all([
    db.execute(
      `SELECT DATE_FORMAT(l.starts_at,'%Y-%m-%d') AS day,
              COALESCE(SUM(CASE WHEN l.payment_status='paid' THEN COALESCE(l.amount,0) ELSE 0 END),0) AS total
       FROM lessons l
       JOIN users c ON c.id = l.coach_id
       WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
         AND l.status != 'cancelled' AND DATE(l.starts_at) BETWEEN ? AND ?
         ${soloCoachFilter}
       GROUP BY day`,
      coachId ? [from, to, coachId] : [from, to]
    ),
    coachId
      ? db.execute(
        `SELECT DATE_FORMAT(p.received_at,'%Y-%m-%d') AS day, COALESCE(SUM(s.amount),0) AS total
         FROM payment_shares s
         JOIN users c ON c.id = s.coach_id AND c.role = 'coach'
           AND c.is_active = 1 AND c.password_set_at IS NOT NULL
         JOIN band_payments p ON p.id = s.payment_id
         WHERE DATE(p.received_at) BETWEEN ? AND ? AND s.coach_id = ?
         GROUP BY day`,
        [from, to, coachId]
      )
      : db.execute(
        `SELECT DATE_FORMAT(received_at,'%Y-%m-%d') AS day, COALESCE(SUM(amount),0) AS total
         FROM band_payments
         WHERE DATE(received_at) BETWEEN ? AND ?
         GROUP BY day`,
        [from, to]
      )
  ]);
  const points = new Map();
  soloRows[0].forEach(row => points.set(row.day, { day: row.day, solo: Number(row.total), band: 0 }));
  bandRows[0].forEach(row => {
    const point = points.get(row.day) || { day: row.day, solo: 0, band: 0 };
    point.band = Number(row.total);
    points.set(row.day, point);
  });
  return [...points.values()].sort((a, b) => a.day.localeCompare(b.day));
};

exports.paymentStatsSummary = async (from, to, coachId) => {
  const [bandRows, soloRows] = await Promise.all([
    coachId
      ? db.execute(
        `SELECT COALESCE(SUM(s.amount),0) AS band_total
         FROM payment_shares s
         JOIN users c ON c.id = s.coach_id AND c.role = 'coach'
           AND c.is_active = 1 AND c.password_set_at IS NOT NULL
         JOIN band_payments p ON p.id = s.payment_id
         WHERE DATE(p.received_at) BETWEEN ? AND ? AND s.coach_id = ?`,
        [from, to, coachId]
      )
      : db.execute(
        `SELECT COALESCE(SUM(amount),0) AS band_total
         FROM band_payments WHERE DATE(received_at) BETWEEN ? AND ?`,
        [from, to]
      ),
    db.execute(
      `SELECT COALESCE(SUM(CASE WHEN payment_status='paid' THEN COALESCE(amount,0) ELSE 0 END),0) AS solo_total
       FROM lessons l
       JOIN users c ON c.id = l.coach_id
       WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
         AND DATE(l.starts_at) BETWEEN ? AND ? AND l.status != 'cancelled'
         ${coachId ? 'AND l.coach_id = ?' : ''}`,
      coachId ? [from, to, coachId] : [from, to]
    )
  ]);
  return {
    band: Number(bandRows[0][0].band_total),
    solo: Number(soloRows[0][0].solo_total)
  };
};

// ---- Ratings ----

exports.ratingsInRange = async (from, to, coachId) => {
  const [rows] = await db.execute(
    `SELECT DATE_FORMAT(r.created_at,'%Y-%m-%d') AS day,
            AVG(r.teaching + r.punctuality + r.communication + r.encouragement) / 4 AS avg_rating
     FROM ratings r
     JOIN users c ON c.id = r.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       AND DATE(r.created_at) BETWEEN ? AND ?
       ${coachId ? 'AND r.coach_id = ?' : ''}
     GROUP BY day ORDER BY day`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return rows;
};

exports.ratingsSummary = async (from, to, coachId) => {
  const [rows] = await db.execute(
    `SELECT
       ROUND(AVG((r.teaching + r.punctuality + r.communication + r.encouragement)/4.0),2) AS overall,
       ROUND(AVG(r.teaching),2) AS teaching,
       ROUND(AVG(r.punctuality),2) AS punctuality,
       ROUND(AVG(r.communication),2) AS communication,
       ROUND(AVG(r.encouragement),2) AS encouragement,
       COUNT(*) AS total
     FROM ratings r
     JOIN users c ON c.id = r.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       AND DATE(r.created_at) BETWEEN ? AND ?
       ${coachId ? 'AND r.coach_id = ?' : ''}`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return rows[0];
};

exports.ratingsPrev = async (from, to, coachId) => {
  const [rows] = await db.execute(
    `SELECT
       ROUND(AVG((r.teaching + r.punctuality + r.communication + r.encouragement)/4.0),2) AS overall,
       ROUND(AVG(r.teaching),2) AS teaching,
       ROUND(AVG(r.punctuality),2) AS punctuality,
       ROUND(AVG(r.communication),2) AS communication,
       ROUND(AVG(r.encouragement),2) AS encouragement
     FROM ratings r
     JOIN users c ON c.id = r.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       AND DATE(r.created_at) BETWEEN ? AND ?
       ${coachId ? 'AND r.coach_id = ?' : ''}`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return rows[0];
};

exports.ratingsByCoach = async coachId => {
  const coachFilter = coachId ? 'AND u.id = ?' : '';
  const [rows] = await db.execute(
    `SELECT u.id AS coach_id, TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,
       ROUND(AVG(r.teaching),2) AS teaching,
       ROUND(AVG(r.punctuality),2) AS punctuality,
       ROUND(AVG(r.communication),2) AS communication,
       ROUND(AVG(r.encouragement),2) AS encouragement,
       ROUND(AVG((r.teaching+r.punctuality+r.communication+r.encouragement)/4.0),2) AS overall,
       COUNT(r.coach_id) AS count
     FROM users u LEFT JOIN ratings r ON r.coach_id = u.id
     WHERE u.role = 'coach' AND u.is_active = 1 AND u.password_set_at IS NOT NULL
     ${coachFilter}
     GROUP BY u.id, name
     ORDER BY CASE WHEN COUNT(r.coach_id) = 0 THEN 1 ELSE 0 END, overall ASC, count DESC`,
    coachId ? [coachId] : []
  );
  return rows;
};

exports.ratingsSummaryAllTime = async coachId => {
  const coachFilter = coachId ? 'AND r.coach_id = ?' : '';
  const [rows] = await db.execute(
    `SELECT
       ROUND(AVG((r.teaching + r.punctuality + r.communication + r.encouragement)/4.0),2) AS overall,
       ROUND(AVG(r.teaching),2) AS teaching,
       ROUND(AVG(r.punctuality),2) AS punctuality,
       ROUND(AVG(r.communication),2) AS communication,
       ROUND(AVG(r.encouragement),2) AS encouragement,
       COUNT(*) AS total
     FROM ratings r
     JOIN users c ON c.id = r.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       ${coachFilter}`,
    coachId ? [coachId] : []
  );
  return rows[0];
};

exports.bandRatingsSummaryAllTime = async () => {
  const [rows] = await db.execute(
    `SELECT
       ROUND(AVG((teaching + punctuality + communication + encouragement)/4.0),2) AS overall,
       ROUND(AVG(teaching),2) AS teaching,
       ROUND(AVG(punctuality),2) AS punctuality,
       ROUND(AVG(communication),2) AS communication,
       ROUND(AVG(encouragement),2) AS encouragement,
       COUNT(*) AS total
     FROM band_booking_ratings`
  );
  return rows[0];
};

exports.recentCommentsAllTime = async (limit = 3, coachId) => {
  const coachFilter = coachId ? 'AND r.coach_id = ?' : '';
  const [rows] = await db.execute(
    `SELECT r.comment, r.created_at,
       TRIM(CONCAT(u.first_name,' ',u.last_name)) AS rater,
       TRIM(CONCAT(c.first_name,' ',c.last_name)) AS coach,
       ROUND((r.teaching+r.punctuality+r.communication+r.encouragement)/4.0) AS stars
     FROM ratings r
     JOIN users u ON u.id = r.rater_id
     JOIN users c ON c.id = r.coach_id AND c.role = 'coach'
       AND c.is_active = 1 AND c.password_set_at IS NOT NULL
     WHERE r.comment IS NOT NULL AND r.comment != ''
       ${coachFilter}
     ORDER BY r.created_at DESC LIMIT ?`,
    coachId ? [coachId, limit] : [limit]
  );
  return rows;
};

exports.recentBandCommentsAllTime = async (limit = 3) => {
  const [rows] = await db.execute(
    `SELECT r.comment, r.created_at,
       TRIM(CONCAT(u.first_name,' ',u.last_name)) AS rater,
       'Studio Band' AS coach,
       ROUND((r.teaching+r.punctuality+r.communication+r.encouragement)/4.0) AS stars
     FROM band_booking_ratings r
     JOIN users u ON u.id = r.rater_id
     WHERE r.comment IS NOT NULL AND r.comment != ''
     ORDER BY r.created_at DESC LIMIT ?`,
    [limit]
  );
  return rows;
};

exports.starBreakdown = async (from, to, coachId) => {
  const [rows] = await db.execute(
    `SELECT ROUND((r.teaching+r.punctuality+r.communication+r.encouragement)/4.0) AS star, COUNT(*) AS count
     FROM ratings r
     JOIN users c ON c.id = r.coach_id
     WHERE c.role = 'coach' AND c.is_active = 1 AND c.password_set_at IS NOT NULL
       AND DATE(r.created_at) BETWEEN ? AND ?
       ${coachId ? 'AND r.coach_id = ?' : ''}
     GROUP BY star ORDER BY star DESC`,
    coachId ? [from, to, coachId] : [from, to]
  );
  return rows;
};

exports.recentComments = async (from, to, limit = 3, coachId) => {
  const [rows] = await db.execute(
    `SELECT r.comment, r.created_at,
       TRIM(CONCAT(u.first_name,' ',u.last_name)) AS rater,
       TRIM(CONCAT(c.first_name,' ',c.last_name)) AS coach,
       ROUND((r.teaching+r.punctuality+r.communication+r.encouragement)/4.0) AS stars
     FROM ratings r
     JOIN users u ON u.id = r.rater_id
     JOIN users c ON c.id = r.coach_id AND c.role = 'coach'
       AND c.is_active = 1 AND c.password_set_at IS NOT NULL
     WHERE r.comment IS NOT NULL AND r.comment != ''
       AND DATE(r.created_at) BETWEEN ? AND ?
       ${coachId ? 'AND r.coach_id = ?' : ''}
     ORDER BY r.created_at DESC LIMIT ?`,
    coachId ? [from, to, coachId, limit] : [from, to, limit]
  );
  return rows;
};