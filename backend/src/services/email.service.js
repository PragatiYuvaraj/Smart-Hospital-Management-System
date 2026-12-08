'use strict';

const nodemailer = require('nodemailer');
const env = require('../config/env');

let customTransporter = null;

function setTransporterForTest(transporter) {
  customTransporter = transporter;
}

function getTransporter() {
  if (customTransporter) {
    return customTransporter;
  }

  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    const err = new Error('Email service is not configured. Please set SMTP_HOST, SMTP_USER, and SMTP_PASS.');
    err.statusCode = 500;
    throw err;
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || 587,
    secure: Number(env.SMTP_PORT) === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    }
  });
}

async function sendStaffInvitationEmail({ to, name, role, activationUrl, expiresHours = 48 }) {
  const transporter = getTransporter();
  const roleLabel = role === 'PHARMACY' ? 'Pharmacy Staff' : 'Doctor';

  const subject = 'Your SHMS Account Has Been Created';
  const text = [
    `Hello ${name},`,
    '',
    `Your ${roleLabel} account on Smart Hospital Management System (SHMS) has been created by the hospital administration.`,
    `Registered Email: ${to}`,
    '',
    `Please set your password and activate your account using the secure link below (valid for ${expiresHours} hours):`,
    '',
    activationUrl,
    '',
    'If you did not expect this account, please contact the hospital administration immediately.'
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #15221e;">
      <div style="background: #064e3b; color: #ffffff; padding: 20px 24px; border-radius: 8px 8px 0 0;">
        <h2 style="margin: 0; font-size: 20px;">Your SHMS Account Has Been Created</h2>
      </div>
      <div style="padding: 24px; border: 1px solid #e2e8e4; border-top: none; border-radius: 0 0 8px 8px;">
        <p>Hello <strong>${name}</strong>,</p>
        <p>Your <strong>${roleLabel}</strong> account on Smart Hospital Management System (SHMS) has been created by the hospital administration.</p>
        <p><strong>Registered Email:</strong> ${to}</p>
        <p>Click the button below to set your password and activate your account. This link expires in <strong>${expiresHours} hours</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${activationUrl}" style="background: #064e3b; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
            Set Password &amp; Activate Account
          </a>
        </p>
        <p style="font-size: 13px; color: #64756d;">If you did not expect this account, please contact hospital administration immediately.</p>
        <p style="font-size: 12px; word-break: break-all; color: #0f766e;">${activationUrl}</p>
      </div>
    </div>
  `;

  const info = await transporter.sendMail({
    from: env.EMAIL_FROM || env.SMTP_USER,
    to,
    subject,
    text,
    html
  });

  console.info('[Email] Staff invitation dispatch result:', {
    messageId: info && info.messageId,
    accepted: info && info.accepted,
    rejected: info && info.rejected,
    response: info && info.response
  });

  if (info && Array.isArray(info.rejected) && info.rejected.length > 0) {
    throw new Error(`Recipient rejected by SMTP server: ${info.rejected.join(', ')}`);
  }

  return info;
}

async function sendPasswordResetEmail({ to, name, resetUrl, expiresMinutes = 30 }) {
  const transporter = getTransporter();
  const subject = 'Smart Hospital — Password Reset Request';
  const text = [
    `Hello ${name || 'User'},`,
    '',
    `We received a request to reset your Smart Hospital password. Use the link below within ${expiresMinutes} minutes:`,
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.'
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #15221e;">
      <div style="background: #064e3b; color: #ffffff; padding: 20px 24px; border-radius: 8px 8px 0 0;">
        <h2 style="margin: 0; font-size: 20px;">Smart Hospital — Password Reset</h2>
      </div>
      <div style="padding: 24px; border: 1px solid #e2e8e4; border-top: none; border-radius: 0 0 8px 8px;">
        <p>Hello <strong>${name || 'User'}</strong>,</p>
        <p>Click the button below to reset your password. This link expires in <strong>${expiresMinutes} minutes</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background: #064e3b; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #64756d;">If you did not request this, you can safely ignore this email.</p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: env.EMAIL_FROM || env.SMTP_USER,
    to,
    subject,
    text,
    html
  }).catch((err) => {
    console.error('[Email] Failed to send password reset email:', {
      code: err && err.code,
      responseCode: err && err.responseCode,
      command: err && err.command
    });
    throw err;
  });
}

async function verifySmtpConnection() {
  const transporter = getTransporter();
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    console.error('[Email] SMTP verification failed:', {
      code: err && err.code,
      responseCode: err && err.responseCode,
      command: err && err.command
    });
    throw err;
  }
}

module.exports = {
  sendStaffInvitationEmail,
  sendPasswordResetEmail,
  verifySmtpConnection,
  setTransporterForTest
};
