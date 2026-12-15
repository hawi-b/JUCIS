# Audit Logging Contract

Every state-changing mutation and sensitive clinical read must insert an `AuditLog` record (`userId`, `action`, `resourceType`, `resourceId`):

| Action Constant | `resourceType` | When Required |
| :--- | :--- | :--- |
| `STUDENT_CREATED` | `Student` | New student registered |
| `STUDENT_UPDATED` | `Student` | Student demographics updated |
| `VISIT_CREATED` | `Visit` | Reception creates a new visit |
| `VISIT_STARTED` | `Visit` | Doctor claims visit (`WAITING` → `WITH_DOCTOR`) |
| `VISIT_COMPLETED` | `Visit` | Doctor completes consultation (`WITH_DOCTOR` → `COMPLETED`) |
| `MEDICAL_HISTORY_VIEWED` | `Student` | Doctor opens a patient's clinical history |
| `USER_CREATED` / `USER_UPDATED` / `USER_DISABLED` | `User` | Admin manages staff accounts |
