const db = require('../../config/db');
const childModel = require('../../models/parent/childModel');
const childService = require('./childService');
const lessonInstrumentModel = require('../../models/shared/lessonInstrumentModel');
const bandBookingRatingService = require('../shared/bandBookingRatingService');
const { lessonInstruments } = require('../../utils/instruments');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const fmtDateShort = d => new Date(d).toLocaleDateString('en-PH', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = d => new Date(d).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });

exports.list = async parentId => {
  await childModel.ensureTable();
  await lessonInstrumentModel.ensureColumn();
  const children = await childService.list(parentId);
  const names = [...new Set(children.map(child => child.name))];
  const bandBookings = await bandBookingRatingService.list(parentId);
  if (!names.length) return { children, lessons: [], bandBookings };

  const placeholders = names.map(() => '?').join(',');
  const [rows] = await db.execute(
    `SELECT l.id, l.student_id, l.coach_id, l.starts_at, l.ends_at,
       l.instrument AS lesson_instrument,
       TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS child_name,
       s.first_name AS child_first_name, s.last_name AS child_last_name,
       TRIM(CONCAT(c.first_name, ' ', c.last_name)) AS coach_name,
       COALESCE(cp.instruments, '') AS coach_instruments,
       EXISTS (
         SELECT 1 FROM ratings r
         WHERE r.lesson_id = l.id AND r.rater_id = l.student_id
       ) AS is_rated
     FROM lessons l
     JOIN users s ON s.id = l.student_id AND s.role = 'student'
     JOIN users c ON c.id = l.coach_id
     LEFT JOIN coach_profiles cp ON cp.user_id = l.coach_id
     WHERE l.status = 'completed'
       AND (
         TRIM(CONCAT(s.first_name, ' ', s.last_name)) IN (${placeholders})
         OR (s.first_name = s.last_name AND s.first_name IN (${placeholders}))
       )
     ORDER BY l.starts_at DESC`,
    [...names, ...names]
  );

  return {
    children,
    bandBookings,
    lessons: rows.map(row => ({
      id: row.id,
      studentId: row.student_id,
      childName: row.child_first_name === row.child_last_name && names.includes(row.child_first_name)
        ? row.child_first_name
        : row.child_name,
      coachId: row.coach_id,
      coachName: row.coach_name,
      instruments: lessonInstruments(row.lesson_instrument, row.coach_instruments),
      dateShort: fmtDateShort(row.starts_at),
      timeLabel: `${fmtTime(row.starts_at)} – ${fmtTime(row.ends_at)}`,
      rated: Number(row.is_rated) === 1
    }))
  };
};

exports.submit = async (parentId, body) => {
  if (body?.bandBookingId !== undefined) {
    return bandBookingRatingService.submit(parentId, body);
  }

  await childModel.ensureTable();

  const lessonId = Number(body.lessonId);
  if (!Number.isInteger(lessonId) || lessonId < 1) {
    throw httpError(400, 'A valid completed lesson is required.');
  }

  const scores = ['teaching', 'punctuality', 'communication', 'encouragement']
    .map(key => Number(body[key]));
  if (scores.some(score => !Number.isInteger(score) || score < 1 || score > 5)) {
    throw httpError(400, 'Each rating must be between 1 and 5.');
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [lessons] = await connection.execute(
      `SELECT l.id, l.student_id, l.coach_id
       FROM lessons l
       JOIN users s ON s.id = l.student_id AND s.role = 'student'
       WHERE l.id = ? AND l.status = 'completed'
         AND EXISTS (
           SELECT 1 FROM parent_children pc
           WHERE pc.parent_id = ?
             AND (
               pc.child_name = TRIM(CONCAT(s.first_name, ' ', s.last_name))
               OR (s.first_name = s.last_name AND pc.child_name = s.first_name)
             )
         )
       LIMIT 1 FOR UPDATE`,
      [lessonId, parentId]
    );
    if (!lessons[0]) throw httpError(404, 'Completed lesson not found for this parent.');

    const lesson = lessons[0];
    const [existing] = await connection.execute(
      'SELECT id FROM ratings WHERE lesson_id = ? AND rater_id = ? LIMIT 1 FOR UPDATE',
      [lesson.id, lesson.student_id]
    );
    if (existing[0]) throw httpError(400, 'This lesson has already been rated.');

    const comment = typeof body.comment === 'string' ? body.comment.trim() || null : null;
    await connection.execute(
      `INSERT INTO ratings
         (lesson_id, coach_id, rater_id, teaching, punctuality, communication, encouragement, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [lesson.id, lesson.coach_id, lesson.student_id, ...scores, comment]
    );

    await connection.commit();
    transactionStarted = false;
    return { message: 'Rating submitted.' };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};