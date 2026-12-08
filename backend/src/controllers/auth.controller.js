const crypto = require('crypto');
const User = require('../models/User');
const env = require('../config/env');
const { sendPasswordResetEmail } = require('../services/email.service');
const authService = require('../services/auth.service');

/**
 * @route   POST /api/auth/register
 * @desc    Patient self-registration
 * @access  Public
 */
const register = async (req, res, next) => {
  try {
    const { name, email, password, dateOfBirth } = req.body || {};
    const result = await authService.registerPatient({
      name,
      email,
      password,
      dateOfBirth
    });

    res.status(201).json({
      success: true,
      message: 'Patient registered successfully.',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   POST /api/auth/login
 * @desc    User login (Doctor, Patient, Pharmacy)
 * @access  Public
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await authService.loginUser({ email, password });

    res.status(200).json({
      success: true,
      message: 'Login successful.',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route   GET /api/auth/me
 * @desc    Get currently authenticated user's profile
 * @access  Private
 */
const getMe = async (req, res, next) => {
  try {
    const user = await authService.getUserProfile(req.user._id);

    res.status(200).json({
      success: true,
      message: 'User profile retrieved successfully.',
      data: { user }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/activate
 * Activate a staff account using a single-use invitation token and set password.
 */
const activateAccount = async (req, res, next) => {
  try {
    const { token, password } = req.body || {};

    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Invitation token is required.',
        errors: []
      });
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
        errors: []
      });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const user = await User.findOne({
      invitationTokenHash: tokenHash,
      invitationUsedAt: null,
      invitationExpiresAt: { $gt: new Date() }
    }).select('+invitationTokenHash +passwordHash');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired invitation link.',
        errors: []
      });
    }

    user.passwordHash = password; // pre-save bcrypt hook hashes this
    user.status = 'ACTIVE';
    user.invitationTokenHash = null;
    user.invitationExpiresAt = null;
    user.invitationUsedAt = new Date();
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Account activated successfully. You can now sign in.',
      data: { email: user.email, role: user.role }
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/auth/forgot-password
 * Neutral response regardless of whether email exists.
 */
const forgotPassword = async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
        errors: []
      });
    }

    const neutralMessage = 'If an account with that email exists, a password reset link has been sent.';
    const user = await User.findOne({ email, status: 'ACTIVE' });

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      user.resetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      user.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      user.resetTokenUsedAt = null;
      await user.save();

      const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
        expiresMinutes: 30
      });
    }

    return res.status(200).json({
      success: true,
      message: neutralMessage,
      data: null
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/auth/reset-password
 * Verify single-use reset token and update password.
 */
const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body || {};

    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Reset token is required.',
        errors: []
      });
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
        errors: []
      });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const user = await User.findOne({
      resetTokenHash: tokenHash,
      resetTokenUsedAt: null,
      resetTokenExpiresAt: { $gt: new Date() }
    }).select('+resetTokenHash +passwordHash');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired password reset link.',
        errors: []
      });
    }

    user.passwordHash = password;
    user.resetTokenHash = null;
    user.resetTokenExpiresAt = null;
    user.resetTokenUsedAt = new Date();
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password has been reset successfully. You can now sign in.',
      data: null
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  register,
  login,
  getMe,
  activateAccount,
  forgotPassword,
  resetPassword
};
