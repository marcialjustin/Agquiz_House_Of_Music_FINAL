const lessonService = require('../../services/student/lessonService');

const wrap = fn => async (req, res, next) => {
  try { res.json({ success: true, ...(await fn(req)) }); } catch (err) { next(err); }
};

exports.get = wrap(async req => {
  const [lessons, bandBookings] = await Promise.all([
    lessonService.getUpcoming(req.user.id),
    lessonService.getUpcomingBandBookings(req.user.id)
  ]);
  return { lessons, bandBookings };
});
