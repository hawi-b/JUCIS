import type { Sex, VisitStatus } from "@/generated/prisma/client";
import type { VisitFieldErrors } from "./visit.schema";

export interface QueueVisitStudent {
  id: string;
  studentId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  sex: Sex;
  faculty: string;
  department: string;
  academicYear: number;
}

export interface QueueVisitDoctor {
  id: string;
  name: string;
}

export interface QueueVisitItem {
  id: string;
  studentId: string;
  doctorId: string | null;
  reason: string;
  status: VisitStatus;
  createdAt: Date;
  completedAt: Date | null;
  student: QueueVisitStudent;
  doctor: QueueVisitDoctor | null;
}

export interface TodayVisitCounts {
  waiting: number;
  withDoctor: number;
  completed: number;
  total: number;
}

export type GetQueueResult =
  | {
      counts: TodayVisitCounts;
    }
  | {
      counts: TodayVisitCounts;
      items: QueueVisitItem[];
    };

export type CreateVisitResult =
  | {
      ok: true;
      visit: QueueVisitItem;
    }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: VisitFieldErrors;
    }
  | {
      ok: false;
      code: "STUDENT_NOT_FOUND";
      error: string;
    }
  | {
      ok: false;
      code: "DUPLICATE_OPEN_VISIT";
      error: string;
      existingVisitId: string;
    };

export type TransitionVisitResult =
  | {
      ok: true;
      visit: QueueVisitItem;
    }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: VisitFieldErrors;
    }
  | {
      ok: false;
      code: "NOT_FOUND";
      error: string;
    }
  | {
      ok: false;
      code: "FORBIDDEN";
      error: string;
    }
  | {
      ok: false;
      code: "ILLEGAL_TRANSITION" | "CONFLICT";
      error: string;
    };

export type RemoveVisitResult =
  | {
      ok: true;
      deletedId: string;
    }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: VisitFieldErrors;
    }
  | {
      ok: false;
      code: "NOT_FOUND";
      error: string;
    }
  | {
      ok: false;
      code: "CONFLICT";
      error: string;
    };
