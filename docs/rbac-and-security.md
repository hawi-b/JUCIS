# RBAC & Data Visibility Matrix

All authorization MUST be enforced server-side via `src/lib/auth/`. Inactive users (`User.isActive === false`) are denied all access immediately.

| Capability / Resource | Unauthenticated | `RECEPTIONIST` | `DOCTOR` | `ADMIN` |
| :--- | :--- | :--- | :--- | :--- |
| Search student (`studentId` / `patientNumber`) | Deny (401) | Allow | Allow | Allow |
| Register / edit basic student demographics | Deny (401) | Allow | Deny (403) | Allow |
| Create `Visit` (`WAITING`) & set `reason` | Deny (401) | Allow | Deny (403) | Deny (403) |
| View waiting queue (`WAITING` / `WITH_DOCTOR`) | Deny (401) | Allow (no clinical fields) | Allow | Allow (counts only) |
| Transition `WAITING` → `WITH_DOCTOR` | Deny (401) | Deny (403) | Allow (sets `doctorId`) | Deny (403) |
| Read `MedicalRecord` & `Prescription` history | Deny (401) | **DENY (403) — NEVER LEAK** | Allow | **DENY (403)** (per SRS §3.3) |
| Create/update `MedicalRecord` & `Prescription` | Deny (401) | Deny (403) | Allow (assigned doctor) | Deny (403) |
| Complete visit (`WITH_DOCTOR` → `COMPLETED`) | Deny (401) | Deny (403) | Allow (assigned doctor) | Deny (403) |
| Manage staff (`User` create/disable/role) | Deny (401) | Deny (403) | Deny (403) | Allow |
| View `AuditLog` | Deny (401) | Deny (403) | Deny (403) | Allow |

**Data Leak Prevention:** Queries executed for `RECEPTIONIST` or `ADMIN` MUST NEVER `include` or `select` `MedicalRecord` or `Prescription` relations.
