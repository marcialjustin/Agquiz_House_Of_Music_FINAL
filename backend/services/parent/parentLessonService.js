const childService  = require('./childService');
const lessonModel   = require('../../models/parent/parentLessonModel');
const childModel    = require('../../models/parent/childModel');
const rescheduleModel = require('../../models/student/rescheduleModel');
const { isFutureManilaDateTime } = require('../../utils/dateTime');

const fmtDate = dateTime => {
  const [year, month, day] = dateTime.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day, 12).toLocaleDateString('en-PH', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
};
const fmtTime = dateTime => {
  const [hour, minute] = dateTime.slice(11, 16).split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
};

exports.list = async (parentId, childName) => {
  await childModel.ensureTable();

  const children = await childService.list(parentId);

  if (!children.length) {
    return { upcoming: [], completed: [], scheduled: [], stats: { upcoming: 0, unpaid: 0, paid: 0 }, children: [] };
  }

  const names = childName
    ? children.filter(c => c.name === childName).map(c => c.name)
    : children.map(c => c.name);

  if (!names.length) {
    return { upcoming: [], completed: [], scheduled: [], stats: { upcoming: 0, unpaid: 0, paid: 0 }, children };
  }

  let soloLessons = [];
  let bandLessons = [];
  let stats = { upcoming: 0, unpaid: 0, paid: 0 };

  try {
    soloLessons = await lessonModel.getForChildren(names);
    soloLessons = await Promise.all(soloLessons.map(async lesson => {
      if (lesson.status !== 'scheduled') return lesson;
      const request = await rescheduleModel.findByLesson(lesson.id);
      if (!request) return lesson;
      return {
        ...lesson,
        reschedule: {
          id: request.id,
          newStartsAt: request.new_starts_at_local,
          newEndsAt: request.new_ends_at_local,
          newDateLabel: fmtDate(request.new_starts_at_local),
          newTimeLabel: `${fmtTime(request.new_starts_at_local)} – ${fmtTime(request.new_ends_at_local)}`,
          reason: request.reason,
          status: request.status,
          requester: 'student',
          createdAt: request.created_at
        }
      };
    }));
  } catch (e) {
    console.warn('parentLessonService solo:', e.message);
  }

  try {
    bandLessons = await lessonModel.getBandBookingsForChildren(names);
  } catch (e) {
    console.warn('parentLessonService band:', e.message);
  }

  try {
    stats = await lessonModel.getStats(names);
  } catch (e) {
    console.warn('parentLessonService stats:', e.message);
  }

  // Merge solo + band, sort by date
  const all = [...soloLessons, ...bandLessons]
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

  const upcoming  = all.filter(l => l.status === 'scheduled' && isFutureManilaDateTime(l.startsAtLocal));
  const completed = all.filter(l => l.status === 'completed').sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));

  const scheduled = soloLessons.filter(lesson => lesson.status === 'scheduled');
  return { upcoming, completed, scheduled, stats, children };
};