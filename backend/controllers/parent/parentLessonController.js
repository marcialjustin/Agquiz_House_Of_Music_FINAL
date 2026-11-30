const svc = require('../../services/parent/parentLessonService');
const rescheduleService = require('../../services/student/rescheduleService');
const wrap = fn => async (req,res,next) => { try { res.json({ success:true,...(await fn(req)) }); } catch(e){ next(e); } };
exports.list = wrap(async req => svc.list(req.user.id, req.query.child || null));
exports.getRescheduleDates = wrap(async req => {
  const data = await svc.list(req.user.id);
  const lesson = [...data.upcoming, ...data.completed].find(item => item.id === Number(req.params.id));
  if (!lesson) throw Object.assign(new Error('Lesson not found.'), { status: 404 });
  return rescheduleService.getAvailableDates({
    lessonId: lesson.id,
    studentId: lesson.studentId
  });
});
exports.reschedule = wrap(async req => {
  const { date, hour, reason } = req.body;
  if (!date || hour === undefined) throw Object.assign(new Error('date and hour are required.'), { status: 400 });
  // Verify lesson belongs to one of this parent's children
  const data = await svc.list(req.user.id);
  const all = [...data.upcoming, ...data.completed];
  const lesson = all.find(l => l.id === Number(req.params.id));
  if (!lesson) throw Object.assign(new Error('Lesson not found.'), { status: 404 });
  return rescheduleService.submitByCoachId({
    lessonId: Number(req.params.id),
    coachId: lesson.coachId,
    date, hour: Number(hour), reason
  });
});