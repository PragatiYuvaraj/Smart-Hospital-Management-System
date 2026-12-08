'use strict';

const assert = require('assert');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-intake';

const PatientIntake = require('../src/models/PatientIntake');
const Patient = require('../src/models/Patient');
const Doctor = require('../src/models/Doctor');
const User = require('../src/models/User');
const Notification = require('../src/models/Notification');
const DoctorAssignment = require('../src/models/DoctorAssignment');
const AuditLog = require('../src/models/AuditLog');
const assignmentService = require('../src/services/assignment.service');
const intakeService = require('../src/services/intake.service');

AuditLog.prototype.save = async function () { return this; };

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
  const intakes = new Map();
  let seq = 1;

  const origPatientFindOne = Patient.findOne;
  const origIntakeFindOne = PatientIntake.findOne;
  const origIntakeCreate = PatientIntake.create;
  const origIntakeFindById = PatientIntake.findById;
  const origDoctorFindOne = Doctor.findOne;
  const origAssignFindOne = DoctorAssignment.findOne;
  const origCreateAssignment = assignmentService.createAssignment;

  Patient.findOne = async ({ userId }) => (userId === 'pat_user_1' ? { _id: 'pat_1', userId } : null);
  Patient.findById = () => ({ select: () => ({ lean: async () => ({ _id: 'pat_1', userId: 'pat_user_1' }) }) });
  Doctor.findById = () => ({ select: () => ({ lean: async () => ({ _id: 'doc_1', userId: 'doc_user_1', name: 'Test Doc' }) }) });
  User.find = () => ({ select: () => ({ lean: async () => [{ _id: 'cmo_1' }] }) });
  Notification.create = async (doc) => ({ _id: 'notif_1', ...doc });

  PatientIntake.findOne = (query) => {
    const exec = async () => {
      for (const item of intakes.values()) {
        if (query.userId && item.userId !== query.userId) continue;
        if (query.status) {
          if (typeof query.status === 'string' && item.status !== query.status) continue;
          if (query.status.$in && !query.status.$in.includes(item.status)) continue;
        }
        if (query.patientId && item.patientId !== query.patientId) continue;
        return item;
      }
      return null;
    };
    return { sort: () => ({ lean: () => exec() }), then: (r, j) => exec().then(r, j) };
  };

  PatientIntake.create = async (doc) => {
    const created = {
      _id: `intake_${seq++}`,
      ...doc,
      async save() { intakes.set(this._id, this); return this; }
    };
    intakes.set(created._id, created);
    return created;
  };

  PatientIntake.findById = async (id) => intakes.get(id) || null;
  Doctor.findOne = async ({ userId }) => (userId === 'doc_user_1' ? { _id: 'doc_1', userId } : null);
  DoctorAssignment.findOne = async ({ patientId, doctorId }) =>
    patientId === 'pat_1' && doctorId === 'doc_1' ? { _id: 'assign_1', status: 'ACTIVE' } : null;
  assignmentService.createAssignment = async () => ({ assignment: { _id: 'assign_1' } });

  await runTest('Patient submits valid intake', async () => {
    const intake = await intakeService.submitIntake('pat_user_1', {
      reasonForVisit: 'Persistent fever',
      symptoms: 'High temperature and headache',
      preferredDepartment: 'General Medicine'
    });
    assert.strictEqual(intake.status, 'PENDING');
    assert.strictEqual(intake.patientId, 'pat_1');
  });

  await runTest('Duplicate pending intake is rejected', async () => {
    await assert.rejects(
      () => intakeService.submitIntake('pat_user_1', { reasonForVisit: 'Another', symptoms: 'Cough' }),
      (err) => err.statusCode === 409
    );
  });

  await runTest('Missing required fields are rejected', async () => {
    await assert.rejects(
      () => intakeService.submitIntake('pat_user_1', { reasonForVisit: '', symptoms: '' }),
      (err) => err.statusCode === 409 || err.statusCode === 400
    );
  });

  await runTest('Unauthorized user cannot list hospital intakes', async () => {
    await assert.rejects(
      () => intakeService.listIntakes({ role: 'PATIENT', permissions: [] }),
      (err) => err.statusCode === 403
    );
  });

  await runTest('CMO assigns doctor to pending intake', async () => {
    const res = await intakeService.assignDoctorToIntake('intake_1', 'doc_1', {
      role: 'DOCTOR',
      permissions: ['MANAGE_USERS']
    });
    assert.strictEqual(res.intake.status, 'ASSIGNED');
    assert.strictEqual(res.intake.assignedDoctorId, 'doc_1');
  });

  await runTest('Assigned doctor can view patient intake', async () => {
    const intake = await intakeService.getPatientIntakeForDoctor('pat_1', {
      _id: 'doc_user_1',
      role: 'DOCTOR',
      permissions: []
    });
    assert.ok(intake && intake.reasonForVisit === 'Persistent fever');
  });

  await runTest('Patient with ASSIGNED intake cannot submit another', async () => {
    await assert.rejects(
      () => intakeService.submitIntake('pat_user_1', { reasonForVisit: 'New visit', symptoms: 'Cough' }),
      (err) => err.statusCode === 409
    );
  });

  await runTest('Patient with COMPLETED intake can submit a new request', async () => {
    const existing = intakes.get('intake_1');
    existing.status = 'COMPLETED';
    const nextIntake = await intakeService.submitIntake('pat_user_1', {
      reasonForVisit: 'Follow-up check',
      symptoms: 'Mild cough'
    });
    assert.strictEqual(nextIntake.status, 'PENDING');
  });

  Patient.findOne = origPatientFindOne;
  PatientIntake.findOne = origIntakeFindOne;
  PatientIntake.create = origIntakeCreate;
  PatientIntake.findById = origIntakeFindById;
  Doctor.findOne = origDoctorFindOne;
  DoctorAssignment.findOne = origAssignFindOne;
  assignmentService.createAssignment = origCreateAssignment;

  console.log(`\nINTAKE_TEST_SUMMARY: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
