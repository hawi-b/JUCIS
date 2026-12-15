import { z } from "zod";

export const createVisitSchema = z.object({
  studentId: z.string().trim().min(1, "Student ID is required").max(64),
  reason: z
    .string()
    .trim()
    .min(2, "Reason for visit is required")
    .max(500, "Reason must be 500 characters or fewer"),
});

export const updateVisitStatusSchema = z.object({
  status: z.enum(["WAITING", "WITH_DOCTOR", "COMPLETED"]),
});

export const visitIdSchema = z
  .string()
  .trim()
  .min(1, "Visit ID is required")
  .max(64);

export type CreateVisitInput = z.infer<typeof createVisitSchema>;
export type UpdateVisitStatusInput = z.infer<typeof updateVisitStatusSchema>;
export type VisitFieldErrors = Partial<Record<"studentId" | "reason" | "status" | "visitId", string>>;
