const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS band_booking_reschedules (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      created_by INT NOT NULL,
      starts_at DATETIME NOT NULL,
      ends_at DATETIME NOT NULL,
      status ENUM('pending_coaches','pending_requester','accepted','declined','timed_out') NOT NULL DEFAULT 'pending_coaches',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_band_booking_reschedules_booking_status (booking_id, status)
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS band_booking_reschedule_responses (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      reschedule_id BIGINT NOT NULL,
      coach_id INT NOT NULL,
      status ENUM('pending','accepted','declined','timed_out') NOT NULL DEFAULT 'pending',
      responded_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_band_reschedule_coach (reschedule_id, coach_id),
      INDEX idx_band_reschedule_coach_status (coach_id, status)
    )
  `);
};

exports.create = async (connection, { bookingId, adminId, startsAt, endsAt, coachIds }) => {
  const [result] = await connection.execute(
    `INSERT INTO band_booking_reschedules
       (booking_id, created_by, starts_at, ends_at, status)
     VALUES (?, ?, ?, ?, 'pending_coaches')`,
    [bookingId, adminId, startsAt, endsAt]
  );
  const rescheduleId = result.insertId;
  if (coachIds.length) {
    const values = coachIds.map(() => '(?, ?, \'pending\')').join(', ');
    await connection.execute(
      `INSERT INTO band_booking_reschedule_responses (reschedule_id, coach_id, status)
       VALUES ${values}`,
      coachIds.flatMap(coachId => [rescheduleId, coachId])
    );
  }
  return rescheduleId;
};

exports.findByIdForUpdate = async (id, connection) => {
  const [rows] = await connection.execute(
    `SELECT id, booking_id, created_by,
       DATE_FORMAT(starts_at, '%Y-%m-%d') AS date,
       TIME_FORMAT(starts_at, '%H:%i') AS start_time,
       TIME_FORMAT(ends_at, '%H:%i') AS end_time,
       starts_at, ends_at, status
     FROM band_booking_reschedules
     WHERE id = ? LIMIT 1 FOR UPDATE`,
    [id]
  );
  return rows[0] || null;
};

exports.findPendingForBooking = async (bookingId, connection) => {
  const [rows] = await connection.execute(
    `SELECT id FROM band_booking_reschedules
     WHERE booking_id = ? AND status IN ('pending_coaches', 'pending_requester')
     ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [bookingId]
  );
  return rows[0] || null;
};

exports.cancelPendingForBooking = async (bookingId, connection) => {
  const [rows] = await connection.execute(
    `SELECT id FROM band_booking_reschedules
     WHERE booking_id = ? AND status IN ('pending_coaches', 'pending_requester')
     FOR UPDATE`,
    [bookingId]
  );
  for (const row of rows) {
    await exports.closePending(row.id, connection);
    await exports.setStatus(row.id, 'declined', connection);
  }
};

exports.getResponses = async (rescheduleId, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT reschedule_id, coach_id, status, responded_at
     FROM band_booking_reschedule_responses
     WHERE reschedule_id = ?
     ORDER BY coach_id`,
    [rescheduleId]
  );
  return rows;
};

exports.getResponseForUpdate = async (rescheduleId, coachId, connection) => {
  const [rows] = await connection.execute(
    `SELECT reschedule_id, coach_id, status
     FROM band_booking_reschedule_responses
     WHERE reschedule_id = ? AND coach_id = ?
     LIMIT 1 FOR UPDATE`,
    [rescheduleId, coachId]
  );
  return rows[0] || null;
};

exports.respond = async (rescheduleId, coachId, status, connection) => {
  const [result] = await connection.execute(
    `UPDATE band_booking_reschedule_responses
     SET status = ?, responded_at = CURRENT_TIMESTAMP
     WHERE reschedule_id = ? AND coach_id = ? AND status = 'pending'`,
    [status, rescheduleId, coachId]
  );
  return result.affectedRows === 1;
};

exports.closePending = async (rescheduleId, connection) => {
  await connection.execute(
    `UPDATE band_booking_reschedule_responses
     SET status = 'timed_out', responded_at = CURRENT_TIMESTAMP
     WHERE reschedule_id = ? AND status = 'pending'`,
    [rescheduleId]
  );
};

exports.setStatus = async (rescheduleId, status, connection) => {
  await connection.execute(
    'UPDATE band_booking_reschedules SET status = ? WHERE id = ?',
    [status, rescheduleId]
  );
};

exports.listBeforeDeadline = async (now, cutoff, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT id, booking_id, status
     FROM band_booking_reschedules
     WHERE status IN ('pending_coaches', 'pending_requester')
       AND starts_at > ? AND starts_at <= ?
     ORDER BY id`,
    [now, cutoff]
  );
  return rows;
};

