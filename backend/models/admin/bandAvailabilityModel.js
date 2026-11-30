const db = require('../../config/db');

exports.ensureTable = async () => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS band_availability_slots (
      id INT AUTO_INCREMENT PRIMARY KEY,
      starts_at DATETIME NOT NULL,
      ends_at DATETIME NOT NULL,
      status ENUM('published','requested','booked','cancelled') NOT NULL DEFAULT 'cancelled',
      booking_id INT NULL,
      created_by INT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_band_availability_window (starts_at, ends_at),
      INDEX idx_band_availability_status_starts (status, starts_at)
    )
  `);
};

exports.getCandidates = async (from, to, coachIds, connection = db) => {
  if (!coachIds.length) return [];
  const marks = coachIds.map(() => '?').join(',');
  const [rows] = await connection.execute(
    `SELECT DATE_FORMAT(s.slot_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(s.start_time, '%H:%i') AS \`start\`,
       TIME_FORMAT(s.end_time, '%H:%i') AS \`end\`
     FROM coach_available_slots s
     WHERE s.coach_id IN (${marks})
       AND s.slot_date BETWEEN ? AND ?
       AND s.start_time >= '07:00:00' AND s.start_time <= '16:00:00'
       AND s.end_time <= '17:00:00'
       AND COALESCE(s.is_booked, 0) = 0
       AND NOT EXISTS (
         SELECT 1 FROM lessons l
         WHERE l.coach_id = s.coach_id
           AND COALESCE(l.status, 'scheduled') NOT IN ('cancelled', 'completed')
           AND l.starts_at < TIMESTAMP(s.slot_date, s.end_time)
           AND l.ends_at > TIMESTAMP(s.slot_date, s.start_time)
       )
       AND NOT EXISTS (
         SELECT 1 FROM band_bookings b
         WHERE b.status = 'approved'
           AND b.starts_at < TIMESTAMP(s.slot_date, s.end_time)
           AND b.ends_at > TIMESTAMP(s.slot_date, s.start_time)
       )
       AND NOT EXISTS (
         SELECT 1 FROM band_availability_slots a
         WHERE a.status IN ('requested', 'booked')
           AND a.starts_at < TIMESTAMP(s.slot_date, s.end_time)
           AND a.ends_at > TIMESTAMP(s.slot_date, s.start_time)
       )
     GROUP BY s.slot_date, s.start_time, s.end_time
     HAVING COUNT(DISTINCT s.coach_id) = ?
     ORDER BY s.slot_date, s.start_time`,
    [...coachIds, from, to, coachIds.length]
  );
  return rows;
};

exports.getByBookingId = async (bookingId, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT id, DATE_FORMAT(starts_at, '%Y-%m-%d') AS date,
       TIME_FORMAT(starts_at, '%H:%i') AS \`start\`,
       TIME_FORMAT(ends_at, '%H:%i') AS \`end\`, status
     FROM band_availability_slots
     WHERE booking_id = ? LIMIT 1`,
    [bookingId]
  );
  return rows[0] || null;
};

exports.coachIdsWithAvailableSlot = async (date, start, end, coachIds, connection = db) => {
  return exports.coachIdsWithAvailableRange(date, start, end, coachIds, connection);
};

exports.coachIdsWithAvailableRange = async (date, start, end, coachIds, connection = db) => {
  if (!coachIds.length) return [];
  const marks = coachIds.map(() => '?').join(',');
  const [rows] = await connection.execute(
    `SELECT coach_id,
       TIME_FORMAT(start_time, '%H:%i') AS start_time,
       TIME_FORMAT(end_time, '%H:%i') AS end_time
     FROM coach_available_slots
     WHERE coach_id IN (${marks}) AND slot_date = ?
       AND start_time < ? AND end_time > ?
       AND start_time >= '07:00:00' AND start_time <= '16:00:00'
       AND end_time <= '17:00:00'
       AND COALESCE(is_booked, 0) = 0`,
    [...coachIds, date, end, start]
  );
  const expectedHours = [];
  for (let hour = Number(start.slice(0, 2)); hour < Number(end.slice(0, 2)); hour += 1) {
    expectedHours.push([`${String(hour).padStart(2, '0')}:00`, `${String(hour + 1).padStart(2, '0')}:00`]);
  }
  const availableByCoach = new Map();
  for (const row of rows) {
    const coachId = Number(row.coach_id);
    if (!availableByCoach.has(coachId)) availableByCoach.set(coachId, []);
    availableByCoach.get(coachId).push(row);
  }
  return [...availableByCoach.entries()]
    .filter(([, slots]) => expectedHours.every(([hourStart, hourEnd]) =>
      slots.some(slot => slot.start_time <= hourStart && slot.end_time >= hourEnd)
    ))
    .map(([coachId]) => coachId);
};

