'use strict';

const assert = require('assert');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-audit';

const emailService = require('../src/services/email.service');
const AuditLog = require('../src/models/AuditLog');
AuditLog.prototype.save = async function () { return this; };
const Doctor = require('../src/models/Doctor');
Doctor.findOne = async () => null;
Doctor.create = async (doc) => ({ _id: 'doc_1', ...doc });
const userService = require('../src/services/user.service');
const authController = require('../src/controllers/auth.controller');
const User = require('../src/models/User');

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

(async () => {
  // Mock User model methods for isolated unit/security verification without network MongoDB
  const store = new Map();
  let idSeq = 1;

  const origFindOne = User.findOne;
  const origDeleteOne = User.deleteOne;
  const origSave = User.prototype.save;

  User.findOne = function (query) {
    const exec = async () => {
      for (const doc of store.values()) {
        if (query.email && doc.email === query.email) return doc;
        if (
          query.invitationTokenHash &&
          doc.invitationTokenHash === query.invitationTokenHash &&
          doc.invitationUsedAt === null &&
          (!query.invitationExpiresAt || doc.invitationExpiresAt > query.invitationExpiresAt.$gt)
        ) {
          return doc;
        }
      }
      return null;
    };
    const q = { select: () => exec(), then: (res, rej) => exec().then(res, rej) };
    return q;
  };

  User.deleteOne = async function (query) {
    if (query._id) store.delete(String(query._id));
    return { deletedCount: 1 };
  };

  User.prototype.save = async function () {
    if (!this._id) this._id = `u_${idSeq++}`;
    store.set(String(this._id), this);
    return this;
  };

  let lastEmail = null;
  emailService.setTransporterForTest({
    sendMail: async (opts) => {
      lastEmail = opts;
      return { messageId: 'mock-id' };
    }
  });

  // 1. Valid invitation: token hashed, account INACTIVE, email sent
  let capturedToken = null;
  await runTest('Valid invitation generates hashed token, INACTIVE status, and sends email', async () => {
    const user = await userService.createStaffAccount(
      { name: 'Dr. Audit', email: 'audit.doc@smarthospital.local', role: 'DOCTOR', permissions: ['DUTY_DOCTOR'] },
      'cmo_1'
    );
    assert.strictEqual(user.status, 'INACTIVE');
    assert.ok(lastEmail && lastEmail.to === 'audit.doc@smarthospital.local');
    const match = lastEmail.text.match(/token=([a-f0-9]{64})/);
    assert.ok(match, 'Activation URL must contain 64-char hex token');
    capturedToken = match[1];
    const saved = store.get(String(user._id));
    const expectedHash = crypto.createHash('sha256').update(capturedToken).digest('hex');
    assert.strictEqual(saved.invitationTokenHash, expectedHash);
    assert.notStrictEqual(saved.invitationTokenHash, capturedToken);
  });

  // 2. Rejects PATIENT role
  await runTest('Rejects PATIENT role in staff invitation workflow', async () => {
    await assert.rejects(
      () => userService.createStaffAccount({ name: 'Pat', email: 'p@test.local', role: 'PATIENT' }, 'cmo_1'),
      (err) => err.statusCode === 400
    );
  });

  // 3. Rejects MANAGE_USERS privilege escalation
  await runTest('Rejects MANAGE_USERS privilege escalation', async () => {
    await assert.rejects(
      () => userService.createStaffAccount({ name: 'Doc', email: 'd2@test.local', role: 'DOCTOR', permissions: ['MANAGE_USERS'] }, 'cmo_1'),
      (err) => err.statusCode === 400
    );
  });

  // 4. Failed email delivery keeps INACTIVE account (non-destructive)
  await runTest('Failed email delivery keeps INACTIVE account without throwing', async () => {
    emailService.setTransporterForTest({
      sendMail: async () => { throw new Error('SMTP down'); }
    });
    const created = await userService.createStaffAccount(
      { name: 'Fail Doc', email: 'fail@test.local', role: 'DOCTOR' },
      'cmo_1'
    );
    assert.strictEqual(created.status, 'INACTIVE');
  });

  // 5. Invalid token rejected on activation
  await runTest('Invalid token is rejected on activation', async () => {
    let status = 0;
    let body = null;
    await authController.activateAccount(
      { body: { token: 'invalid-token', password: 'Password123!' } },
      { status: (s) => ({ json: (b) => { status = s; body = b; } }) },
      () => {}
    );
    assert.strictEqual(status, 400);
    assert.strictEqual(body.success, false);
  });

  // 6. Short password rejected on activation
  await runTest('Password shorter than 8 chars is rejected', async () => {
    let status = 0;
    await authController.activateAccount(
      { body: { token: capturedToken, password: 'short' } },
      { status: (s) => ({ json: () => { status = s; } }) },
      () => {}
    );
    assert.strictEqual(status, 400);
  });

  // 7. Successful activation sets ACTIVE and clears token
  await runTest('Successful activation sets ACTIVE and invalidates token', async () => {
    let status = 0;
    let body = null;
    await authController.activateAccount(
      { body: { token: capturedToken, password: 'StrongPassword123!' } },
      { status: (s) => ({ json: (b) => { status = s; body = b; } }) },
      () => {}
    );
    assert.strictEqual(status, 200);
    assert.strictEqual(body.success, true);
  });

  // 8. Reused token is rejected
  await runTest('Reused token is rejected on second activation attempt', async () => {
    let status = 0;
    await authController.activateAccount(
      { body: { token: capturedToken, password: 'AnotherPassword123!' } },
      { status: (s) => ({ json: () => { status = s; } }) },
      () => {}
    );
    assert.strictEqual(status, 400);
  });

  User.findOne = origFindOne;
  User.deleteOne = origDeleteOne;
  User.prototype.save = origSave;
  emailService.setTransporterForTest(null);

  console.log(`\nINVITATION_AUDIT_SUMMARY: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
