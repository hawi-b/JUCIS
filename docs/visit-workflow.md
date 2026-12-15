# Visit State Machine & Transactional Rules

## Allowed Status Transitions
1. `WAITING` → `WITH_DOCTOR`
   - Triggered by: `DOCTOR` opening a waiting visit.
   - Side effects: Sets `Visit.doctorId = currentUser.id`.
2. `WITH_DOCTOR` → `COMPLETED`
   - Triggered by: Assigned `DOCTOR` submitting consultation (FR-14).
   - Requirements: Must validate and save `MedicalRecord` (`diagnosis` required, `notes` optional) and 0..N `Prescription` rows (`medication`, `dosage`, `frequency`, `duration`, `instructions`).
   - Side effects: Sets `Visit.status = COMPLETED` and `Visit.completedAt = now()`.
3. **Immutability:** Once `Visit.status === COMPLETED`, status cannot revert and `MedicalRecord` / `Prescription` rows for that visit cannot be edited or deleted in MVP.

## Atomic Transactions (SRS §6.3)
- **Student Registration:** Must run inside `prisma.$transaction` so `patient_number_seq` generation and `AuditLog` creation succeed or roll back together.
- **Complete Visit:** Saving `MedicalRecord`, creating `Prescription[]`, updating `Visit` (`COMPLETED`, `completedAt`), and writing `AuditLog` MUST execute inside a single `prisma.$transaction`.