exports.hasFullBandAvailability = async (date, start, end, coachIds, connection = db) => {
  if (!coachIds.length) return false;
  const { startsAt, endsAt } = {
    startsAt: `${date} ${start}:00`,
    endsAt: `${date} ${end}:00`
  };
  const [lessons] = await connection.execute(
    `SELECT id FROM lessons
     WHERE coach_id IN (${coachIds.map(() => '?').join(',')})
       AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
       AND starts_at < ? AND ends_at > ?
     LIMIT 1 FOR UPDATE`,
    [...coachIds, endsAt, startsAt]
  );
  const [bookings] = await connection.execute(
    `SELECT id FROM band_bookings
     WHERE status = 'approved' AND starts_at < ? AND ends_at > ?
     LIMIT 1 FOR UPDATE`,
    [endsAt, startsAt]
  );
  if (lessons.length || bookings.length) return false;
  const availableCoachIds = await exports.coachIdsWithAvailableRange(date, start, end, coachIds, connection);
  return new Set(availableCoachIds).size === coachIds.length;
};

exports.hasRequestedOverlap = async (startsAt, endsAt, excludeBookingId = 0, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT id FROM band_availability_slots
     WHERE status = 'requested' AND COALESCE(booking_id, 0) <> ?
       AND starts_at < ? AND ends_at > ?
     LIMIT 1 FOR UPDATE`,
    [excludeBookingId, endsAt, startsAt]
  );
  return rows.length > 0;
};

exports.hasActiveOverlap = async (startsAt, endsAt, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT id FROM band_availability_slots
     WHERE status IN ('requested', 'booked')
       AND starts_at < ? AND ends_at > ?
     LIMIT 1 FOR UPDATE`,
    [endsAt, startsAt]
  );
  return rows.length > 0;
};

exports.findByWindowForUpdate = async (startsAt, endsAt, connection) => {
  const [rows] = await connection.execute(
    `SELECT id, status
     FROM band_availability_slots
     WHERE starts_at = ? AND ends_at = ? LIMIT 1 FOR UPDATE`,
    [startsAt, endsAt]
  );
  return rows[0] || null;
};

exports.createRequestedHold = async ({ startsAt, endsAt, bookingId, createdBy }, connection) => {
  const existing = await exports.findByWindowForUpdate(startsAt, endsAt, connection);
  if (existing && !['cancelled', 'published'].includes(existing.status)) {
    throw Object.assign(new Error('That band time is already reserved.'), { status: 409 });
  }
  if (existing) {
    if (existing.status === 'cancelled') {
      await connection.execute(
        `UPDATE band_availability_slots
         SET status = 'requested', booking_id = ?, created_by = ?
         WHERE id = ?`,
        [bookingId, createdBy, existing.id]
      );
    } else {
      await connection.execute(
        `UPDATE band_availability_slots SET status = 'requested', booking_id = ? WHERE id = ?`,
        [bookingId, existing.id]
      );
    }
    return existing.id;
  }
  const [result] = await connection.execute(
    `INSERT INTO band_availability_slots (starts_at, ends_at, status, booking_id, created_by)
     VALUES (?, ?, 'requested', ?, ?)`,
    [startsAt, endsAt, bookingId, createdBy]
  );
  return result.insertId;
};

exports.setBookingStatus = async (bookingId, status, connection = db) => {
  await connection.execute(
    `UPDATE band_availability_slots SET status = ? WHERE booking_id = ?`,
    [status, bookingId]
  );
};

exports.releaseCoachRequestHold = async (bookingId, requesterId, connection = db) => {
  await connection.execute(
    `UPDATE band_availability_slots
     SET status = 'cancelled', booking_id = NULL
     WHERE booking_id = ? AND status = 'requested'`,
    [bookingId]
  );
};

exports.releaseBooking = async (bookingId, status, connection = db) => {
  await connection.execute(
    `UPDATE band_availability_slots
     SET status = ?
     WHERE booking_id = ? AND status = 'requested'`,
    [status, bookingId]
  );
};