const userModel = require('../../models/shared/userModel');
const coachModel = require('../../models/admin/coachModel');
const bandModel = require('../../models/admin/bandBookingModel');
const bandAvailabilityModel = require('../../models/admin/bandAvailabilityModel');
const bandBookingResponseModel = require('../../models/admin/bandBookingResponseModel');
const bandBookingRescheduleModel = require('../../models/admin/bandBookingRescheduleModel');
const bandAvailabilityNotificationModel = require('../../models/shared/bandAvailabilityNotificationModel');
const childModel = require('../../models/parent/childModel');
const coachNotificationModel = require('../../models/coach/coachNotificationModel');
const db = require('../../config/db');
const {
  getManilaDateTime,
  isFutureManilaTime,
  isAtLeast24HoursAhead,
  isAtLeast48HoursAhead,
  isInRescheduleReminderWindow,
  isWithinRescheduleCutoff
} = require('../../utils/dateTime');

const FIRST_HOUR = 7;      // studio opens
const LAST_START = 16;     // last band booking starts at 16:00 (ends 17:00)
const EXPIRED_REASON = 'Automatically expired because the requested start time passed before admin review.';
const httpError = (status, message) => Object.assign(new Error(message), { status });
const pad = n => String(n).padStart(2, '0');
const isValidDate = date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};
const hourOf = start => Number(start.slice(0, 2));
const clockMinutes = time => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};
const timeAtMinute = minutes =>
  `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const range = (date, start, end = `${pad(hourOf(start) + 1)}:00`) => ({
  startsAt: `${date} ${start}:00`,
  endsAt: `${date} ${end}:00`
});
async function withTransaction(work) {
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function assertFullBandAvailability(date, start, end, excludeBookingId, connection) {
  const band = await coachModel.listBand(connection);
  if (!band.length) throw httpError(409, 'There are no active band coaches right now.');
  const coachIds = band.map(coach => Number(coach.id));
  const { startsAt, endsAt } = range(date, start, end);
  if (!await bandAvailabilityModel.hasFullBandAvailability(
    date, start, end, coachIds, connection
  )) {
    throw httpError(409, 'All active band coaches must have available uploaded slots for the full requested time.');
  }
  if (await bandAvailabilityModel.hasRequestedOverlap(startsAt, endsAt, excludeBookingId, connection)) {
    throw httpError(409, 'Another band booking is already waiting for this time.');
  }
  return band;
}

const shape = (r, availability, coachResponses, reschedule) => ({
  id: r.id, requester: r.requester, requesterRole: r.requester_role, forName: r.for_name,
  date: r.date, start: r.start_time, end: r.end_time, status: r.status, note: r.note,
  declineReason: r.decline_reason, suggestion: r.suggestion, decidedOn: r.decided_on,
  canBeApproved: r.status === 'pending' && isAtLeast24HoursAhead(r.date, r.start_time) &&
    (coachResponses?.total ? coachResponses.allAccepted && coachResponses.pending === 0 : true) &&
    !['pending_coaches', 'pending_requester'].includes(reschedule?.status),
  canReschedule: !isWithinRescheduleCutoff(`${r.date} ${r.start_time}:00`),
  expired: r.status === 'expired',
  completed: r.status === 'approved' && !!r.past,
  ...(availability ? { availability } : {}),
  ...(coachResponses ? { coachResponses } : {}),
  ...(reschedule ? { reschedule } : {})
});

exports.expirePastPending = async () => {
  const now = getManilaDateTime();
  const nowDateTime = `${now.date} ${now.time}:${now.seconds}`;
  await bandModel.ensureCoachAssignmentSchema();
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  await bandAvailabilityModel.ensureTable();
  return withTransaction(async connection => {
    const [overdue] = await connection.execute(
      `SELECT id, requested_by
       FROM band_bookings b
       WHERE b.status = 'pending' AND b.starts_at <= ?
         AND NOT EXISTS (
           SELECT 1 FROM band_booking_reschedules r
           WHERE r.booking_id = b.id
             AND r.status IN ('pending_coaches', 'pending_requester')
         )
       FOR UPDATE`,
      [nowDateTime]
    );
    for (const booking of overdue) {
      await bandModel.setStatus(booking.id, 'expired', EXPIRED_REASON, connection);
      await bandBookingResponseModel.timeOutPendingByBooking(booking.id, connection);
      await bandAvailabilityModel.releaseCoachRequestHold(
        booking.id,
        booking.requested_by,
        connection
      );
    }
    return overdue.length;
  });
};

exports.expireCoachResponses = async () => {
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  await bandAvailabilityModel.ensureTable();
  await bandAvailabilityNotificationModel.ensureTable();
  const now = getManilaDateTime();
  const nowDateTime = `${now.date} ${now.time}:${now.seconds}`;
  const cutoff = getManilaDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
  const cutoffDateTime = `${cutoff.date} ${cutoff.time}:${cutoff.seconds}`;
  return withTransaction(async connection => {
    const pending = await bandBookingResponseModel.listPendingForDeadline(
      nowDateTime,
      cutoffDateTime,
      connection
    );
    const uniqueBookings = new Map(pending.map(row => [Number(row.id), row]));
    let expiredCount = 0;
    for (const booking of uniqueBookings.values()) {
      const currentBooking = await bandModel.findByIdForUpdate(booking.id, connection);
      if (!currentBooking || currentBooking.status !== 'pending' ||
          !isFutureManilaTime(currentBooking.date, currentBooking.start_time)) {
        continue;
      }
      const responses = await bandBookingResponseModel.getForBooking(booking.id, connection);
      if (!responses.some(response => response.status === 'pending')) continue;
      await bandBookingResponseModel.timeOutPendingByBooking(booking.id, connection);
      await bandAvailabilityModel.releaseCoachRequestHold(booking.id, booking.requested_by, connection);
      await bandModel.setStatus(
        booking.id,
        'declined',
        'One or more band coaches did not respond before the 24-hour deadline.',
        connection
      );
      const request = await bandModel.findById(booking.id, connection);
      await bandAvailabilityNotificationModel.createCoachResponseFailureNotification(
        connection,
        request,
        'one or more coaches did not respond before the 24-hour deadline'
      );
      expiredCount += 1;
    }
    const reschedules = await bandBookingRescheduleModel.listBeforeDeadline(
      nowDateTime,
      cutoffDateTime,
      connection
    );
    for (const candidate of reschedules) {
      const reschedule = await bandBookingRescheduleModel.findByIdForUpdate(candidate.id, connection);
      if (!reschedule || !['pending_coaches', 'pending_requester'].includes(reschedule.status) ||
          !isFutureManilaTime(reschedule.date, reschedule.start_time)) {
        continue;
      }
      if (reschedule.status === 'pending_coaches') {
        const responses = await bandBookingRescheduleModel.getResponses(reschedule.id, connection);
        if (!responses.some(response => response.status === 'pending')) continue;
        await bandBookingRescheduleModel.closePending(reschedule.id, connection);
      }
      await bandBookingRescheduleModel.setStatus(reschedule.id, 'timed_out', connection);
      const request = await bandBookingModel.findByIdForUpdate(reschedule.booking_id, connection);
      if (request) {
        await bandAvailabilityModel.releaseCoachRequestHold(
          request.id,
          request.requested_by,
          connection
        );
        if (reschedule.status === 'pending_requester') {
          await bandAvailabilityNotificationModel.createRescheduleExpiredNotification(
            connection,
            request,
            reschedule
          );
        } else {
          await bandAvailabilityNotificationModel.createRescheduleCoachFailureNotification(
            connection,
            request,
            reschedule
          );
        }
      }
      expiredCount += 1;
    }
    return expiredCount;
  });
};

async function freeSlots(date, skipStart = null, coachIds = []) {
  if (!coachIds.length) return [];
  const candidates = await bandAvailabilityModel.getCandidates(date, date, coachIds);
  return candidates
    .filter(slot => slot.start !== skipStart && isAtLeast24HoursAhead(slot.date, slot.start))
    .map(slot => slot.start);
}

exports.availability = async ({ date, start, end = `${pad(hourOf(start) + 1)}:00`, excludeId = 0 }) => {
  await bandAvailabilityModel.ensureTable();
  const band = await coachModel.listBand();
  const { startsAt, endsAt } = range(date, start, end);
  const coachIds = band.map(coach => coach.id);
  const [overlap, lessonConflicts, requestedOverlap, coachesWithSlots] = await Promise.all([
    bandModel.findOverlapping(startsAt, endsAt, excludeId),
    bandModel.findCoachLessonConflicts(coachIds, startsAt, endsAt),
    bandAvailabilityModel.hasRequestedOverlap(startsAt, endsAt, excludeId),
    bandAvailabilityModel.coachIdsWithAvailableRange(
      date, start, end, coachIds
    )
  ]);
  const bandBusy = overlap.length > 0 || requestedOverlap;
  const busyCoachIds = new Set(lessonConflicts.map(conflict => Number(conflict.coach_id)));
  const coachesWithSlotIds = new Set(coachesWithSlots);
  const members = band.map(coach => {
    const lessonBusy = busyCoachIds.has(Number(coach.id));
    const hasUploadedSlot = coachesWithSlotIds.has(Number(coach.id));
    return {
      id: coach.id,
      name: coach.name,
      free: !bandBusy && !lessonBusy && hasUploadedSlot,
      reason: bandBusy
        ? 'Another band booking is at this time'
        : lessonBusy ? 'This coach has a lesson at this time'
          : !hasUploadedSlot ? 'No availability uploaded'
            : null
    };
  });
  const free = band.length > 0 && !bandBusy && members.every(coach => coach.free);
  return {
    free,
    clear: band.length > 0 && !bandBusy && busyCoachIds.size === 0,
    noBand: band.length === 0,
    members,
    suggestions: free ? [] : (await freeSlots(date, start, coachIds)).slice(0, 3)
  };
};

exports.rescheduleAvailability = async ({ bookingId, date, start }, connection = db) => {
  const booking = await bandModel.findById(bookingId, connection);
  if (!booking || booking.status !== 'pending') {
    throw httpError(404, 'Pending band booking request not found.');
  }
  if (isWithinRescheduleCutoff(`${booking.date} ${booking.start_time}:00`)) {
    throw httpError(400, 'Band bookings cannot be rescheduled within 24 hours of their original start time.');
  }
  if (!isValidDate(date) || !/^(?:0[7-9]|1[0-6]):00$/.test(start || '') ||
      !isAtLeast48HoursAhead(date, start)) {
    throw httpError(400, 'Choose a new start time at least 48 hours ahead.');
  }
  const duration = clockMinutes(booking.end_time) - clockMinutes(booking.start_time);
  const endMinutes = clockMinutes(start) + duration;
  if (duration <= 0 || endMinutes > 17 * 60) {
    throw httpError(400, 'The same session duration must fit within studio hours (7:00 AM–5:00 PM).');
  }
  const end = timeAtMinute(endMinutes);
  await bandAvailabilityModel.ensureTable();
  const band = await coachModel.listBand(connection);
  if (!band.length) {
    return { reschedule: true, date, start, end, clear: false, free: false, noBand: true, members: [] };
  }
  const coachIds = band.map(coach => Number(coach.id));
  const { startsAt, endsAt } = range(date, start, end);
  const [overlaps, lessonConflicts, requestedOverlap] = await Promise.all([
    bandModel.findOverlapping(startsAt, endsAt, bookingId, connection),
    bandModel.findCoachLessonConflicts(coachIds, startsAt, endsAt, connection),
    bandAvailabilityModel.hasRequestedOverlap(startsAt, endsAt, bookingId, connection)
  ]);
  const bandBusy = overlaps.length > 0 || requestedOverlap;
  const busyCoachIds = new Set(lessonConflicts.map(conflict => Number(conflict.coach_id)));
  const clear = !bandBusy && busyCoachIds.size === 0;
  const members = band.map(coach => {
    const lessonBusy = busyCoachIds.has(Number(coach.id));
    return {
      id: coach.id,
      name: coach.name,
      free: !bandBusy && !lessonBusy,
      reason: bandBusy
        ? 'Another band booking is at this time'
        : lessonBusy ? 'This coach has a lesson at this time' : null
    };
  });
  return {
    reschedule: true,
    date,
    start,
    end,
    clear,
    free: clear,
    noBand: false,
    members
  };
};

function validateDateRange(from, to, maxDays = 90) {
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    throw httpError(400, 'Choose a valid date range.');
  }
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if ((end - start) / 86400000 > maxDays) {
    throw httpError(400, `The date range must be ${maxDays} days or fewer.`);
  }
}

exports.listRequesterBookings = async (requesterId, { from, to, childName } = {}) => {
  validateDateRange(from, to, 14);
  await bandModel.ensureCoachAssignmentSchema();
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  const filters = [
    'requested_by = ?',
    "status IN ('pending', 'approved', 'declined')",
    'DATE(starts_at) BETWEEN ? AND ?'
  ];
  const params = [requesterId, from, to];
  const normalizedChildName = typeof childName === 'string' ? childName.trim() : '';
  if (normalizedChildName) {
    filters.push('for_name = ?');
    params.push(normalizedChildName);
  }
  const [bookings] = await db.execute(
    `SELECT id, DATE_FORMAT(starts_at, '%Y-%m-%d') AS date,
       TIME_FORMAT(starts_at, '%H:%i') AS startTime,
       TIME_FORMAT(ends_at, '%H:%i') AS endTime,
       for_name AS requestedFor, status, decline_reason AS declineReason
     FROM band_bookings
     WHERE ${filters.join(' AND ')}
     ORDER BY starts_at`,
    params
  );
  const proposals = await bandBookingRescheduleModel.getRequesterProposals(
    bookings.map(booking => booking.id)
  );
  const responseSummaries = await bandBookingResponseModel.getSummaries(bookings.map(booking => booking.id));
  return {
    bookings: bookings.map(booking => ({
      ...booking,
      coachResponses: responseSummaries.get(Number(booking.id)) || null,
      rescheduleProposal: proposals.get(Number(booking.id)) || null
    }))
  };
};

exports.list = async tab => {
  await exports.expireCoachResponses();
  await exports.expirePastPending();
  const statuses = {
    pending: ['pending'],
    approved: ['approved'],
    declined: ['declined', 'cancelled'],
    expired: ['expired']
  }[tab] || ['pending'];
  const rows = await bandModel.list(statuses, tab === 'declined' ? 'DESC' : 'ASC');
  const c = await bandModel.counts();
  const responseSummaries = await bandBookingResponseModel.getSummaries(rows.map(row => row.id));
  const reschedules = await bandBookingRescheduleModel.getLatestForBookings(rows.map(row => row.id));
  const bookings = await Promise.all(rows.map(async row => {
    const coachResponses = responseSummaries.get(Number(row.id));
    const reschedule = reschedules.get(Number(row.id));
    const availability = row.status === 'pending'
      ? await exports.availability({
        date: row.date,
        start: row.start_time,
        end: row.end_time,
        excludeId: row.id
      })
      : null;
    return shape(row, availability, coachResponses, reschedule);
  }));
  return {
    counts: {
      pending: c.pending || 0,
      approved: c.approved || 0,
      declined: (c.declined || 0) + (c.cancelled || 0),
      expired: c.expired || 0
    },
    bookings
  };
};

exports.people = () => userModel.listByRoles(['parent', 'student']);

function normalizedEndTime(start, end) {
  const resolvedEnd = end || `${pad(hourOf(start) + 1)}:00`;
  const endHour = Number(resolvedEnd.slice(0, 2));
  if (!/^\d{2}:00$/.test(resolvedEnd || '') ||
      endHour < FIRST_HOUR + 1 ||
      endHour > 17 ||
      endHour <= hourOf(start)) {
    throw httpError(400, 'Choose an end time after the start, no later than 5:00 PM.');
  }
  return resolvedEnd;
}

async function createCoachApprovalRequest({
  requestedBy,
  forName,
  date,
  start,
  end,
  note,
  studentId
}) {
  const activeBand = await coachModel.listBand();
  if (!activeBand.length) throw httpError(409, 'There are no active band coaches right now.');
  const { startsAt, endsAt } = range(date, start, end);
  await bandModel.ensureCoachAssignmentSchema();
  await bandAvailabilityModel.ensureTable();
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  await coachNotificationModel.ensureTable();
  return withTransaction(async connection => {
    const currentBand = await coachModel.listBand(connection);
    if (!currentBand.length) throw httpError(409, 'There are no active band coaches right now.');
    const coachIds = currentBand.map(coach => Number(coach.id));
    const confirmedOverlaps = await bandModel.findOverlapping(startsAt, endsAt, 0, connection);
    if (confirmedOverlaps.length) {
      throw httpError(409, 'Another confirmed band booking overlaps this requested time.');
    }
    if (await bandAvailabilityModel.hasRequestedOverlap(startsAt, endsAt, 0, connection)) {
      throw httpError(409, 'Another band request is already holding part of this time.');
    }
    const coachConflicts = await bandModel.findCoachLessonConflicts(coachIds, startsAt, endsAt, connection);
    if (coachConflicts.length) {
      throw httpError(409, 'One or more coaches already have a lesson during this requested time.');
    }
    if (studentId) {
      const [studentConflicts] = await connection.execute(
        `SELECT id FROM lessons
         WHERE student_id = ? AND COALESCE(status, 'scheduled') NOT IN ('cancelled', 'completed')
           AND starts_at < ? AND ends_at > ?
         LIMIT 1 FOR UPDATE`,
        [studentId, endsAt, startsAt]
      );
      if (studentConflicts.length) {
        throw httpError(409, 'The selected student already has a lesson during this requested time.');
      }
    }

    const bookingId = await bandModel.create({
      requestedBy,
      forName,
      startsAt,
      endsAt,
      note,
      status: 'pending'
    }, connection);
    await bandAvailabilityModel.createRequestedHold({
      startsAt,
      endsAt,
      bookingId,
      createdBy: requestedBy
    }, connection);
    await bandBookingResponseModel.createForCoaches(connection, bookingId, coachIds);
    const booking = await bandModel.findById(bookingId, connection);
    await coachNotificationModel.createBandBookingRequestNotifications(connection, currentBand, booking);
    return { booking: shape(booking) };
  });
}

exports.create = async (
  { requestedBy, forName, date, start, end, note, approve },
  { adminEntry = false, studentId = null } = {}
) => {
  const requester = (await userModel.listByRoles(['parent', 'student'])).find(p => p.id === requestedBy);
  if (!requester) throw httpError(400, 'Choose a parent or student for “Requested by”.');
  let lessonForName = forName.trim();
  if (adminEntry && requester.role === 'student') {
    lessonForName = requester.name;
  } else if (adminEntry && requester.role === 'parent') {
    await childModel.ensureTable();
    const [children] = await db.execute(
      'SELECT child_name FROM parent_children WHERE parent_id = ? AND child_name = ? LIMIT 1',
      [requestedBy, lessonForName]
    );
    if (!children[0]) throw httpError(400, 'Choose a student enrolled under this parent.');
    lessonForName = children[0].child_name;
  }
  const today = getManilaDateTime().date;
  if (date < today) throw httpError(400, 'Choose a date that is today or later.');
  const lastStart = adminEntry ? LAST_START : 16;
  if (!isValidDate(date) || !/^\d{2}:00$/.test(start || '') ||
      hourOf(start) < FIRST_HOUR || hourOf(start) > lastStart) {
    throw httpError(400, 'Choose a valid date and a start time between 7:00 AM and 4:00 PM.');
  }
  const lessonEnd = normalizedEndTime(start, end);
  if (approve && !isAtLeast24HoursAhead(date, start)) {
    throw httpError(400, 'Bookings must be made at least 24 hours before the lesson.');
  }
  if (!approve && !isAtLeast48HoursAhead(date, start)) {
    throw httpError(400, 'Band requests must be made at least 48 hours before the lesson so coaches have time to respond.');
  }
  const { startsAt, endsAt } = range(date, start, lessonEnd);
  if (!approve) {
    return createCoachApprovalRequest({
      requestedBy,
      forName: lessonForName,
      date,
      start,
      end: lessonEnd,
      note,
      studentId: studentId || (requester.role === 'student' ? requestedBy : null)
    });
  }
  let availability;
  if (approve) {
    availability = await exports.availability({ date, start, end: lessonEnd });
    if (availability.noBand) throw httpError(400, 'Turn on the Band switch for coaches first (Coaches page).');
    if (!availability.free) throw httpError(409, 'That time is not free for the whole band.');
  }
  const bookingData = {
    requestedBy, forName: lessonForName, startsAt, endsAt, note,
    status: approve ? 'approved' : 'pending'
  };
  await bandModel.ensureCoachAssignmentSchema();
  await coachNotificationModel.ensureTable();
  await bandAvailabilityNotificationModel.ensureTable();
  return withTransaction(async connection => {
    if (!isAtLeast24HoursAhead(date, start)) {
      throw httpError(409, 'Bookings must be made at least 24 hours before the lesson.');
    }
    const activeBand = await assertFullBandAvailability(date, start, lessonEnd, 0, connection);
    const id = await bandModel.create(bookingData, connection);
    const booking = await bandModel.findById(id, connection);
    await coachNotificationModel.createBandBookingNotifications(connection, activeBand, booking);
    await bandAvailabilityNotificationModel.createBookingApprovedNotification(connection, booking);
    return { booking: shape(booking) };
  });
};

function validateInquiryDetails({ date, start, end, note }) {
  if (!isValidDate(date)) throw httpError(400, 'Choose a valid date.');
  if (date < getManilaDateTime().date) throw httpError(400, 'Choose a date that is today or later.');
  if (!/^(?:0[7-9]|1[0-6]):00$/.test(start || '')) {
    throw httpError(400, 'Choose a start time between 7:00 AM and 4:00 PM (last slot ends at 5:00 PM).');
  }
  normalizedEndTime(start, end);
  if (!isFutureManilaTime(date, start)) throw httpError(400, 'Choose a future booking time.');
  if (!isAtLeast48HoursAhead(date, start)) {
    throw httpError(400, 'Band booking requests must be made at least 48 hours before the lesson so coaches have time to respond.');
  }
  if (note !== undefined && note !== null && typeof note !== 'string') {
    throw httpError(400, 'The note must be text.');
  }
  if (typeof note === 'string' && note.length > 2000) {
    throw httpError(400, 'The note must be 2,000 characters or fewer.');
  }
}

function validateBandName(bandName) {
  if (typeof bandName !== 'string' || !bandName.trim()) {
    throw httpError(400, 'Enter a band, group, or lead member name.');
  }
  if (bandName.trim().length > 100) {
    throw httpError(400, 'The band or lead member name must be 100 characters or fewer.');
  }
  return bandName.trim();
}

const userDisplayName = user => [user.first_name, user.last_name].filter(Boolean).join(' ').trim();

function requestedBandName(bandName, fallbackName) {
  if (bandName === undefined || bandName === null || (typeof bandName === 'string' && !bandName.trim())) {
    return validateBandName(fallbackName.trim() || 'Band booking');
  }
  return validateBandName(bandName);
}

exports.requestByStudent = async (studentId, body = {}) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Invalid band booking request.');
  }
  validateInquiryDetails(body);
  const student = await userModel.findById(studentId);
  if (!student || student.role !== 'student' || Number(student.is_active) !== 1) {
    throw httpError(403, 'Only active student accounts can request a band booking.');
  }
  const forName = requestedBandName(body.bandName, userDisplayName(student));
  return exports.create({
    requestedBy: studentId,
    forName,
    date: body.date,
    start: body.start,
    end: body.end,
    note: body.note,
    approve: false
  });
};

exports.requestByParent = async (parentId, body = {}) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Invalid band booking request.');
  }
  validateInquiryDetails(body);
  const childName = typeof body.childName === 'string' ? body.childName.trim() : '';
  const parent = await userModel.findById(parentId);
  if (!parent || parent.role !== 'parent' || Number(parent.is_active) !== 1) {
    throw httpError(403, 'Only active parent accounts can request a band booking.');
  }
  let forName = requestedBandName(body.bandName, userDisplayName(parent));
  let studentId = null;
  if (childName) {
    await childModel.ensureTable();
    const [children] = await db.execute(
      'SELECT id FROM parent_children WHERE parent_id = ? AND child_name = ? LIMIT 1',
      [parentId, childName]
    );
    if (!children[0]) {
      throw httpError(400, 'Select a valid child for this band booking.');
    }
    forName = childName;
    studentId = await childModel.getStudentIdByName(childName);
  }
  return exports.create({
    requestedBy: parentId,
    forName,
    date: body.date,
    start: body.start,
    end: body.end,
    note: body.note,
    approve: false
  }, { studentId });
};

async function mustFind(id, statuses) {
  await exports.expirePastPending();
  const row = await bandModel.findById(id);
  if (!row) throw httpError(404, 'Request not found.');
  if (statuses && !statuses.includes(row.status)) throw httpError(400, `This request is already ${row.status}.`);
  if (row.status === 'pending' && !isFutureManilaTime(row.date, row.start_time)) {
    await exports.expirePastPending();
    throw httpError(409, 'This request has expired because its requested start time has passed.');
  }
  return row;
}

exports.approve = async id => {
  await exports.expireCoachResponses();
  await exports.expirePastPending();
  await bandModel.ensureCoachAssignmentSchema();
  await bandAvailabilityModel.ensureTable();
  await bandBookingResponseModel.ensureTable();
  await coachNotificationModel.ensureTable();
  await bandAvailabilityNotificationModel.ensureTable();
  const result = await withTransaction(async connection => {
    const row = await bandModel.findByIdForUpdate(id, connection);
    if (!row) throw httpError(404, 'Request not found.');
    if (row.status !== 'pending') throw httpError(400, `This request is already ${row.status}.`);
    if (await bandBookingRescheduleModel.findPendingForBooking(id, connection)) {
      throw httpError(409, 'Wait for coach and requester confirmation of the proposed reschedule before approving.');
    }
    if (!isFutureManilaTime(row.date, row.start_time)) {
      await bandModel.setStatus(id, 'expired', EXPIRED_REASON, connection);
      return { expired: true };
    }
    if (!isAtLeast24HoursAhead(row.date, row.start_time)) {
      throw httpError(409, 'Band bookings must be approved at least 24 hours before the lesson.');
    }
    const coachResponses = await bandBookingResponseModel.getForBooking(id, connection);
    let activeBand;
    if (coachResponses.length) {
      if (coachResponses.some(response => response.status !== 'accepted')) {
        throw httpError(409, 'All active band coaches must accept this request before admin approval.');
      }
      activeBand = await coachModel.listBand(connection);
      const respondedCoachIds = new Set(coachResponses.map(response => Number(response.coach_id)));
      if (!activeBand.length || activeBand.some(coach => !respondedCoachIds.has(Number(coach.id)))) {
        throw httpError(409, 'The active band changed after this request. Ask the current band coaches to review it.');
      }
      const { startsAt, endsAt } = range(row.date, row.start_time, row.end_time);
      const [overlaps, lessonConflicts] = await Promise.all([
        bandModel.findOverlapping(startsAt, endsAt, id, connection),
        bandModel.findCoachLessonConflicts(activeBand.map(coach => Number(coach.id)), startsAt, endsAt, connection)
      ]);
      if (overlaps.length || lessonConflicts.length) {
        throw httpError(409, 'A coach or band booking now conflicts with this requested time.');
      }
    } else {
      const availability = await exports.availability({
        date: row.date,
        start: row.start_time,
        end: row.end_time,
        excludeId: id
      });
      if (availability.noBand) throw httpError(400, 'Turn on the Band switch for coaches first (Coaches page).');
      if (!availability.free) throw httpError(409, 'That time is no longer free for the whole band.');
      activeBand = await assertFullBandAvailability(row.date, row.start_time, row.end_time, id, connection);
    }
    const publishedSlot = await bandAvailabilityModel.getByBookingId(id, connection);
    if (!coachResponses.length && publishedSlot?.status === 'requested') {
      const currentBand = await coachModel.listBand(connection);
      const coachIds = currentBand.map(coach => Number(coach.id));
      if (!await bandAvailabilityModel.hasFullBandAvailability(
        publishedSlot.date, publishedSlot.start, publishedSlot.end, coachIds, connection
      )) {
        throw httpError(409, "A coach's uploaded availability changed. Decline or suggest another time.");
      }
    }
    await bandModel.setStatus(id, 'approved', null, connection);
    await bandAvailabilityModel.setBookingStatus(id, 'booked', connection);
    const booking = await bandModel.findById(id, connection);
    await coachNotificationModel.createBandBookingNotifications(connection, activeBand, booking);
    await bandAvailabilityNotificationModel.createBookingApprovedNotification(connection, booking);
    return { booking: shape(booking) };
  });
  if (result.expired) {
    throw httpError(409, 'This request has expired because its requested start time has passed.');
  }
  return result;
};

exports.respondToCoachRequest = async (id, coachId, decision) => {
  if (!['accept', 'decline'].includes(decision)) {
    throw httpError(400, 'Choose accept or decline.');
  }
  await exports.expireCoachResponses();
  await bandModel.ensureCoachAssignmentSchema();
  await bandBookingResponseModel.ensureTable();
  await bandAvailabilityModel.ensureTable();
  await bandAvailabilityNotificationModel.ensureTable();
  return withTransaction(async connection => {
    const row = await bandModel.findByIdForUpdate(id, connection);
    if (!row || row.status !== 'pending') throw httpError(404, 'Band booking request not found.');
    if (!isAtLeast24HoursAhead(row.date, row.start_time)) {
      throw httpError(409, 'Coach responses close 24 hours before the requested lesson.');
    }
    const activeBand = await coachModel.listBand(connection);
    if (!activeBand.some(coach => Number(coach.id) === Number(coachId))) {
      throw httpError(403, 'Only an active band coach assigned to this request can respond.');
    }
    const response = await bandBookingResponseModel.findForUpdate(id, coachId, connection);
    if (!response) throw httpError(404, 'You are not assigned to this band booking request.');
    if (response.status !== 'pending') {
      throw httpError(409, `You have already ${response.status === 'accepted' ? 'accepted' : 'declined'} this request.`);
    }
    await bandBookingResponseModel.respond(
      id,
      coachId,
      decision === 'accept' ? 'accepted' : 'declined',
      connection
    );
    if (decision === 'decline') {
      await bandBookingResponseModel.closePendingByBooking(id, connection);
      await bandAvailabilityModel.releaseCoachRequestHold(id, row.requested_by, connection);
      await bandModel.setStatus(
        id,
        'declined',
        'A band coach declined this request.',
        connection
      );
      const booking = await bandModel.findById(id, connection);
      await bandAvailabilityNotificationModel.createCoachResponseFailureNotification(
        connection,
        booking,
        'a coach declined it'
      );
    }
    const responses = await bandBookingResponseModel.getForBooking(id, connection);
    return {
      response: decision === 'accept' ? 'accepted' : 'declined',
      acceptedCount: responses.filter(item => item.status === 'accepted').length,
      requiredCount: responses.length,
      declined: responses.some(item => item.status === 'declined')
    };
  });
};

exports.decline = async (id, reason) => {
  const declineReason = typeof reason === 'string' ? reason.trim() : '';
  if (!declineReason) throw httpError(400, 'Please provide a reason for declining this request.');
  if (declineReason.length > 500) throw httpError(400, 'The reason must be 500 characters or fewer.');
  const row = await mustFind(id, ['pending']);
  await bandAvailabilityModel.ensureTable();
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  return withTransaction(async connection => {
    const current = await bandModel.findByIdForUpdate(id, connection);
    if (!current || current.status !== 'pending') {
      throw httpError(400, `This request is already ${current?.status || 'unavailable'}.`);
    }
    await bandBookingRescheduleModel.cancelPendingForBooking(id, connection);
    await bandBookingResponseModel.closePendingByBooking(id, connection);
    await bandModel.setStatus(id, 'declined', declineReason, connection);
    await bandAvailabilityModel.releaseCoachRequestHold(id, row.requested_by, connection);
    return { booking: shape(await bandModel.findById(id, connection)) };
  });
};

exports.reopen = async id => {
  const row = await mustFind(id, ['declined', 'cancelled']);
  if (!isAtLeast24HoursAhead(row.date, row.start_time)) {
    throw httpError(409, 'Band bookings must be reopened at least 24 hours before the lesson.');
  }
  await bandModel.setStatus(id, 'pending');
  return { booking: shape(await bandModel.findById(id)) };
};

exports.cancel = async id => {
  const row = await mustFind(id, ['approved']);
  if (row.past) throw httpError(400, 'This lesson already took place.');
  await bandAvailabilityModel.ensureTable();
  await bandModel.setStatus(id, 'cancelled');
  await bandAvailabilityModel.setBookingStatus(id, 'cancelled');
  return { booking: shape(await bandModel.findById(id)) };
};

exports.suggest = async (id, proposedTime, adminId) => {
  const { date, start } = proposedTime || {};
  await bandModel.ensureCoachAssignmentSchema();
  await bandAvailabilityModel.ensureTable();
  await bandBookingResponseModel.ensureTable();
  await bandBookingRescheduleModel.ensureTable();
  await coachNotificationModel.ensureTable();
  return withTransaction(async connection => {
    const booking = await bandModel.findByIdForUpdate(id, connection);
    if (!booking || booking.status !== 'pending') {
      throw httpError(404, 'Pending band booking request not found.');
    }
    if (isWithinRescheduleCutoff(`${booking.date} ${booking.start_time}:00`)) {
      throw httpError(400, 'Band bookings cannot be rescheduled within 24 hours of their original start time.');
    }
    if (await bandBookingRescheduleModel.findPendingForBooking(id, connection)) {
      throw httpError(409, 'A reschedule proposal is already waiting for coach or requester confirmation.');
    }
    const availability = await exports.rescheduleAvailability({ bookingId: id, date, start }, connection);
    if (!availability.clear) {
      throw httpError(409, availability.noBand
        ? 'There are no active band coaches right now.'
        : 'That range conflicts with a coach lesson or another band booking.');
    }
    const activeBand = await coachModel.listBand(connection);
    const coachIds = activeBand.map(coach => Number(coach.id));
    const { startsAt, endsAt } = range(date, start, availability.end);
    await bandAvailabilityModel.releaseCoachRequestHold(id, booking.requested_by, connection);
    await bandAvailabilityModel.createRequestedHold({
      startsAt,
      endsAt,
      bookingId: id,
      createdBy: booking.requested_by
    }, connection);
    await bandBookingResponseModel.closePendingByBooking(id, connection);
    const rescheduleId = await bandBookingRescheduleModel.create(connection, {
      bookingId: id,
      adminId,
      startsAt,
      endsAt,
      coachIds
    });
    const currentBooking = await bandModel.findById(id, connection);
    const reschedule = await bandBookingRescheduleModel.findByIdForUpdate(rescheduleId, connection);
    await coachNotificationModel.createBandBookingRescheduleNotifications(
      connection,
      activeBand,
      currentBooking,
      reschedule
    );
    return {
      reschedule: {
        id: rescheduleId,
        status: 'pending_coaches',
        date,
        start,
        end: availability.end
      }
    };
  });
};

exports.respondToCoachReschedule = async (id, coachId, decision) => {
  if (!['accept', 'decline'].includes(decision)) {
    throw httpError(400, 'Choose accept or decline.');
  }
  await bandBookingRescheduleModel.ensureTable();
  await bandAvailabilityModel.ensureTable();
  await bandAvailabilityNotificationModel.ensureTable();
  return withTransaction(async connection => {
    const reschedule = await bandBookingRescheduleModel.findByIdForUpdate(id, connection);
    if (!reschedule || reschedule.status !== 'pending_coaches') {
      throw httpError(404, 'Pending band reschedule request not found.');
    }
    if (!isAtLeast24HoursAhead(reschedule.date, reschedule.start_time)) {
      throw httpError(409, 'Coach responses close 24 hours before the proposed lesson.');
    }
    const booking = await bandModel.findByIdForUpdate(reschedule.booking_id, connection);
    if (!booking || booking.status !== 'pending') {
      throw httpError(404, 'Pending band booking request not found.');
    }
    const activeBand = await coachModel.listBand(connection);
    if (!activeBand.some(coach => Number(coach.id) === Number(coachId))) {
      throw httpError(403, 'Only an active band coach assigned to this reschedule can respond.');
    }
    const response = await bandBookingRescheduleModel.getResponseForUpdate(id, coachId, connection);
    if (!response) throw httpError(404, 'You are not assigned to this reschedule request.');
    if (response.status !== 'pending') {
      throw httpError(409, `You have already ${response.status === 'accepted' ? 'accepted' : 'declined'} this reschedule.`);
    }
    await bandBookingRescheduleModel.respond(
      id,
      coachId,
      decision === 'accept' ? 'accepted' : 'declined',
      connection
    );
    if (decision === 'decline') {
      await bandBookingRescheduleModel.closePending(id, connection);
      await bandBookingRescheduleModel.setStatus(id, 'declined', connection);
      await bandAvailabilityModel.releaseCoachRequestHold(
        booking.id,
        booking.requested_by,
        connection
      );
      await bandAvailabilityNotificationModel.createRescheduleCoachFailureNotification(
        connection,
        booking,
        reschedule
      );
    }
    const responses = await bandBookingRescheduleModel.getResponses(id, connection);
    const allAccepted = responses.length > 0 && responses.every(item => item.status === 'accepted');
    let status = decision === 'decline' ? 'declined' : 'pending_coaches';
    if (decision === 'accept' && allAccepted) {
      const respondedCoachIds = new Set(responses.map(item => Number(item.coach_id)));
      if (!activeBand.length || activeBand.some(coach => !respondedCoachIds.has(Number(coach.id)))) {
        throw httpError(409, 'The active band changed. Ask the current band coaches to review this reschedule.');
      }
      await bandBookingRescheduleModel.setStatus(id, 'pending_requester', connection);
      const updatedProposal = await bandBookingRescheduleModel.findByIdForUpdate(id, connection);
      await bandAvailabilityNotificationModel.createBandRescheduleConfirmationNotification(
        connection,
        booking,
        updatedProposal
      );
      status = 'pending_requester';
    }
    return {
      response: decision === 'accept' ? 'accepted' : 'declined',
      acceptedCount: responses.filter(item => item.status === 'accepted').length,
      requiredCount: responses.length,
      declined: responses.some(item => item.status === 'declined'),
      rescheduleStatus: status
    };
  });
};

exports.respondToClientReschedule = async (id, requesterId, decision) => {
  if (!['accept', 'decline'].includes(decision)) {
    throw httpError(400, 'Choose confirm or decline.');
  }
  await bandModel.ensureCoachAssignmentSchema();
  await bandBookingRescheduleModel.ensureTable();
  await bandBookingResponseModel.ensureTable();
  await bandAvailabilityModel.ensureTable();
  return withTransaction(async connection => {
    const reschedule = await bandBookingRescheduleModel.findByIdForUpdate(id, connection);
    if (!reschedule || reschedule.status !== 'pending_requester') {
      throw httpError(404, 'There is no reschedule waiting for your confirmation.');
    }
    const booking = await bandModel.findByIdForUpdate(reschedule.booking_id, connection);
    if (!booking || booking.status !== 'pending' ||
        Number(booking.requested_by) !== Number(requesterId)) {
      throw httpError(403, 'You cannot respond to this band reschedule.');
    }
    if (!isAtLeast24HoursAhead(reschedule.date, reschedule.start_time)) {
      await bandBookingRescheduleModel.setStatus(id, 'timed_out', connection);
      await bandAvailabilityModel.releaseCoachRequestHold(
        booking.id,
        booking.requested_by,
        connection
      );
      return { status: 'timed_out' };
    }
    if (decision === 'decline') {
      await bandBookingRescheduleModel.setStatus(id, 'declined', connection);
      await bandAvailabilityModel.releaseCoachRequestHold(
        booking.id,
        booking.requested_by,
        connection
      );
      return { status: 'declined' };
    }
    const activeBand = await coachModel.listBand(connection);
    const responses = await bandBookingRescheduleModel.getResponses(id, connection);
    const acceptedCoachIds = new Set(
      responses.filter(response => response.status === 'accepted').map(response => Number(response.coach_id))
    );
    if (!activeBand.length || activeBand.some(coach => !acceptedCoachIds.has(Number(coach.id)))) {
      throw httpError(409, 'All active band coaches must accept before confirming this reschedule.');
    }
    const { startsAt, endsAt } = range(reschedule.date, reschedule.start_time, reschedule.end_time);
    await bandModel.setSchedule(booking.id, startsAt, endsAt, connection);
    await bandBookingResponseModel.replaceWithAccepted(
      connection,
      booking.id,
      activeBand.map(coach => Number(coach.id))
    );
    await bandBookingRescheduleModel.setStatus(id, 'accepted', connection);
    return {
      status: 'accepted',
      booking: {
        id: booking.id,
        date: reschedule.date,
        startTime: reschedule.start_time,
        endTime: reschedule.end_time
      }
    };
  });
};

exports.reminders = async () => {
  const bookings = await bandModel.list(['approved']);
  return bookings.filter(booking =>
    isInRescheduleReminderWindow(`${booking.date} ${booking.start_time}:00`)
  );
};

// for the Overview page
exports.pendingForOverview = async () => (await exports.list('pending')).bookings;
exports.approvedThisMonth = () => bandModel.approvedThisMonth();
exports.FIRST_HOUR = FIRST_HOUR;
exports.LAST_START = LAST_START;
