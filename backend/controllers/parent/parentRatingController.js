const ratingService = require('../../services/parent/parentRatingService');

const wrap = fn => async (req, res, next) => {
  try { res.json({ success: true, ...(await fn(req)) }); } catch (error) { next(error); }
};

exports.list = wrap(async req => ratingService.list(req.user.id));
exports.submit = wrap(async req => ratingService.submit(req.user.id, req.body));