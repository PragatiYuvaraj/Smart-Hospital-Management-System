import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface PatientIntakeItem {
  _id: string;
  userId: string;
  patientId: any;
  reasonForVisit: string;
  symptoms: string;
  issueDescription?: string;
  medicalHistory?: string;
  allergies?: string;
  currentMedications?: string;
  preferredDepartment?: string;
  status: 'PENDING' | 'ASSIGNED' | 'COMPLETED';
  assignedDoctorId?: {
    _id: string;
    name: string;
    specialization: string;
    department: string;
    doctorNumber?: string;
  } | null;
  createdAt: string;
}

export interface SubmitIntakePayload {
  reasonForVisit: string;
  symptoms: string;
  issueDescription?: string;
  medicalHistory?: string;
  allergies?: string;
  currentMedications?: string;
  preferredDepartment?: string;
}

@Injectable({
  providedIn: 'root'
})
export class IntakeService {
  private readonly apiUrl = `${environment.apiUrl}/intakes`;

  constructor(private http: HttpClient) {}

  submitIntake(payload: SubmitIntakePayload): Observable<{ success: boolean; message: string; data: { intake: PatientIntakeItem } }> {
    return this.http.post<{ success: boolean; message: string; data: { intake: PatientIntakeItem } }>(
      this.apiUrl,
      payload
    );
  }

  getMyIntakes(): Observable<{ success: boolean; data: { intakes: PatientIntakeItem[] } }> {
    return this.http.get<{ success: boolean; data: { intakes: PatientIntakeItem[] } }>(`${this.apiUrl}/me`);
  }

  listIntakes(filter?: { status?: string; department?: string }): Observable<{ success: boolean; data: { intakes: PatientIntakeItem[] } }> {
    let params = new HttpParams();
    if (filter?.status) params = params.set('status', filter.status);
    if (filter?.department) params = params.set('department', filter.department);
    return this.http.get<{ success: boolean; data: { intakes: PatientIntakeItem[] } }>(this.apiUrl, { params });
  }

  assignDoctor(intakeId: string, doctorId: string): Observable<{ success: boolean; message: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; data: any }>(
      `${this.apiUrl}/${encodeURIComponent(intakeId)}/assign`,
      { doctorId }
    );
  }

  getPatientIntakeForDoctor(patientId: string): Observable<{ success: boolean; data: { intake: PatientIntakeItem | null } }> {
    return this.http.get<{ success: boolean; data: { intake: PatientIntakeItem | null } }>(
      `${this.apiUrl}/patient/${encodeURIComponent(patientId)}`
    );
  }
}
