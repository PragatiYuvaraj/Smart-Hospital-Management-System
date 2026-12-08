'use strict';

const assert = require('assert');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-notifications';

const Notification = require('../src/models/Notification');
const notificationService = require('../src/services/notification.service');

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
  const keys = new Set();
  let seq = 1;

  const origCreate = Notification.create;
  const origUpdateMany = Notification.updateMany;

  Notification.create = async (doc) => {
    if (keys.has(doc.deduplicationKey)) {
      const dup = new Error('Duplicate key');
      dup.code = 11000;
      throw dup;
    }
    keys.add(doc.deduplicationKey);
    const created = { _id: `notif_${seq++}`, ...doc, createdAt: new Date() };
    store.set(created._id, created);
    return created;
  };

  Notification.updateMany = async (filter, update) => {
    let count = 0;
    for (const item of store.values()) {
      if (String(item.recipientId) === String(filter.recipientId) && item.status === filter.status) {
        item.status = update.$set.status;
        item.readAt = update.$set.readAt;
        count++;
      }
    }
    return { modifiedCount: count };
  };

  await runTest('createSafeNotification creates notification for valid recipient', async () => {
    const res = await notificationService.createSafeNotification({
      recipientId: 'user_pat_1',
      type: 'DOCTOR_ASSIGNED',
      title: 'Doctor Assigned',
      message: 'A doctor has been assigned to your care.',
      deduplicationKey: 'TEST:1'
    });
    assert.ok(res && res.status === 'SENT');
  });

  await runTest('createSafeNotification prevents duplicate deduplicationKey', async () => {
    const res = await notificationService.createSafeNotification({
      recipientId: 'user_pat_1',
      type: 'DOCTOR_ASSIGNED',
      title: 'Doctor Assigned',
      message: 'Duplicate',
      deduplicationKey: 'TEST:1'
    });
    assert.strictEqual(res, null);
    assert.strictEqual(store.size, 1);
  });

  await runTest('createSafeNotification safely ignores missing recipientId', async () => {
    const res = await notificationService.createSafeNotification({
      recipientId: null,
      type: 'NEW_MESSAGE',
      title: 'New Message',
      message: 'Test',
      deduplicationKey: 'TEST:2'
    });
    assert.strictEqual(res, null);
  });

  await runTest('markAllAsRead marks all SENT notifications for requesting user', async () => {
    const res = await notificationService.markAllAsRead({ _id: 'user_pat_1', role: 'PATIENT' });
    assert.strictEqual(res.modifiedCount, 1);
    const saved = store.get('notif_1');
    assert.strictEqual(saved.status, 'READ');
  });

  await runTest('markAllAsRead rejects unauthorized role', async () => {
    await assert.rejects(
      () => notificationService.markAllAsRead({ _id: 'u_unknown', role: 'GUEST' }),
      (err) => err.statusCode === 403
    );
  });

  Notification.create = origCreate;
  Notification.updateMany = origUpdateMany;

  console.log(`\nNOTIFICATION_TEST_SUMMARY: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
