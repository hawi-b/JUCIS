import { z } from "zod";

export const STAFF_ROLES = ["RECEPTIONIST", "DOCTOR", "ADMIN"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(120, "Name must be at most 120 characters"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Valid email address is required")
    .max(255, "Email must be at most 255 characters"),
  role: z.enum(STAFF_ROLES),
});

export const updateUserSchema = z
  .object({
    role: z.enum(STAFF_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => v.role !== undefined || v.isActive !== undefined, {
    message: "Provide at least role or isActive to update.",
  });

export const userIdParamSchema = z
  .string()
  .trim()
  .min(1, "User ID is required")
  .max(64, "User ID is too long");

export const auditLogQuerySchema = z.object({
  action: z.string().trim().min(1).max(64).optional(),
  resourceType: z.string().trim().min(1).max(64).optional(),
  userId: z.string().trim().min(1).max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type AuditLogQueryInput = z.infer<typeof auditLogQuerySchema>;
