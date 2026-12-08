'use strict';

const PatientIntake = require('../models/PatientIntake');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const User = require('../models/User');
const DoctorAssignment = require('../models/DoctorAssignment');
const assignmentService = require('./assignment.service');
const { recordAudit } = require('./audit.service');
const { createSafeNotification } = require('./notification.service');

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const canManage = (user) => Boolean(user && (user.permissions || []).includes('MANAGE_USERS'));

async function submitIntake(userId, payload = {}) {
  const patient = await Patient.findOne({ userId });
  if (!patient) {
    throw createError(404, 'Patient profile not found.');
  }

  const existingActive = await PatientIntake.findOne({
    userId,
    status: { $in: ['PENDING', 'ASSIGNED'] }
  });
  if (existingActive) {
    throw createError(
      409,
      existingActive.status === 'ASSIGNED'
        ? 'You already have an active assigned intake request.'
        : 'You already have a pending intake request awaiting review.'
    );
  }

  const reasonForVisit = typeof payload.reasonForVisit === 'string' ? payload.reasonForVisit.trim() : '';
  const symptoms = typeof payload.symptoms === 'string' ? payload.symptoms.trim() : '';

  if (!reasonForVisit) {
    throw createError(400, 'Reason for visit is required.');
  }
  if (!symptoms) {
    throw createError(400, 'Current symptoms are required.');
  }

  const intake = await PatientIntake.create({
    userId,
    patientId: patient._id,
    reasonForVisit,
    symptoms,
    issueDescription: typeof payload.issueDescription === 'string' ? payload.issueDescription.trim() : '',
    medicalHistory: typeof payload.medicalHistory === 'string' ? payload.medicalHistory.trim() : '',
    allergies: typeof payload.allergies === 'string' ? payload.allergies.trim() : '',
    currentMedications: typeof payload.currentMedications === 'string' ? payload.currentMedications.trim() : '',
    preferredDepartment: typeof payload.preferredDepartment === 'string' ? payload.preferredDepartment.trim() : '',
    status: 'PENDING'
  });

  await recordAudit({
    actorId: userId,
    action: 'PATIENT_INTAKE_SUBMITTED',
    resourceType: 'PatientIntake',
    resourceId: intake._id,
    accessType: 'SELF_SERVICE'
  });

  const cmoUsers = await User.find({ permissions: 'MANAGE_USERS', status: 'ACTIVE' }).select('_id').lean();
  for (const cmo of cmoUsers) {
    await createSafeNotification({
      recipientId: cmo._id,
      type: 'INTAKE_SUBMITTED',
      title: 'New Patient Intake Request',
      message: 'A new patient intake request is awaiting doctor assignment.',
      deduplicationKey: `INTAKE_SUBMITTED:${intake._id}:${cmo._id}`
    });
  }

  return intake;
}

async function getMyIntakes(userId) {
  return PatientIntake.find({ userId })
    .populate('assignedDoctorId', 'name specialization department doctorNumber')
    .sort({ createdAt: -1 })
    .lean();
}

async function listIntakes(requestingUser, { status, department } = {}) {
  if (!canManage(requestingUser)) {
    throw createError(403, 'You are not authorized to view hospital intake requests.');
  }

  const filter = {};
  if (status && ['PENDING', 'ASSIGNED', 'COMPLETED'].includes(status.toUpperCase())) {
    filter.status = status.toUpperCase();
  }
  if (department && typeof department === 'string' && department.trim()) {
    filter.preferredDepartment = new RegExp(department.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }

  return PatientIntake.find(filter)
    .populate('patientId', 'name patientNumber age gender phone')
    .populate('assignedDoctorId', 'name specialization department doctorNumber')
    .sort({ createdAt: -1 })
    .lean();
}

async function assignDoctorToIntake(intakeId, doctorId, requestingUser) {
  if (!canManage(requestingUser)) {
    throw createError(403, 'You are not authorized to assign doctors to intake requests.');
  }

  const intake = await PatientIntake.findById(intakeId);
  if (!intake) {
    throw createError(404, 'Intake request not found.');
  }
  if (intake.status === 'ASSIGNED') {
    throw createError(409, 'This intake request has already been assigned.');
  }

  const result = await assignmentService.createAssignment(
    { patientId: String(intake.patientId), doctorId: String(doctorId) },
    requestingUser
  );

  intake.status = 'ASSIGNED';
  intake.assignedDoctorId = doctorId;
  intake.assignmentId = result.assignment ? result.assignment._id : null;
  intake.assignedAt = new Date();
  await intake.save();

  const [assignedDoctor, intakePatient] = await Promise.all([
    Doctor.findById(doctorId).select('userId name').lean(),
    Patient.findById(intake.patientId).select('userId').lean()
  ]);

  if (assignedDoctor && assignedDoctor.userId) {
    await createSafeNotification({
      recipientId: assignedDoctor.userId,
      type: 'DOCTOR_ASSIGNED',
      title: 'New Patient Assigned',
      message: 'A patient has been assigned to your care.',
      deduplicationKey: `DOCTOR_ASSIGNED:DOC:${intake._id}:${assignedDoctor.userId}`
    });
  }
  if (intakePatient && intakePatient.userId) {
    await createSafeNotification({
      recipientId: intakePatient.userId,
      type: 'DOCTOR_ASSIGNED',
      title: 'Doctor Assigned',
      message: assignedDoctor
        ? `Dr. ${assignedDoctor.name} has been assigned to your care.`
        : 'A doctor has been assigned to your care.',
      deduplicationKey: `DOCTOR_ASSIGNED:PAT:${intake._id}:${intakePatient.userId}`
    });
  }

  return { intake, assignment: result.assignment };
}

async function getPatientIntakeForDoctor(patientId, requestingUser) {
  if (!requestingUser || requestingUser.role !== 'DOCTOR') {
    throw createError(403, 'Only doctors may access patient intake details.');
  }

  const doctor = await Doctor.findOne({ userId: requestingUser._id || requestingUser.id });
  if (!doctor) {
    throw createError(404, 'Doctor profile not found.');
  }

  const isPrivileged =
    (requestingUser.permissions || []).includes('DUTY_DOCTOR') ||
    (requestingUser.permissions || []).includes('MANAGE_USERS');

  if (!isPrivileged) {
    const activeAssignment = await DoctorAssignment.findOne({
      patientId,
      doctorId: doctor._id,
      status: 'ACTIVE'
    });
    if (!activeAssignment) {
      throw createError(403, 'You are not assigned to this patient.');
    }
  }

  return PatientIntake.findOne({ patientId })
    .sort({ createdAt: -1 })
    .lean();
}

module.exports = {
  submitIntake,
  getMyIntakes,
  listIntakes,
  assignDoctorToIntake,
  getPatientIntakeForDoctor
};
