import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { AuditAction, recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  registerStudentSchema,
  type StudentFieldErrors,
} from "./student.schema";
import type { SafeStudent } from "./student.types";

/**
 * Explicit demographic-only projection for Student queries.
 * Never selects or includes visits, medicalRecord, or prescriptions.
 */
export const SAFE_STUDENT_SELECT = {
  id: true,
  studentId: true,
  patientNumber: true,
  firstName: true,
  lastName: true,
  sex: true,
  dateOfBirth: true,
  faculty: true,
  department: true,
  academicYear: true,
  phone: true,
  email: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.StudentSelect;

export type RegisterStudentResult =
  | { ok: true; student: SafeStudent }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: StudentFieldErrors;
    }
  | {
      ok: false;
      code: "DUPLICATE_STUDENT_ID";
      error: string;
      existingStudent: SafeStudent | null;
    };

const DUPLICATE_STUDENT_MESSAGE =
  "A student with this University ID is already registered.";

function extractFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): StudentFieldErrors {
  const fieldErrors: StudentFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !(field in fieldErrors)) {
      fieldErrors[field as keyof StudentFieldErrors] = issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Validates and atomically registers a first-time student, letting PostgreSQL
 * assign `patientNumber` via `patient_number_seq` and recording `STUDENT_CREATED`
 * in the same transaction.
 */
export async function registerStudent(
  actorId: string,
  rawInput: unknown,
): Promise<RegisterStudentResult> {
  const parsed = registerStudentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please correct the highlighted fields and try again.",
      fieldErrors: extractFieldErrors(parsed.error.issues),
    };
  }

  const data = parsed.data;

  // Fast-path duplicate check avoids burning patient_number_seq on known duplicates.
  const existing = await prisma.student.findUnique({
    where: { studentId: data.studentId },
    select: SAFE_STUDENT_SELECT,
  });

  if (existing) {
    return {
      ok: false,
      code: "DUPLICATE_STUDENT_ID",
      error: DUPLICATE_STUDENT_MESSAGE,
      existingStudent: existing,
    };
  }

  try {
    const student = await prisma.$transaction(async (tx) => {
      const created = await tx.student.create({
        data: {
          studentId: data.studentId,
          firstName: data.firstName,
          lastName: data.lastName,
          sex: data.sex,
          dateOfBirth: data.dateOfBirth,
          faculty: data.faculty,
          department: data.department,
          academicYear: data.academicYear,
          phone: data.phone,
          email: data.email,
        },
        select: SAFE_STUDENT_SELECT,
      });

      await recordAuditLog(tx, {
        userId: actorId,
        action: AuditAction.STUDENT_CREATED,
        resourceType: "Student",
        resourceId: created.id,
      });

      return created;
    });

    return { ok: true, student };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existingStudent = await prisma.student.findUnique({
        where: { studentId: data.studentId },
        select: SAFE_STUDENT_SELECT,
      });

      return {
        ok: false,
        code: "DUPLICATE_STUDENT_ID",
        error: DUPLICATE_STUDENT_MESSAGE,
        existingStudent,
      };
    }

    throw error;
  }
}
