const express = require('express');
const router = express.Router();
const authController = require('../../controllers/auth/authController');
const {
  validateSignup,
  validateLogin,
  validateProfile,
  validateNewPassword,
  validatePasswordResetEmail,
  validatePasswordResetCode,
  validatePasswordReset
} = require('../../middleware/validate');
const { requireAuth, requireRole } = require('../../middleware/auth');

router.post('/signup', validateSignup, authController.signup);
router.post('/login', validateLogin, authController.login);
router.post('/forgot-password', validatePasswordResetEmail, authController.requestPasswordReset);
router.post('/verify-reset-code', validatePasswordResetCode, authController.verifyPasswordResetCode);
router.post('/reset-password', validatePasswordReset, authController.resetPassword);
router.get('/me', requireAuth, authController.me);
router.patch('/profile', requireAuth, requireRole('student', 'parent'), validateProfile, authController.updateProfile);

router.get('/invite/:token', authController.inviteInfo);
router.post('/invite/:token', validateNewPassword, authController.acceptInvite);

module.exports = router;