'use strict';

const intakeService = require('../services/intake.service');

async function submitIntake(req, res, next) {
  try {
    const intake = await intakeService.submitIntake(req.user._id || req.user.id, req.body);
    return res.status(201).json({
      success: true,
      message: 'Patient intake form submitted successfully.',
      data: { intake }
    });
  } catch (err) {
    next(err);
  }
}

async function getMyIntakes(req, res, next) {
  try {
    const intakes = await intakeService.getMyIntakes(req.user._id || req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Intake requests retrieved successfully.',
      data: { intakes }
    });
  } catch (err) {
    next(err);
  }
}

async function listIntakes(req, res, next) {
  try {
    const intakes = await intakeService.listIntakes(req.user, req.query);
    return res.status(200).json({
      success: true,
      message: 'Hospital intake requests retrieved successfully.',
      data: { intakes }
    });
  } catch (err) {
    next(err);
  }
}

async function assignDoctor(req, res, next) {
  try {
    const { doctorId } = req.body || {};
    if (!doctorId) {
      return res.status(400).json({
        success: false,
        message: 'doctorId is required.',
        errors: []
      });
    }
    const result = await intakeService.assignDoctorToIntake(req.params.id, doctorId, req.user);
    return res.status(200).json({
      success: true,
      message: 'Doctor assigned to patient intake successfully.',
      data: result
    });
  } catch (err) {
    next(err);
  }
}

async function getPatientIntakeForDoctor(req, res, next) {
  try {
    const intake = await intakeService.getPatientIntakeForDoctor(req.params.patientId, req.user);
    return res.status(200).json({
      success: true,
      message: 'Patient intake retrieved successfully.',
      data: { intake }
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  submitIntake,
  getMyIntakes,
  listIntakes,
  assignDoctor,
  getPatientIntakeForDoctor
};
