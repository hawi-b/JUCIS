import { z } from "zod";

export const studentRecordIdSchema = z
  .string()
  .trim()
  .min(1, "Student record ID is required")
  .max(64, "Student record ID is invalid");

export const visitRecordIdSchema = z
  .string()
  .trim()
  .min(1, "Visit ID is required")
  .max(64, "Visit ID is invalid");

export const prescriptionInputSchema = z.object({
  medication: z
    .string()
    .trim()
    .min(1, "Medication name is required")
    .max(200, "Medication name must be at most 200 characters"),
  dosage: z
    .string()
    .trim()
    .min(1, "Dosage is required")
    .max(100, "Dosage must be at most 100 characters"),
  frequency: z
    .string()
    .trim()
    .min(1, "Frequency is required")
    .max(100, "Frequency must be at most 100 characters"),
  duration: z
    .string()
    .trim()
    .min(1, "Duration is required")
    .max(100, "Duration must be at most 100 characters"),
  instructions: z
    .string()
    .trim()
    .max(500, "Instructions must be at most 500 characters")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export const consultationInputSchema = z.object({
  diagnosis: z
    .string()
    .trim()
    .min(1, "Diagnosis is required")
    .max(5000, "Diagnosis must be at most 5000 characters"),
  notes: z
    .string()
    .trim()
    .max(5000, "Clinical notes must be at most 5000 characters")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  prescriptions: z
    .array(prescriptionInputSchema)
    .max(20, "Maximum 20 prescriptions per consultation")
    .default([]),
});

export type PrescriptionInput = z.infer<typeof prescriptionInputSchema>;
export type ConsultationInput = z.infer<typeof consultationInputSchema>;
