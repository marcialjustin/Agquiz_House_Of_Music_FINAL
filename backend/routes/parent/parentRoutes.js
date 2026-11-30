const express = require('express');
const router  = express.Router();
const { requireAuth, requireRole } = require('../../middleware/auth');
const dashCtrl    = require('../../controllers/parent/parentDashboardController');
const childCtrl   = require('../../controllers/parent/childController');
const lessonCtrl  = require('../../controllers/parent/parentLessonController');
const bookCtrl    = require('../../controllers/parent/parentBookController');
const payCtrl     = require('../../controllers/parent/parentPaymentController');
const notificationCtrl = require('../../controllers/parent/parentNotificationController');
const ratingCtrl  = require('../../controllers/parent/parentRatingController');

router.use(requireAuth, requireRole('parent'));

router.get('/dashboard',  dashCtrl.get);
router.get('/children',    childCtrl.list);
router.post('/children',   childCtrl.create);
router.patch('/children/:id', childCtrl.update);
router.delete('/children/:id', childCtrl.remove);
router.get('/lessons',    lessonCtrl.list);
router.get('/lessons/:id/reschedule/dates', lessonCtrl.getRescheduleDates);
router.post('/lessons/:id/reschedule', lessonCtrl.reschedule);
router.get('/ratings',    ratingCtrl.list);
router.post('/ratings',   ratingCtrl.submit);
router.get('/book/slots',       bookCtrl.getSlots);
router.get('/book/coaches',     bookCtrl.getCoaches);
router.get('/book/dates',       bookCtrl.getDates);
router.get('/book/slotsByDate', bookCtrl.getSlotsByDate);
router.get('/book/schedule-requests', bookCtrl.getScheduleRequests);
router.get('/book/schedule-requests/active', bookCtrl.getActiveScheduleRequests);
router.post('/book/schedule-requests', bookCtrl.requestSchedule);
router.post('/book',            bookCtrl.book);
router.post('/book/slot',       bookCtrl.bookSlot);
router.get('/book/band-bookings', bookCtrl.getBandBookings);
router.post('/band-bookings',   bookCtrl.requestBandBooking);
router.post('/band-booking-reschedules/:id/respond', bookCtrl.respondToBandReschedule);
router.get('/payments',   payCtrl.get);
router.get('/notifications', notificationCtrl.get);

module.exports = router;