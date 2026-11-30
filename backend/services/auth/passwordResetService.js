require('dotenv').config();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mailService = require('../admin/mailService');
const passwordResetModel = require('../../models/shared/passwordResetModel');
const userModel = require('../../models/shared/userModel');

const SECRET = process.env.PASSWORD_RESET_SECRET || process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET is missing. Add it to backend/.env (see .env.example).');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const hash = (value, userId) => crypto
  .createHmac('sha256', SECRET)
  .update(`${userId}:${value}`)
  .digest('hex');

exports.requestCode = async email => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await userModel.findByEmail(normalizedEmail);
  if (!user || !Number(user.is_active)) {
    throw httpError(404, 'No account found for this email. Please check the address or sign up for an account.');
  }

  if (!mailService.isConfigured()) {
    throw httpError(503, 'Password reset email is not configured. Please contact the studio.');
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const resetId = await passwordResetModel.createCode(user.id, hash(code, user.id));
  if (!resetId) {
    throw httpError(429, 'Too many requests. Please wait before requesting another verification code.');
  }

  try {
    await mailService.sendPasswordResetCode({
      to: normalizedEmail,
      name: `${user.first_name} ${user.last_name}`.trim(),
      code
    });
  } catch (error) {
    await passwordResetModel.invalidate(resetId);
    console.error('Password reset email delivery failed:', {
      code: error.code || 'unknown',
      command: error.command || 'unknown',
      responseCode: error.responseCode || null
    });
    throw httpError(502, 'We could not send the verification email. Check the mail settings and try again.');
  }

  return { message: 'A verification code has been sent to the email address you entered.' };
};

exports.verifyCode = async (email, code) => {
  const user = await userModel.findByEmail(email.trim().toLowerCase());
  const resetToken = crypto.randomBytes(32).toString('hex');
  const verified = user && Number(user.is_active)
    ? await passwordResetModel.verifyCode(user.id, hash(code, user.id), hash(resetToken, user.id))
    : false;
  if (!verified) throw httpError(400, 'The verification code is invalid or expired.');
  return { resetToken };
};

exports.resetPassword = async (email, resetToken, password) => {
  const user = await userModel.findByEmail(email.trim().toLowerCase());
  const passwordHash = await bcrypt.hash(password, 10);
  const reset = user && Number(user.is_active)
    ? await passwordResetModel.resetPassword(user.id, hash(resetToken, user.id), passwordHash)
    : false;
  if (!reset) throw httpError(400, 'The password reset session is invalid or expired. Request a new code.');
  return { message: 'Your password has been changed. You can now log in.' };
};