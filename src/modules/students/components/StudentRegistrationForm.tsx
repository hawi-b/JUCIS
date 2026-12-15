"use client";

import * as React from "react";
import Link from "next/link";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Select,
  Tag,
} from "@/components/ui";
import { registerStudentAction } from "../student.actions";
import type { RegisterStudentActionState } from "../student.types";
import { AddToWaitingQueueForm } from "@/modules/visits/components/AddToWaitingQueueForm";

const INITIAL_ACTION_STATE: RegisterStudentActionState = { status: "idle" };

interface FormValues {
  studentId: string;
  firstName: string;
  lastName: string;
  sex: string;
  dateOfBirth: string;
  faculty: string;
  department: string;
  academicYear: string;
  phone: string;
  email: string;
}

const EMPTY_VALUES: FormValues = {
  studentId: "",
  firstName: "",
  lastName: "",
  sex: "",
  dateOfBirth: "",
  faculty: "",
  department: "",
  academicYear: "1",
  phone: "",
  email: "",
};

function StudentRegistrationFormInner({
  canCreateVisit,
  onReset,
}: {
  canCreateVisit: boolean;
  onReset: () => void;
}) {
  const [state, formAction, isPending] = React.useActionState(
    registerStudentAction,
    INITIAL_ACTION_STATE,
  );
  const [values, setValues] = React.useState<FormValues>(EMPTY_VALUES);

  const fieldErrors =
    state.status === "validation_error" ? state.fieldErrors : {};

  function updateField(field: keyof FormValues) {
    return (
      event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
    ) => {
      const nextValue = event.target.value;
      setValues((prev) => ({ ...prev, [field]: nextValue }));
    };
  }

  if (state.status === "success") {
    const { student } = state;
    return (
      <div className="space-y-6">
        <Card accentColor="emerald">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Student Registered</CardTitle>
              <Tag variant="COMPLETED">Patient Number Assigned</Tag>
            </div>
            <CardDescription>
              The student record has been created and assigned a unique Clinic
              Patient Number.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-[#A7F3D0] bg-white p-4 dark:border-emerald-800/60 dark:bg-slate-900/80">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Clinic Patient Number
                  </p>
                  <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {student.patientNumber}
                  </p>
                </div>
                <Tag variant="info">{student.patientNumber}</Tag>
              </div>
              <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2 dark:border-slate-800">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Full Name
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {student.firstName} {student.lastName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    University Student ID
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {student.studentId}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Faculty &amp; Department
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {student.faculty} — {student.department}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Academic Year
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    Year {student.academicYear}
                  </dd>
                </div>
              </dl>
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant={canCreateVisit ? "outline" : "primary"}
              onClick={onReset}
              className="w-full sm:w-auto"
            >
              Register Another Student
            </Button>
            <Link
              href="/reception"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Back to Reception
            </Link>
          </CardFooter>
        </Card>

        {canCreateVisit ? (
          <AddToWaitingQueueForm
            studentId={student.id}
            patientNumber={student.patientNumber}
            studentName={`${student.firstName} ${student.lastName}`}
          />
        ) : null}
      </div>
    );
  }

  return (
    <Card accentColor="blue">
      <CardHeader>
        <CardTitle>Register New Student</CardTitle>
        <CardDescription>
          Enter the student&apos;s university demographics. A unique Clinic
          Patient Number (JU-XXXXXX) will be generated automatically.
        </CardDescription>
      </CardHeader>

      <form action={formAction} noValidate>
        <CardContent className="space-y-5">
          {state.status === "duplicate" ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 dark:border-amber-800/60 dark:bg-amber-950/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#92400E] dark:text-amber-200">
                  {state.message}
                </p>
                {state.existingStudent ? (
                  <Tag variant="info">
                    {state.existingStudent.patientNumber}
                  </Tag>
                ) : null}
              </div>
              {state.existingStudent ? (
                <div className="mt-1.5 space-y-3">
                  <p className="text-sm text-[#78350F] dark:text-amber-300">
                    Existing record:{" "}
                    <span className="font-semibold">
                      {state.existingStudent.firstName}{" "}
                      {state.existingStudent.lastName}
                    </span>{" "}
                    ({state.existingStudent.studentId}) —{" "}
                    {state.existingStudent.faculty},{" "}
                    {state.existingStudent.department}.
                  </p>
                  <div>
                    <Link
                      href={`/students/${state.existingStudent.id}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#F59E0B]/40 bg-white px-4 text-sm font-semibold text-[#92400E] transition-colors hover:bg-amber-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                    >
                      Open Student Profile
                    </Link>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {state.status === "error" ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
            >
              {state.message}
            </div>
          ) : null}

          {state.status === "validation_error" ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
            >
              {state.message}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="University Student ID"
              htmlFor="studentId"
              required
              hint="Example: RU1234/14"
              error={fieldErrors.studentId}
            >
              <Input
                id="studentId"
                name="studentId"
                type="text"
                required
                autoComplete="off"
                placeholder="e.g. RU1234/14"
                value={values.studentId}
                onChange={updateField("studentId")}
                hasError={Boolean(fieldErrors.studentId)}
              />
            </Field>

            <Field
              label="Academic Year"
              htmlFor="academicYear"
              required
              error={fieldErrors.academicYear}
            >
              <Select
                id="academicYear"
                name="academicYear"
                required
                value={values.academicYear}
                onChange={updateField("academicYear")}
                hasError={Boolean(fieldErrors.academicYear)}
              >
                <option value="1">Year 1</option>
                <option value="2">Year 2</option>
                <option value="3">Year 3</option>
                <option value="4">Year 4</option>
                <option value="5">Year 5</option>
                <option value="6">Year 6</option>
                <option value="7">Year 7</option>
                <option value="8">Year 8</option>
              </Select>
            </Field>

            <Field
              label="First Name"
              htmlFor="firstName"
              required
              error={fieldErrors.firstName}
            >
              <Input
                id="firstName"
                name="firstName"
                type="text"
                required
                autoComplete="given-name"
                placeholder="First name"
                value={values.firstName}
                onChange={updateField("firstName")}
                hasError={Boolean(fieldErrors.firstName)}
              />
            </Field>

            <Field
              label="Last Name"
              htmlFor="lastName"
              required
              error={fieldErrors.lastName}
            >
              <Input
                id="lastName"
                name="lastName"
                type="text"
                required
                autoComplete="family-name"
                placeholder="Last name"
                value={values.lastName}
                onChange={updateField("lastName")}
                hasError={Boolean(fieldErrors.lastName)}
              />
            </Field>

            <Field label="Sex" htmlFor="sex" required error={fieldErrors.sex}>
              <Select
                id="sex"
                name="sex"
                required
                value={values.sex}
                onChange={updateField("sex")}
                hasError={Boolean(fieldErrors.sex)}
              >
                <option value="">Select sex</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
              </Select>
            </Field>

            <Field
              label="Date of Birth"
              htmlFor="dateOfBirth"
              required
              error={fieldErrors.dateOfBirth}
            >
              <Input
                id="dateOfBirth"
                name="dateOfBirth"
                type="date"
                required
                value={values.dateOfBirth}
                onChange={updateField("dateOfBirth")}
                hasError={Boolean(fieldErrors.dateOfBirth)}
              />
            </Field>

            <Field
              label="Faculty / College"
              htmlFor="faculty"
              required
              error={fieldErrors.faculty}
            >
              <Input
                id="faculty"
                name="faculty"
                type="text"
                required
                placeholder="e.g. Institute of Technology"
                value={values.faculty}
                onChange={updateField("faculty")}
                hasError={Boolean(fieldErrors.faculty)}
              />
            </Field>

            <Field
              label="Department"
              htmlFor="department"
              required
              error={fieldErrors.department}
            >
              <Input
                id="department"
                name="department"
                type="text"
                required
                placeholder="e.g. Software Engineering"
                value={values.department}
                onChange={updateField("department")}
                hasError={Boolean(fieldErrors.department)}
              />
            </Field>

            <Field
              label="Phone Number"
              htmlFor="phone"
              hint="Optional"
              error={fieldErrors.phone}
            >
              <Input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="e.g. +251 91 234 5678"
                value={values.phone}
                onChange={updateField("phone")}
                hasError={Boolean(fieldErrors.phone)}
              />
            </Field>

            <Field
              label="Email Address"
              htmlFor="email"
              hint="Optional"
              error={fieldErrors.email}
            >
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="e.g. student@ju.edu.et"
                value={values.email}
                onChange={updateField("email")}
                hasError={Boolean(fieldErrors.email)}
              />
            </Field>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/reception"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={isPending}
            className="w-full sm:w-auto"
          >
            {isPending ? "Registering..." : "Register Student"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export interface StudentRegistrationFormProps {
  canCreateVisit?: boolean;
}

export function StudentRegistrationForm({
  canCreateVisit = false,
}: StudentRegistrationFormProps) {
  const [formKey, setFormKey] = React.useState(0);

  return (
    <StudentRegistrationFormInner
      key={formKey}
      canCreateVisit={canCreateVisit}
      onReset={() => setFormKey((prev) => prev + 1)}
    />
  );
}
