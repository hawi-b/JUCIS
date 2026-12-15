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
