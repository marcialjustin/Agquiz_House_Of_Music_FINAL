const childService  = require('./childService');
const childModel    = require('../../models/parent/childModel');
const db            = require('../../config/db');
const lessonInstrumentModel = require('../../models/shared/lessonInstrumentModel');
const lessonModel   = require('../../models/student/lessonModel');
const studentBookService = require('../student/bookService');
const { INSTRUMENTS, parseInstruments, lessonInstruments } = require('../../utils/instruments');
const { isAtLeast24HoursAhead } = require('../../utils/dateTime');

const fmtTime = d => new Date(d).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });
const fmtDateShort = d => new Date(d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const monthAbbr = d => new Date(d).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase();
const dayNum = d => new Date(d).getDate();

async function getStudentIdForParent(parentId, childName) {
  const email = `child.${childName.toLowerCase().replace(/\s+/g,'.')}.p${parentId}@remdrumstudio.local`;
  const [rows] = await db.execute(
    `SELECT id FROM users WHERE email = ? AND role = 'student' LIMIT 1`,
    [email]
  );
  return rows[0]?.id || childModel.getStudentIdByName(childName);
}

exports.getSlots = async (parentId) => {
  await childModel.ensureTable();
  await lessonInstrumentModel.ensureColumn();
  const children = await childService.list(parentId);

  // Get all available slots from all active coaches
  const [slots] = await db.execute(
    `SELECT s.id AS slot_id, s.coach_id, s.slot_date, s.is_booked,
       TIME_FORMAT(s.start_time,'%H:%i') AS start_time,
       TIME_FORMAT(s.end_time,'%H:%i') AS end_time,
       TRIM(CONCAT(u.first_name,' ',u.last_name)) AS coach_name,
       COALESCE(cp.instruments,'') AS instruments
     FROM coach_available_slots s
     JOIN users u ON u.id = s.coach_id
     LEFT JOIN coach_profiles cp ON cp.user_id = s.coach_id
     WHERE s.is_booked = 0 AND s.slot_date >= CURDATE()
       AND u.role = 'coach' AND u.is_active = 1 AND u.password_set_at IS NOT NULL
     ORDER BY s.slot_date ASC, s.start_time ASC`
  );

  // Get recent bookings for this parent's children
  const childNames = children.map(c => c.name);
  let recentBookings = [];
  if (childNames.length) {
    const placeholders = childNames.map(() => '?').join(',');
    const [rb] = await db.execute(
      `SELECT l.id, DATE_FORMAT(l.starts_at,'%Y-%m-%d') AS date,
         TRIM(CONCAT(s.first_name,' ',s.last_name)) AS student_name,
         s.first_name AS student_first_name, s.last_name AS student_last_name,
         TRIM(CONCAT(c.first_name,' ',c.last_name)) AS coach_name,
         l.status, l.instrument AS lesson_instrument,
         COALESCE(cp.instruments,'') AS instruments
       FROM lessons l
       JOIN users s ON s.id = l.student_id
       JOIN users c ON c.id = l.coach_id
       LEFT JOIN coach_profiles cp ON cp.user_id = l.coach_id
       WHERE (
           TRIM(CONCAT(s.first_name,' ',s.last_name)) IN (${placeholders})
           OR (s.first_name = s.last_name AND s.first_name IN (${placeholders}))
         )
         AND l.status != 'cancelled'
       ORDER BY l.starts_at DESC LIMIT 5`,
      [...childNames, ...childNames]
    );
    recentBookings = rb.map(r => ({
      id: r.id,
      studentName: r.student_first_name === r.student_last_name &&
        childNames.includes(r.student_first_name) ? r.student_first_name : r.student_name,
      coachName: r.coach_name,
      date: r.date,
      instruments: lessonInstruments(r.lesson_instrument, r.instruments),
      status: r.status
    }));
  }

  const formatted = slots
    .filter(slot => isAtLeast24HoursAhead(slot.slot_date, slot.start_time))
    .map(s => ({
      slotId: s.slot_id,
      coachId: s.coach_id,
      coachName: s.coach_name,
      instruments: parseInstruments(s.instruments),
      date: s.slot_date,
      dateLabel: fmtDateShort(s.slot_date + 'T12:00:00'),
      monthAbbr: monthAbbr(s.slot_date + 'T12:00:00'),
      dayNum: dayNum(s.slot_date + 'T12:00:00'),
      startTime: s.start_time,
      endTime: s.end_time,
      timeLabel: `${s.start_time} – ${s.end_time}`
    }));

  return { slots: formatted, children, recentBookings };
};

exports.getSlotsByDate = async (parentId, { coachId, date, childName }) => {
  const normalizedChildName = typeof childName === 'string' ? childName.trim() : '';
  const normalizedCoachId = Number(coachId);
  if (!normalizedChildName) throw Object.assign(new Error('Choose a child.'), { status: 400 });
  if (!Number.isInteger(normalizedCoachId) || normalizedCoachId < 1) {
    throw Object.assign(new Error('Choose a valid teacher.'), { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
    throw Object.assign(new Error('Choose a valid date.'), { status: 400 });
  }

  await childModel.ensureTable();
  const [children] = await db.execute(
    `SELECT id FROM parent_children WHERE parent_id = ? AND child_name = ? LIMIT 1`,
    [parentId, normalizedChildName]
  );
  if (!children[0]) throw Object.assign(new Error('Child not found.'), { status: 404 });

  const studentId = await getStudentIdForParent(parentId, normalizedChildName);
  return studentBookService.getBookingAvailability({
    coachId: normalizedCoachId,
    date,
    studentId
  });
};

exports.bookSlot = async (parentId, { childName, coachId, date, slotId, instrument }) => {
  await childModel.ensureTable();
  await lessonInstrumentModel.ensureColumn();
  const children = await childService.list(parentId);
  const child = children.find(c => c.name === childName);
  if (!child) throw Object.assign(new Error('Child not found.'), { status: 404 });
  if (!INSTRUMENTS.includes(instrument)) throw Object.assign(new Error('Choose a valid instrument.'), { status: 400 });

  await studentBookService.assertBookableCoach(coachId);
  const [coachRows] = await db.execute(
    `SELECT COALESCE(instruments, '') AS instruments FROM coach_profiles WHERE user_id = ?`,
    [coachId]
  );
  if (!parseInstruments(coachRows[0]?.instruments).includes(instrument)) {
    throw Object.assign(new Error('This teacher does not teach the selected instrument.'), { status: 400 });
  }

  let studentId = await getStudentIdForParent(parentId, childName);
  if (!studentId) {
    const parts = childName.trim().split(/\s+/);
    const firstName = parts.shift();
    const lastName  = parts.join(' ');
    const bcrypt = require('bcryptjs');
    const crypto = require('crypto');
    const tempHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
    const email = `child.${childName.toLowerCase().replace(/\s+/g,'.')}.p${parentId}@remdrumstudio.local`;
    const [existing] = await db.execute('SELECT id FROM users WHERE email=? LIMIT 1', [email]);
    if (existing[0]) {
      studentId = existing[0].id;
    } else {
      const [ins] = await db.execute(
        `INSERT INTO users (first_name,last_name,email,password_hash,role,is_active) VALUES (?,?,?,?,'student',1)`,
        [firstName, lastName, email, tempHash]
      );
      studentId = ins.insertId;
    }
  }

  const lessonId = await lessonModel.createFromSlot({
    studentId,
    coachId,
    slotId,
    date,
    instrument,
    requesterId: parentId,
    requesterRole: 'parent',
    requestedFor: childName
  });
  return { lessonId };
};