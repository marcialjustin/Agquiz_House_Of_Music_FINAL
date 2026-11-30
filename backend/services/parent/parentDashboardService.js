const childModel    = require('../../models/parent/childModel');
const lessonModel   = require('../../models/parent/parentLessonModel');
const userModel     = require('../../models/shared/userModel');
const childService  = require('./childService');

const fmtTime = d => new Date(d).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });
const fmtDateShort = d => new Date(d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const monthAbbr = d => new Date(d).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase();
const dayNum = d => new Date(d).getDate();

exports.get = async parentId => {
  await childModel.ensureTable();
  const [user, children] = await Promise.all([
    userModel.findById(parentId),
    childService.list(parentId)
  ]);

  const childNames = children.map(c => c.name);
  if (!childNames.length) {
    return {
      parentName: `${user.first_name} ${user.last_name}`,
      children: [],
      nextLesson: null,
      upcomingLessons: [],
      stats: { upcoming: 0, completed: 0, unpaid: 0, paid: 0 },
      unpaidLessons: []
    };
  }

  let all = [];
  let stats = { upcoming: 0, unpaid: 0, paid: 0 };
  try {
    [all, stats] = await Promise.all([
      lessonModel.getForChildren(childNames),
      lessonModel.getStats(childNames)
    ]);
  } catch (e) {
    console.warn('parentDashboardService: could not fetch lessons —', e.message);
  }
  stats.completed = all.filter(l => l.status === 'completed').length;

  const upcoming  = all
    .filter(l => l.status === 'scheduled' && new Date(l.startsAt) > new Date())
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

  const unpaid = all.filter(l => l.paymentStatus === 'unpaid' && l.status !== 'cancelled');

  const nextLesson = upcoming[0] || null;
  const isToday = d => new Date(d).toDateString() === new Date().toDateString();
  const isTomorrow = d => {
    const t = new Date(); t.setDate(t.getDate() + 1);
    return new Date(d).toDateString() === t.toDateString();
  };

  return {
    parentName: `${user.first_name} ${user.last_name}`,
    children,
    nextLesson: nextLesson ? {
      ...nextLesson,
      when: isToday(nextLesson.startsAt) ? 'TODAY'
        : isTomorrow(nextLesson.startsAt) ? 'TOMORROW'
        : fmtDateShort(nextLesson.startsAt),
      monthAbbr: monthAbbr(nextLesson.startsAt),
      dayNum: dayNum(nextLesson.startsAt)
    } : null,
    upcomingLessons: upcoming.map(l => ({
      ...l,
      monthAbbr: monthAbbr(l.startsAt),
      dayNum: dayNum(l.startsAt)
    })),
    stats,
    unpaidLessons: unpaid.map(l => ({
      id: l.id,
      studentName: l.studentName,
      dateLabel: fmtDateShort(l.startsAt),
      amount: l.amount,
      coachName: l.coachName
    }))
  };
};