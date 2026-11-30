const express = require('express');
const router = express.Router();
const adminController = require('../../controllers/admin/adminController');
const { requireAuth, requireRole } = require('../../middleware/auth');
const bandController = require('../../controllers/admin/bandBookingController');
const scheduleController = require('../../controllers/admin/scheduleController');
const paymentController = require('../../controllers/admin/paymentController');
const analyticsController = require('../../controllers/admin/analyticsController');
const peopleController = require('../../controllers/admin/peopleController');
const {
  validateCoach, validateCoachUpdate, validateBandBooking, validateAvailabilityQuery,
  validateReason, validateSlot, validatePayment, validateDateRange
} = require('../../middleware/validate');

router.use(requireAuth, requireRole('admin'));

// Overview
router.get('/overview', adminController.overview);

// Coaches
router.get('/coaches', adminController.listCoaches);
router.post('/coaches', validateCoach, adminController.createCoach);
router.post('/coaches/:id/invite', adminController.resendInvite);
router.patch('/coaches/:id', validateCoachUpdate, adminController.updateCoach);

// Children enrolled under a parent (for Add Band Booking form)
router.get('/people/:parentId/children', async (req, res, next) => {
  try {
    const db = require('../../config/db');
    const [rows] = await db.execute(
      'SELECT id, child_name AS name FROM parent_children WHERE parent_id = ? ORDER BY child_name',
      [req.params.parentId]
    );
    res.json({ success: true, children: rows });
  } catch (e) { next(e); }
});

// Band bookings (fixed addresses first, then the ones with an :id)
router.get('/band-bookings', bandController.list);
router.get('/band-bookings/people', bandController.people);
router.get('/band-bookings/check', validateAvailabilityQuery, bandController.check);
router.post('/band-bookings', validateBandBooking, bandController.create);
router.post('/band-bookings/:id/approve', bandController.approve);
router.post('/band-bookings/:id/decline', validateReason, bandController.decline);
router.post('/band-bookings/:id/reopen', bandController.reopen);
router.post('/band-bookings/:id/cancel', bandController.cancel);
router.post('/band-bookings/:id/suggest', validateSlot, bandController.suggest);

// Schedules
router.get('/schedules', scheduleController.getWeek);

// Payments
router.get('/payments', paymentController.list);
router.post('/payments', validatePayment, paymentController.record);
router.post('/payments/:id/divide', paymentController.divide);

// Analytics
router.get('/analytics', validateDateRange, analyticsController.getAnalytics);

// People (parents & students)
router.get('/people', peopleController.listPeople);

module.exports = router;