import type { StudentFieldErrors, StudentSex } from "./student.schema";

/**
 * Demographic-only student projection shared across server and client boundaries.
 * Never includes Visit, MedicalRecord, or Prescription fields.
 */
export interface SafeStudent {
  id: string;
  studentId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  sex: StudentSex;
  dateOfBirth: Date;
  faculty: string;
  department: string;
  academicYear: number;
  phone: string | null;
  email: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type RegisterStudentActionState =
  | { status: "idle" }
  | { status: "success"; student: SafeStudent }
  | {
      status: "duplicate";
      message: string;
      existingStudent: SafeStudent | null;
    }
  | {
      status: "validation_error";
      message: string;
      fieldErrors: StudentFieldErrors;
    }
  | { status: "error"; message: string };
