import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role, Sex, VisitStatus } from "../src/generated/prisma/client";

const directUrl = process.env.DIRECT_URL;
if (!directUrl) {
  throw new Error("DIRECT_URL must be set to seed the database.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: directUrl }),
});

async function main() {
  const staff = [
    { id: "seed-user-1", name: "Test Receptionist", email: "reception@example.test", role: Role.RECEPTIONIST, isActive: true },
    { id: "seed-user-2", name: "Test Doctor", email: "doctor@example.test", role: Role.DOCTOR, isActive: true },
    { id: "seed-user-3", name: "Test Admin", email: "admin@example.test", role: Role.ADMIN, isActive: true },
    { id: "seed-user-4", name: "Inactive Staff", email: "inactive@example.test", role: Role.DOCTOR, isActive: false },
  ];
  for (const u of staff) {
    await prisma.user.upsert({ where: { email: u.email }, update: {}, create: u });
  }

  const students = [
    ["RU0001/15", "Abebe", "Kebede", Sex.MALE, "2003-04-12", "Engineering", "Computing", 3],
    ["RU0002/15", "Tigist", "Alemu", Sex.FEMALE, "2004-01-30", "Health Sciences", "Nursing", 2],
    ["RU0003/15", "Dawit", "Bekele", Sex.MALE, "2002-09-05", "Natural Sciences", "Physics", 4],
    ["RU0004/15", "Hanna", "Tesfaye", Sex.FEMALE, "2003-11-21", "Business", "Accounting", 3],
    ["RU0005/15", "Samuel", "Girma", Sex.MALE, "2004-06-17", "Engineering", "Civil", 1],
  ] as const;

  for (const [studentId, firstName, lastName, sex, dob, faculty, department, academicYear] of students) {
    await prisma.student.upsert({
      where: { studentId },
      update: {},
      create: { studentId, firstName, lastName, sex, dateOfBirth: new Date(dob), faculty, department, academicYear },
    });
  }

  const byStudentId = async (studentId: string) =>
    (await prisma.student.findUniqueOrThrow({ where: { studentId } })).id;

  const visits = [
    { id: "seed-visit-1", s: "RU0001/15", reason: "Headache", status: VisitStatus.WAITING },
    { id: "seed-visit-2", s: "RU0002/15", reason: "Fever and cough", status: VisitStatus.WAITING },
    { id: "seed-visit-3", s: "RU0003/15", reason: "Stomach pain", status: VisitStatus.WITH_DOCTOR, doctorId: "seed-user-2" },
    { id: "seed-visit-4", s: "RU0004/15", reason: "Skin rash", status: VisitStatus.COMPLETED, doctorId: "seed-user-2" },
    { id: "seed-visit-5", s: "RU0005/15", reason: "Follow-up check", status: VisitStatus.COMPLETED, doctorId: "seed-user-2" },
  ];

  for (const v of visits) {
    const studentId = await byStudentId(v.s);
    const completedAt = v.status === VisitStatus.COMPLETED ? new Date() : null;
    await prisma.visit.upsert({
      where: { id: v.id },
      update: {},
      create: { id: v.id, studentId, reason: v.reason, status: v.status, doctorId: v.doctorId, completedAt },
    });
  }

  await prisma.medicalRecord.upsert({
    where: { visitId: "seed-visit-4" },
    update: {},
    create: { visitId: "seed-visit-4", diagnosis: "Contact dermatitis", notes: "Advised to avoid irritant." },
  });
  await prisma.prescription.upsert({
    where: { id: "seed-rx-1" },
    update: {},
    create: {
      id: "seed-rx-1", visitId: "seed-visit-4", medication: "Hydrocortisone cream 1%",
      dosage: "Thin layer", frequency: "Twice daily", duration: "7 days",
    },
  });
}

main().finally(() => prisma.$disconnect());