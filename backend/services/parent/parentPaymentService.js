const childService = require('./childService');
const lessonModel  = require('../../models/parent/parentLessonModel');
const childModel   = require('../../models/parent/childModel');

exports.get = async (parentId, filter) => {
  await childModel.ensureTable();
  const children = await childService.list(parentId);
  const names = children.map(c => c.name);

  if (!names.length) return { payments: [], stats: { owed: 0, paid: 0, upcoming: 0 } };

  let all = [];
  let stats = { upcoming: 0, unpaid: 0, paid: 0 };
  try {
    [all, stats] = await Promise.all([
      lessonModel.getForChildren(names),
      lessonModel.getStats(names)
    ]);
  } catch (e) {
    console.warn('parentPaymentService: could not fetch lessons —', e.message);
  }

  let payments = all.filter(l => l.status !== 'cancelled');
  if (filter === 'unpaid') payments = payments.filter(l => l.paymentStatus === 'unpaid');
  if (filter === 'paid')   payments = payments.filter(l => l.paymentStatus === 'paid');
  payments = payments.sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));

  // upcoming due = unpaid scheduled lessons
  const upcomingDue = all
    .filter(l => l.paymentStatus === 'unpaid' && l.status === 'scheduled')
    .reduce((s, l) => s + l.amount, 0);

  return {
    payments,
    stats: {
      owed: stats.unpaid,
      paid: stats.paid,
      upcoming: upcomingDue
    }
  };
};