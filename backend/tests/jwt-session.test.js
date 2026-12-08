'use strict';

const assert = require('assert');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-session';

const env = require('../src/config/env');
const User = require('../src/models/User');
const generateToken = require('../src/utils/generateToken');
const { authenticate } = require('../src/middleware/auth.middleware');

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
  const mockUser = {
    _id: 'user_jwt_1',
    email: 'doc@smarthospital.local',
    role: 'DOCTOR',
    permissions: [],
    status: 'ACTIVE',
    tokenVersion: 0
  };

  const origFindById = User.findById;
  User.findById = async (id) => (id === mockUser._id ? mockUser : null);

  async function invokeAuth(token) {
    let status = 200;
    let body = null;
    let nextCalled = false;
    const req = { headers: token ? { authorization: `Bearer ${token}` } : {} };
    const res = {
      status(s) {
        status = s;
        return { json(b) { body = b; } };
      }
    };
    await authenticate(req, res, () => { nextCalled = true; });
    return { status, body, nextCalled };
  }

  const initialToken = generateToken(mockUser);

  await runTest('Valid JWT with matching tokenVersion is accepted', async () => {
    const r = await invokeAuth(initialToken);
    assert.strictEqual(r.nextCalled, true);
  });

  await runTest('Expired JWT is rejected with 401', async () => {
    const expired = jwt.sign({ id: mockUser._id, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: -10 });
    const r = await invokeAuth(expired);
    assert.strictEqual(r.nextCalled, false);
    assert.strictEqual(r.status, 401);
  });

  await runTest('Old JWT is rejected after password change/reset increments tokenVersion', async () => {
    mockUser.tokenVersion = 1;
    const r = await invokeAuth(initialToken);
    assert.strictEqual(r.nextCalled, false);
    assert.strictEqual(r.status, 401);
  });

  await runTest('New JWT after login with updated tokenVersion is accepted', async () => {
    const newToken = generateToken(mockUser);
    const r = await invokeAuth(newToken);
    assert.strictEqual(r.nextCalled, true);
  });

  await runTest('Existing JWT is rejected after account deactivation', async () => {
    const activeToken = generateToken(mockUser);
    mockUser.status = 'INACTIVE';
    const r = await invokeAuth(activeToken);
    assert.strictEqual(r.nextCalled, false);
    assert.strictEqual(r.status, 403);
  });

  User.findById = origFindById;
  console.log(`\nJWT_SESSION_SUMMARY: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
