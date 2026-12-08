'use strict';

const express = require('express');
const { authenticate } = require('../middleware/auth.middleware');
const { authorizeRole, requirePermission } = require('../middleware/role.middleware');
const intakeController = require('../controllers/intake.controller');

const router = express.Router();

// Patient routes
router.post('/', authenticate, authorizeRole('PATIENT'), intakeController.submitIntake);
router.get('/me', authenticate, authorizeRole('PATIENT'), intakeController.getMyIntakes);

// CMO / Governance routes
router.get('/', authenticate, requirePermission('MANAGE_USERS'), intakeController.listIntakes);
router.post('/:id/assign', authenticate, requirePermission('MANAGE_USERS'), intakeController.assignDoctor);

// Doctor route
router.get('/patient/:patientId', authenticate, authorizeRole('DOCTOR'), intakeController.getPatientIntakeForDoctor);

module.exports = router;
