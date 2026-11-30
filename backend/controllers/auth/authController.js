const authService = require('../../services/auth/authService');
const inviteService = require('../../services/auth/inviteService');
const passwordResetService = require('../../services/auth/passwordResetService');

exports.signup = async (req, res, next) => {
  try {
    const result = await authService.signup(req.body);
    res.status(201).json({ success: true, ...result });
  } catch (err) { next(err); }
};

exports.login = async (req, res, next) => {
  try {
    const result = await authService.login(req.body);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

exports.requestPasswordReset = async (req, res, next) => {
  try {
    const result = await passwordResetService.requestCode(req.body.email);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

exports.verifyPasswordResetCode = async (req, res, next) => {
  try {
    const result = await passwordResetService.verifyCode(req.body.email, req.body.code);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const result = await passwordResetService.resetPassword(
      req.body.email,
      req.body.resetToken,
      req.body.password
    );
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

exports.me = async (req, res, next) => {
  try {
    const user = await authService.getMe(req.user.id);
    res.json({ success: true, user });
  } catch (err) { next(err); }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const user = await authService.updateProfileEmail(req.user.id, req.body.email);
    res.json({ success: true, user });
  } catch (err) { next(err); }
};

// Coach opens an invite link
exports.inviteInfo = async (req, res, next) => {
  try { res.json({ success: true, ...(await inviteService.inviteInfo(req.params.token)) }); } catch (err) { next(err); }
};

exports.acceptInvite = async (req, res, next) => {
  try { res.json({ success: true, ...(await inviteService.acceptInvite(req.params.token, req.body.password)) }); } catch (err) { next(err); }
};