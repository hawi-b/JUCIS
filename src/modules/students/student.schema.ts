import { z } from "zod";

export const SEX_VALUES = ["MALE", "FEMALE"] as const;
export type StudentSex = (typeof SEX_VALUES)[number];

/**
 * Trims optional string inputs and normalizes empty strings to null.
 */
export function normalizeOptionalString(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "string") {
    return String(value);
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parseUtcDateOnly(value: unknown): Date | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function getTodayUtcMidnight(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

const dateOfBirthSchema = z
  .unknown()
  .transform((val, ctx) => {
    const parsed = parseUtcDateOnly(val);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a valid date of birth (YYYY-MM-DD)",
      });
      return z.NEVER;
    }

    if (parsed.getTime() > getTodayUtcMidnight().getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Date of birth cannot be in the future",
      });
      return z.NEVER;
    }

    return parsed;
  });

export const registerStudentSchema = z.object({
  studentId: z
    .string({ message: "University Student ID is required" })
    .trim()
    .min(2, "University Student ID must be at least 2 characters")
    .max(64, "University Student ID must be at most 64 characters"),
  firstName: z
    .string({ message: "First name is required" })
    .trim()
    .min(1, "First name is required")
    .max(100, "First name must be at most 100 characters"),
  lastName: z
    .string({ message: "Last name is required" })
    .trim()
    .min(1, "Last name is required")
    .max(100, "Last name must be at most 100 characters"),
  sex: z.enum(SEX_VALUES, {
    message: "Select Male or Female",
  }),
  dateOfBirth: dateOfBirthSchema,
  faculty: z
    .string({ message: "Faculty is required" })
    .trim()
    .min(2, "Faculty must be at least 2 characters")
    .max(120, "Faculty must be at most 120 characters"),
  department: z
    .string({ message: "Department is required" })
    .trim()
    .min(2, "Department must be at least 2 characters")
    .max(120, "Department must be at most 120 characters"),
  academicYear: z.coerce
    .number({ message: "Academic year must be a number between 1 and 8" })
    .int("Academic year must be a whole number")
    .min(1, "Academic year must be between 1 and 8")
    .max(8, "Academic year must be between 1 and 8"),
  phone: z.preprocess(
    normalizeOptionalString,
    z
      .string()
      .max(30, "Phone number must be at most 30 characters")
      .regex(/^[+\d\s().-]+$/, "Enter a valid phone number")
      .nullable(),
  ),
  email: z.preprocess(
    normalizeOptionalString,
    z
      .string()
      .email("Enter a valid email address")
      .max(255, "Email must be at most 255 characters")
      .nullable(),
  ),
});

export type RegisterStudentInput = z.infer<typeof registerStudentSchema>;

export type StudentFieldErrors = Partial<
  Record<keyof RegisterStudentInput, string>
>;

export const searchStudentSchema = z.object({
  query: z
    .string({ message: "University ID or Patient Number is required" })
    .trim()
    .min(2, "Enter at least 2 characters to search")
    .max(64, "Search query must be at most 64 characters"),
});

export type SearchStudentInput = z.infer<typeof searchStudentSchema>;

export type SearchStudentFieldErrors = Partial<
  Record<keyof SearchStudentInput, string>
>;

export const studentRecordIdSchema = z
  .string({ message: "Student record ID is required" })
  .trim()
  .min(1, "Student record ID is required")
  .max(64, "Student record ID is invalid");
