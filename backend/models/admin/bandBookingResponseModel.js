const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS band_booking_coach_responses (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      coach_id INT NOT NULL,
      status ENUM('pending','accepted','declined','timed_out') NOT NULL DEFAULT 'pending',
      responded_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_band_booking_coach_response (booking_id, coach_id),
      INDEX idx_band_booking_responses_coach_status (coach_id, status)
    )
  `);
};

exports.createForCoaches = async (connection, bookingId, coachIds) => {
  if (!coachIds.length) return;
  const values = coachIds.map(() => '(?, ?, \'pending\')').join(', ');
  await connection.execute(
    `INSERT INTO band_booking_coach_responses (booking_id, coach_id, status) VALUES ${values}`,
    coachIds.flatMap(coachId => [bookingId, coachId])
  );
};

exports.getForBooking = async (bookingId, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT booking_id, coach_id, status, responded_at
     FROM band_booking_coach_responses
     WHERE booking_id = ?
     ORDER BY coach_id`,
    [bookingId]
  );
  return rows;
};

exports.getSummaries = async (bookingIds, connection = db) => {
  if (!bookingIds.length) return new Map();
  const marks = bookingIds.map(() => '?').join(',');
  const [rows] = await connection.execute(
    `SELECT booking_id, COUNT(*) AS total,
       SUM(status = 'accepted') AS accepted,
       SUM(status = 'declined') AS declined,
       SUM(status = 'pending') AS pending,
       SUM(status = 'timed_out') AS timed_out
     FROM band_booking_coach_responses
     WHERE booking_id IN (${marks})
     GROUP BY booking_id`,
    bookingIds
  );
  return new Map(rows.map(row => [Number(row.booking_id), {
    total: Number(row.total),
    accepted: Number(row.accepted),
    declined: Number(row.declined),
    pending: Number(row.pending),
    timedOut: Number(row.timed_out),
    allAccepted: Number(row.total) > 0 && Number(row.accepted) === Number(row.total)
  }]));
};

exports.findForUpdate = async (bookingId, coachId, connection) => {
  const [rows] = await connection.execute(
    `SELECT booking_id, coach_id, status
     FROM band_booking_coach_responses
     WHERE booking_id = ? AND coach_id = ?
     LIMIT 1 FOR UPDATE`,
    [bookingId, coachId]
  );
  return rows[0] || null;
};

exports.respond = async (bookingId, coachId, status, connection) => {
  const [result] = await connection.execute(
    `UPDATE band_booking_coach_responses
     SET status = ?, responded_at = CURRENT_TIMESTAMP
     WHERE booking_id = ? AND coach_id = ? AND status = 'pending'`,
    [status, bookingId, coachId]
  );
  return result.affectedRows === 1;
};

exports.timeOutPendingByBooking = async (bookingId, connection) => {
  await connection.execute(
    `UPDATE band_booking_coach_responses
     SET status = 'timed_out', responded_at = CURRENT_TIMESTAMP
     WHERE booking_id = ? AND status = 'pending'`,
    [bookingId]
  );
};

exports.closePendingByBooking = async (bookingId, connection) => {
  await connection.execute(
    `UPDATE band_booking_coach_responses
     SET status = 'timed_out', responded_at = CURRENT_TIMESTAMP
     WHERE booking_id = ? AND status = 'pending'`,
    [bookingId]
  );
};

exports.replaceWithAccepted = async (connection, bookingId, coachIds) => {
  await connection.execute(
    'DELETE FROM band_booking_coach_responses WHERE booking_id = ?',
    [bookingId]
  );
  if (!coachIds.length) return;
  const values = coachIds.map(() => '(?, ?, \'accepted\', CURRENT_TIMESTAMP)').join(', ');
  await connection.execute(
    `INSERT INTO band_booking_coach_responses
       (booking_id, coach_id, status, responded_at)
     VALUES ${values}`,
    coachIds.flatMap(coachId => [bookingId, coachId])
  );
};

exports.listPendingForDeadline = async (now, cutoff, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT b.id, b.requested_by
     FROM band_bookings b
     JOIN band_booking_coach_responses r ON r.booking_id = b.id
     WHERE b.status = 'pending' AND r.status = 'pending'
       AND b.starts_at > ? AND b.starts_at <= ?
       AND NOT EXISTS (
         SELECT 1 FROM band_booking_reschedules br
         WHERE br.booking_id = b.id
           AND br.status IN ('pending_coaches', 'pending_requester')
       )
     GROUP BY b.id, b.requested_by`,
    [now, cutoff]
  );
  return rows;
};