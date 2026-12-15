"use server";

import {
  ForbiddenError,
  requireRole,
  UnauthorizedError,
} from "@/lib/auth";
import {
  registerStudent,
  searchStudentByIdentifier,
} from "./student.service";
import type {
  RegisterStudentActionState,
  SearchStudentActionState,
} from "./student.types";

function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/**
 * Server Action for registering a new student from the reception form.
 * Enforces RECEPTIONIST or ADMIN role before reading or mutating any data.
 */
export async function registerStudentAction(
  _prevState: RegisterStudentActionState,
  formData: FormData,
): Promise<RegisterStudentActionState> {
  let actorId: string;

  try {
    const user = await requireRole(["RECEPTIONIST", "ADMIN"]);
    actorId = user.id;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return {
        status: "error",
        message: "Authentication required. Please sign in to continue.",
      };
    }
    if (error instanceof ForbiddenError) {
      return {
        status: "error",
        message: "You do not have permission to register students.",
      };
    }
    return {
      status: "error",
      message: "Unable to verify staff permissions. Please try again.",
    };
  }

  const rawInput = {
    studentId: getFormString(formData, "studentId"),
    firstName: getFormString(formData, "firstName"),
    lastName: getFormString(formData, "lastName"),
    sex: getFormString(formData, "sex"),
    dateOfBirth: getFormString(formData, "dateOfBirth"),
    faculty: getFormString(formData, "faculty"),
    department: getFormString(formData, "department"),
    academicYear: getFormString(formData, "academicYear"),
    phone: getFormString(formData, "phone"),
    email: getFormString(formData, "email"),
  };

  try {
    const result = await registerStudent(actorId, rawInput);

    if (result.ok) {
      return {
        status: "success",
        student: result.student,
      };
    }

    if (result.code === "DUPLICATE_STUDENT_ID") {
      return {
        status: "duplicate",
        message: result.error,
        existingStudent: result.existingStudent,
      };
    }

    return {
      status: "validation_error",
      message: result.error,
      fieldErrors: result.fieldErrors,
    };
  } catch {
    return {
      status: "error",
      message: "Unable to register student right now. Please try again.",
    };
  }
}

/**
 * Server Action for searching a student by University ID or Patient Number.
 * Enforces RECEPTIONIST, DOCTOR, or ADMIN role before querying.
 */
export async function searchStudentAction(
  _prevState: SearchStudentActionState,
  formData: FormData,
): Promise<SearchStudentActionState> {
  try {
    await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"]);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return {
        status: "error",
        message: "Authentication required. Please sign in to continue.",
      };
    }
    if (error instanceof ForbiddenError) {
      return {
        status: "error",
        message: "You do not have permission to search students.",
      };
    }
    return {
      status: "error",
      message: "Unable to verify staff permissions. Please try again.",
    };
  }

  const query = getFormString(formData, "query");

  try {
    const result = await searchStudentByIdentifier({ query });

    if (!result.ok) {
      return {
        status: "validation_error",
        message: result.error,
        fieldErrors: result.fieldErrors,
      };
    }

    if (!result.found) {
      return {
        status: "not_found",
        message: "No registered student matched that University ID or Patient Number.",
      };
    }

    return {
      status: "found",
      student: result.student,
    };
  } catch {
    return {
      status: "error",
      message: "Unable to search students right now. Please try again.",
    };
  }
}