exports.getLatestForBookings = async (bookingIds, connection = db) => {
  if (!bookingIds.length) return new Map();
  const placeholders = bookingIds.map(() => '?').join(',');
  const [rows] = await connection.execute(
    `SELECT r.id, r.booking_id, r.status,
       DATE_FORMAT(r.starts_at, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.starts_at, '%H:%i') AS start,
       TIME_FORMAT(r.ends_at, '%H:%i') AS end
     FROM band_booking_reschedules r
     JOIN (
       SELECT booking_id, MAX(id) AS id
       FROM band_booking_reschedules
       WHERE booking_id IN (${placeholders})
       GROUP BY booking_id
     ) latest ON latest.id = r.id`,
    bookingIds
  );
  if (!rows.length) return new Map();
  const rescheduleIds = rows.map(row => row.id);
  const responsePlaceholders = rescheduleIds.map(() => '?').join(',');
  const [summaries] = await connection.execute(
    `SELECT reschedule_id, COUNT(*) AS total,
       SUM(status = 'accepted') AS accepted,
       SUM(status = 'declined') AS declined,
       SUM(status = 'pending') AS pending,
       SUM(status = 'timed_out') AS timed_out
     FROM band_booking_reschedule_responses
     WHERE reschedule_id IN (${responsePlaceholders})
     GROUP BY reschedule_id`,
    rescheduleIds
  );
  const summariesById = new Map(summaries.map(row => [Number(row.reschedule_id), {
    total: Number(row.total),
    accepted: Number(row.accepted),
    declined: Number(row.declined),
    pending: Number(row.pending),
    timedOut: Number(row.timed_out),
    allAccepted: Number(row.total) > 0 && Number(row.accepted) === Number(row.total)
  }]));
  return new Map(rows.map(row => [Number(row.booking_id), {
    id: Number(row.id),
    status: row.status,
    date: row.date,
    start: row.start,
    end: row.end,
    responses: summariesById.get(Number(row.id)) || {
      total: 0, accepted: 0, declined: 0, pending: 0, timedOut: 0, allAccepted: false
    }
  }]));
};

exports.getForCoachNotifications = async (rescheduleIds, coachId, connection = db) => {
  if (!rescheduleIds.length) return [];
  const placeholders = rescheduleIds.map(() => '?').join(',');
  const [rows] = await connection.execute(
    `SELECT r.id AS reschedule_id, r.status AS reschedule_status,
       rr.status AS response_status, b.status AS booking_status,
       b.for_name, DATE_FORMAT(r.starts_at, '%Y-%m-%d') AS date,
       TIME_FORMAT(r.starts_at, '%H:%i') AS start_time,
       TIME_FORMAT(r.ends_at, '%H:%i') AS end_time
     FROM band_booking_reschedule_responses rr
     JOIN band_booking_reschedules r ON r.id = rr.reschedule_id
     JOIN band_bookings b ON b.id = r.booking_id
     WHERE rr.coach_id = ? AND r.id IN (${placeholders})`,
    [coachId, ...rescheduleIds]
  );
  return rows;
};

exports.getRequesterProposals = async (bookingIds, connection = db) => {
  const proposals = await exports.getLatestForBookings(bookingIds, connection);
  return new Map([...proposals].filter(([, proposal]) => proposal.status === 'pending_requester'));
};