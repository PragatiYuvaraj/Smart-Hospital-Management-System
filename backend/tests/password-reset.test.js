'use strict';

const assert = require('assert');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-reset';

const emailService = require('../src/services/email.service');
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
  const store = new Map();
  const activeUser = {
    _id: 'u_reset_1',
    email: 'doctor@smarthospital.local',
    name: 'Dr. Test',
    status: 'ACTIVE',
    passwordHash: 'old-hash',
    resetTokenHash: null,
    resetTokenExpiresAt: null,
    resetTokenUsedAt: null,
    async save() {
      store.set(this._id, this);
      return this;
    }
  };
  store.set(activeUser._id, activeUser);

  const origFindOne = User.findOne;
  User.findOne = function (query) {
    const exec = async () => {
      for (const doc of store.values()) {
        if (query.email && doc.email === query.email && doc.status === query.status) return doc;
        if (
          query.resetTokenHash &&
          doc.resetTokenHash === query.resetTokenHash &&
          doc.resetTokenUsedAt === null &&
          (!query.resetTokenExpiresAt || doc.resetTokenExpiresAt > query.resetTokenExpiresAt.$gt)
        ) {
          return doc;
        }
      }
      return null;
    };
    return { select: () => exec(), then: (res, rej) => exec().then(res, rej) };
  };

  let lastEmail = null;
  emailService.setTransporterForTest({
    sendMail: async (opts) => {
      lastEmail = opts;
      return { messageId: 'mock-reset-id' };
    }
  });

  let capturedToken = null;

  await runTest('Valid reset request hashes token and sends email', async () => {
    let status = 0;
    let body = null;
    await authController.forgotPassword(
      { body: { email: 'doctor@smarthospital.local' } },
      { status: (s) => ({ json: (b) => { status = s; body = b; } }) },
      () => {}
    );
    assert.strictEqual(status, 200);
    assert.strictEqual(body.success, true);
    assert.ok(lastEmail && lastEmail.to === 'doctor@smarthospital.local');
    const match = lastEmail.text.match(/token=([a-f0-9]{64})/);
    assert.ok(match, 'Reset URL must contain 64-char hex token');
    capturedToken = match[1];
    assert.strictEqual(
      activeUser.resetTokenHash,
      crypto.createHash('sha256').update(capturedToken).digest('hex')
    );
  });

  await runTest('Unknown email returns neutral 200 without sending email', async () => {
    lastEmail = null;
    let status = 0;
    let body = null;
    await authController.forgotPassword(
      { body: { email: 'unknown@smarthospital.local' } },
      { status: (s) => ({ json: (b) => { status = s; body = b; } }) },
      () => {}
    );
    assert.strictEqual(status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(lastEmail, null);
  });

  await runTest('Invalid token is rejected', async () => {
    let status = 0;
    await authController.resetPassword(
      { body: { token: 'bad-token', password: 'NewPassword123!' } },
      { status: (s) => ({ json: () => { status = s; } }) },
      () => {}
    );
    assert.strictEqual(status, 400);
  });

  await runTest('Successful password reset updates password and clears token', async () => {
    let status = 0;
    let body = null;
    await authController.resetPassword(
      { body: { token: capturedToken, password: 'NewPassword123!' } },
      { status: (s) => ({ json: (b) => { status = s; body = b; } }) },
      () => {}
    );
    assert.strictEqual(status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(activeUser.resetTokenHash, null);
    assert.ok(activeUser.resetTokenUsedAt instanceof Date);
  });

  await runTest('Reused token is rejected', async () => {
    let status = 0;
    await authController.resetPassword(
      { body: { token: capturedToken, password: 'AnotherPassword123!' } },
      { status: (s) => ({ json: () => { status = s; } }) },
      () => {}
    );
    assert.strictEqual(status, 400);
  });

  User.findOne = origFindOne;
  emailService.setTransporterForTest(null);

  console.log(`\nPASSWORD_RESET_SUMMARY: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
