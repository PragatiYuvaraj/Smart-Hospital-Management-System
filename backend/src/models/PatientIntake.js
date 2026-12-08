'use strict';

const mongoose = require('mongoose');

const patientIntakeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true
    },
    reasonForVisit: {
      type: String,
      required: [true, 'Reason for visit is required'],
      trim: true,
      maxlength: [300, 'Reason for visit cannot exceed 300 characters']
    },
    symptoms: {
      type: String,
      required: [true, 'Current symptoms are required'],
      trim: true,
      maxlength: [1000, 'Symptoms cannot exceed 1000 characters']
    },
    issueDescription: {
      type: String,
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
      default: ''
    },
    medicalHistory: {
      type: String,
      trim: true,
      maxlength: [2000, 'Medical history cannot exceed 2000 characters'],
      default: ''
    },
    allergies: {
      type: String,
      trim: true,
      maxlength: [500, 'Allergies cannot exceed 500 characters'],
      default: ''
    },
    currentMedications: {
      type: String,
      trim: true,
      maxlength: [500, 'Current medications cannot exceed 500 characters'],
      default: ''
    },
    preferredDepartment: {
      type: String,
      trim: true,
      maxlength: [100, 'Preferred department cannot exceed 100 characters'],
      default: ''
    },
    status: {
      type: String,
      enum: ['PENDING', 'ASSIGNED', 'COMPLETED'],
      default: 'PENDING',
      index: true
    },
    assignedDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      default: null
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorAssignment',
      default: null
    },
    assignedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

patientIntakeSchema.index({ patientId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('PatientIntake', patientIntakeSchema);
