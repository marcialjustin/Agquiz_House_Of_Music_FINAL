const parentLessonService = require('../../services/parent/parentLessonService');
const { isInRescheduleReminderWindow } = require('../../utils/dateTime');
const scheduleRequestModel = require('../../models/coach/coachScheduleRequestModel');
const bandAvailabilityNotificationModel = require('../../models/shared/bandAvailabilityNotificationModel');
const db = require('../../config/db');

exports.get = async (req, res, next) => {
  try {
    const data = await parentLessonService.list(req.user.id);
    const notifications = data.upcoming
      .filter(lesson => lesson.startsAtLocal && isInRescheduleReminderWindow(lesson.startsAtLocal))
      .map(lesson => ({
        id: `schedule-reminder-${lesson.id}`,
        type: 'lesson',
        text: lesson.lessonType === 'band'
          ? 'Your child’s band session is in 2 days. Still keeping it? Contact the studio if plans change.'
          : 'Your child’s scheduled session is in 2 days. Still keeping it? If plans change, you can reschedule up to 24 hours before.',
        sub: `${lesson.dateLong} · ${lesson.timeLabel}`,
        link: lesson.lessonType === 'band'
          ? `/parent/lessons?bandBookingId=${lesson.bandBookingId}`
          : `/parent/lessons?lessonId=${lesson.id}`
      }));

    const scheduleUpdates = await scheduleRequestModel.listUpdatesForRequester(req.user.id, 'parent');
    scheduleUpdates.forEach(update => {
      const params = new URLSearchParams({
        child: update.requestedFor,
        date: update.date,
        instrument: update.instrument,
        time: update.startTime24,
        coachId: String(update.coachId)
      });
      notifications.push({
        id: `schedule-${update.status}-${update.id}`,
        type: 'lesson',
        text: update.status === 'published'
          ? `Teacher ${update.coachName} published ${update.date} at ${update.startTime} for ${update.requestedFor}. Book it from the calendar if it is still available.`
          : `Teacher ${update.coachName} declined ${update.requestedFor}'s schedule request for ${update.date} at ${update.startTime}.${update.declineReason ? ` ${update.declineReason}` : ''}`,
        sub: `${update.instrument} · Schedule request`,
        link: `/parent/book?${params.toString()}`
      });
    });

    const [expiredBandBookings] = await db.execute(
      `SELECT id, for_name,
         DATE_FORMAT(starts_at, '%b %e, %Y') AS date_label,
         TIME_FORMAT(starts_at, '%h:%i %p') AS start_label
       FROM band_bookings
       WHERE requested_by = ? AND status = 'expired'
       ORDER BY decided_at DESC
       LIMIT 10`,
      [req.user.id]
    );
    expiredBandBookings.forEach(booking => {
      notifications.push({
        id: `band-expired-${booking.id}`,
        type: 'lesson',
        text: `Your band booking request for ${booking.for_name} expired because its requested start time passed before the studio reviewed it.`,
        sub: `${booking.date_label} · ${booking.start_label}`,
        link: '/parent/book'
      });
    });

    notifications.unshift(...await bandAvailabilityNotificationModel.listForUser(req.user.id));

    res.json({
      success: true,
      notifications: notifications.length
        ? notifications
        : [{ id: 'empty', type: 'empty', text: 'No schedule reminders right now.' }]
    });
  } catch (error) {
    next(error);
  }
};