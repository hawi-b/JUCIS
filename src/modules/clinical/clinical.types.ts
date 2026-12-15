import type { Sex, VisitStatus } from "@/generated/prisma/client";

export interface PatientDemographics {
  id: string;
  studentId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  sex: Sex;
  dateOfBirth: Date;
  faculty: string;
  department: string;
  academicYear: number;
  phone: string | null;
  email: string | null;
}

export interface ClinicalPrescriptionItem {
  id: string;
  medication: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string | null;
}

export interface ClinicalMedicalRecord {
  id: string;
  diagnosis: string;
  notes: string | null;
}

export interface ClinicalVisitDoctor {
  id: string;
  name: string;
}

export interface ClinicalVisitHistoryItem {
  id: string;
  reason: string;
  status: VisitStatus;
  createdAt: Date;
  completedAt: Date | null;
  doctor: ClinicalVisitDoctor | null;
  medicalRecord: ClinicalMedicalRecord | null;
  prescriptions: ClinicalPrescriptionItem[];
}

export type PatientHistoryResult =
  | {
      ok: true;
      student: PatientDemographics;
      visits: ClinicalVisitHistoryItem[];
    }
  | {
      ok: false;
      code: "VALIDATION_ERROR" | "NOT_FOUND";
      error: string;
    };

export interface ActiveConsultationVisit {
  id: string;
  studentId: string;
  doctorId: string;
  reason: string;
  status: "WITH_DOCTOR";
  createdAt: Date;
}

export type ConsultationContextResult =
  | {
      ok: true;
      visit: ActiveConsultationVisit;
      student: PatientDemographics;
      previousVisits: ClinicalVisitHistoryItem[];
    }
  | {
      ok: false;
      code:
        | "VALIDATION_ERROR"
        | "NOT_FOUND"
        | "FORBIDDEN"
        | "CONFLICT"
        | "ALREADY_COMPLETED";
      error: string;
      studentId?: string;
    };

export type ConsultationSubmitResult =
  | {
      ok: true;
    }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string>;
    };
