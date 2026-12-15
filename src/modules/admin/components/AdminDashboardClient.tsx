"use client";

import * as React from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
} from "@/components/ui";
import { STAFF_ROLES, type StaffRole } from "../admin.schema";

export interface ClientAdminUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientAuditLogEntry {
  id: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: StaffRole;
  } | null;
}

export interface ClientPaginatedAuditLogs {
  items: ClientAuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface AdminDashboardClientProps {
  currentAdminId: string;
  initialUsers: ClientAdminUser[];
  initialAuditLogs: ClientPaginatedAuditLogs;
}

const AUDIT_ACTION_OPTIONS = [
  "USER_CREATED",
  "USER_UPDATED",
  "USER_DISABLED",
  "STUDENT_CREATED",
  "STUDENT_UPDATED",
  "VISIT_CREATED",
  "VISIT_STARTED",
  "VISIT_COMPLETED",
  "VISIT_REMOVED",
  "MEDICAL_HISTORY_VIEWED",
] as const;

const RESOURCE_TYPE_OPTIONS = [
  "User",
  "Student",
  "Visit",
  "MedicalRecord",
] as const;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getRoleTagVariant(role: StaffRole): "info" | "WITH_DOCTOR" | "neutral" {
  if (role === "ADMIN") return "info";
  if (role === "DOCTOR") return "WITH_DOCTOR";
  return "neutral";
}

function getActionTagVariant(
  action: string,
): "COMPLETED" | "danger" | "info" | "neutral" {
  if (action.endsWith("_CREATED") || action.endsWith("_COMPLETED")) {
    return "COMPLETED";
  }
  if (action.endsWith("_DISABLED") || action.endsWith("_REMOVED")) {
    return "danger";
  }
  if (action.endsWith("_UPDATED") || action.endsWith("_STARTED")) {
    return "info";
  }
  return "neutral";
}

export function AdminDashboardClient({
  currentAdminId,
  initialUsers,
  initialAuditLogs,
}: AdminDashboardClientProps) {
  const [activeTab, setActiveTab] = React.useState<"staff" | "audit">("staff");

  // Staff state
  const [users, setUsers] = React.useState<ClientAdminUser[]>(initialUsers);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<StaffRole>("RECEPTIONIST");
  const [createPending, setCreatePending] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = React.useState<
    Record<string, string>
  >({});
  const [staffFeedback, setStaffFeedback] = React.useState<string | null>(null);
  const [staffActionError, setStaffActionError] = React.useState<string | null>(
    null,
  );
  const [updatingUserId, setUpdatingUserId] = React.useState<string | null>(
    null,
  );

  // Audit log state
  const [auditLogs, setAuditLogs] =
    React.useState<ClientPaginatedAuditLogs>(initialAuditLogs);
  const [actionFilter, setActionFilter] = React.useState("");
  const [resourceFilter, setResourceFilter] = React.useState("");
  const [appliedAction, setAppliedAction] = React.useState("");
  const [appliedResource, setAppliedResource] = React.useState("");
  const [auditLoading, setAuditLoading] = React.useState(false);
  const [auditError, setAuditError] = React.useState<string | null>(null);

  const activeCount = users.filter((u) => u.isActive).length;
  const inactiveCount = users.length - activeCount;

  async function fetchAuditLogs(
    page: number,
    nextAction = appliedAction,
    nextResource = appliedResource,
  ) {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(auditLogs.pageSize));
      if (nextAction) params.set("action", nextAction);
      if (nextResource) params.set("resourceType", nextResource);

      const response = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });

      const payload = (await response.json().catch(() => null)) as
        | (ClientPaginatedAuditLogs & { error?: string })
        | null;

      if (!response.ok || !payload) {
        setAuditError(payload?.error ?? "Unable to load audit logs.");
        return;
      }

      setAuditLogs(payload);
    } catch {
      setAuditError("Network error while loading audit logs.");
    } finally {
      setAuditLoading(false);
    }
  }

  async function handleCreateStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatePending(true);
    setCreateError(null);
    setCreateFieldErrors({});
    setStaffFeedback(null);

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, role }),
      });

      const payload = (await response.json().catch(() => null)) as {
        user?: ClientAdminUser;
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (!response.ok || !payload?.user) {
        setCreateError(payload?.error ?? "Failed to create staff account.");
        setCreateFieldErrors(payload?.fieldErrors ?? {});
        return;
      }

      setUsers((prev) => [payload.user!, ...prev]);
      setName("");
      setEmail("");
      setRole("RECEPTIONIST");
      setStaffFeedback("Staff account created and audit log recorded.");
      void fetchAuditLogs(1);
    } catch {
      setCreateError("Network error while creating staff account.");
    } finally {
      setCreatePending(false);
    }
  }

  async function handleUpdateUser(
    targetUserId: string,
    patch: { role?: StaffRole; isActive?: boolean },
  ) {
    setUpdatingUserId(targetUserId);
    setStaffActionError(null);
    setStaffFeedback(null);

    try {
      const response = await fetch(`/api/admin/users/${targetUserId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });

      const payload = (await response.json().catch(() => null)) as {
        user?: ClientAdminUser;
        error?: string;
      } | null;

      if (!response.ok || !payload?.user) {
        setStaffActionError(payload?.error ?? "Unable to update staff account.");
        return;
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === targetUserId ? payload.user! : u)),
      );
      setStaffFeedback("Staff account updated and audit log recorded.");
      void fetchAuditLogs(1);
    } catch {
      setStaffActionError("Network error while updating staff account.");
    } finally {
      setUpdatingUserId(null);
    }
  }

  function handleApplyAuditFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedAction(actionFilter);
    setAppliedResource(resourceFilter);
    void fetchAuditLogs(1, actionFilter, resourceFilter);
  }

  function handleResetAuditFilters() {
    setActionFilter("");
    setResourceFilter("");
    setAppliedAction("");
    setAppliedResource("");
    void fetchAuditLogs(1, "", "");
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* KPI Summary Row */}
      <section
        aria-label="Administration summary"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <Card accentColor="blue">
          <CardContent className="pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Total Staff
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              {users.length}
            </p>
          </CardContent>
        </Card>

        <Card accentColor="emerald">
          <CardContent className="pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Active Staff
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              {activeCount}
            </p>
          </CardContent>
        </Card>

        <Card accentColor="amber">
          <CardContent className="pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Inactive Staff
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              {inactiveCount}
            </p>
          </CardContent>
        </Card>

        <Card accentColor="purple">
          <CardContent className="pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Audit Events
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              {auditLogs.total}
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Section Tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-3 dark:border-slate-700"
      >
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === "staff"}
          variant={activeTab === "staff" ? "primary" : "secondary"}
          size="md"
          onClick={() => setActiveTab("staff")}
        >
          Staff Management
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === "audit"}
          variant={activeTab === "audit" ? "primary" : "secondary"}
          size="md"
          onClick={() => {
            setActiveTab("audit");
            void fetchAuditLogs(auditLogs.page);
          }}
        >
          Audit Logs
        </Button>
      </div>

      {activeTab === "staff" ? (
        <div className="space-y-6">
          {/* Create Staff Account */}
          <Card>
            <CardHeader>
              <CardTitle>Create Staff Account</CardTitle>
              <CardDescription>
                Pre-provision a clinic staff member so they can sign in with their verified institutional email.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateStaff}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
              >
                <Field
                  label="Full Name"
                  htmlFor="staff-name"
                  required
                  error={createFieldErrors.name}
                >
                  <Input
                    id="staff-name"
                    name="name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dr. Hanna Tesfaye"
                    required
                    minLength={2}
                    maxLength={120}
                  />
                </Field>

                <Field
                  label="Staff Email"
                  htmlFor="staff-email"
                  required
                  error={createFieldErrors.email}
                >
                  <Input
                    id="staff-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@ju.edu.et"
                    required
                    maxLength={255}
                  />
                </Field>

                <Field
                  label="Role"
                  htmlFor="staff-role"
                  required
                  error={createFieldErrors.role}
                >
                  <Select
                    id="staff-role"
                    name="role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={createPending}
                    className="w-full"
                  >
                    Create Staff
                  </Button>
                </div>
              </form>

              {createError ? (
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {createError}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Feedback Banners */}
          {staffFeedback ? (
            <div
              role="status"
              className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#065F46] dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              {staffFeedback}
            </div>
          ) : null}

          {staffActionError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {staffActionError}
            </div>
          ) : null}

          {/* Staff Directory */}
          <Card>
            <CardHeader>
              <CardTitle>Staff Directory</CardTitle>
              <CardDescription>
                Manage staff roles and account activation status. Self-lockout and last-admin removal are blocked.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {users.length === 0 ? (
                <EmptyState
                  title="No staff accounts found"
                  description="Create the first staff account using the form above."
                />
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Staff Member</TableHead>
                          <TableHead>Role</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Change Role</TableHead>
                          <TableHead>Account Access</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {users.map((staff) => {
                          const isSelf = staff.id === currentAdminId;
                          const isBusy = updatingUserId === staff.id;
                          return (
                            <TableRow key={staff.id}>
                              <TableCell>
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {staff.name}{" "}
                                  {isSelf ? (
                                    <span className="ml-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                                      (You)
                                    </span>
                                  ) : null}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  {staff.email}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Tag variant={getRoleTagVariant(staff.role)}>
                                  {staff.role}
                                </Tag>
                              </TableCell>
                              <TableCell>
                                <Tag
                                  variant={
                                    staff.isActive ? "COMPLETED" : "neutral"
                                  }
                                >
                                  {staff.isActive ? "Active" : "Inactive"}
                                </Tag>
                              </TableCell>
                              <TableCell>
                                <Select
                                  aria-label={`Role for ${staff.name}`}
                                  value={staff.role}
                                  disabled={isSelf || isBusy}
                                  onChange={(e) =>
                                    void handleUpdateUser(staff.id, {
                                      role: e.target.value as StaffRole,
                                    })
                                  }
                                  className="min-w-36"
                                >
                                  {STAFF_ROLES.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </Select>
                              </TableCell>
                              <TableCell>
                                {isSelf ? (
                                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Current admin
                                  </span>
                                ) : (
                                  <Button
                                    type="button"
                                    size="md"
                                    variant={
                                      staff.isActive ? "danger" : "secondary"
                                    }
                                    loading={isBusy}
                                    onClick={() =>
                                      void handleUpdateUser(staff.id, {
                                        isActive: !staff.isActive,
                                      })
                                    }
                                  >
                                    {staff.isActive ? "Disable" : "Enable"}
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="space-y-3 md:hidden">
                    {users.map((staff) => {
                      const isSelf = staff.id === currentAdminId;
                      const isBusy = updatingUserId === staff.id;
                      return (
                        <div
                          key={staff.id}
                          className="rounded-xl border border-[#E2E8F0] bg-slate-50/50 p-4 dark:border-slate-700 dark:bg-slate-800/40"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 break-words dark:text-white">
                                {staff.name}{" "}
                                {isSelf ? (
                                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                                    (You)
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-xs text-slate-500 break-all dark:text-slate-400">
                                {staff.email}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <Tag variant={getRoleTagVariant(staff.role)}>
                                {staff.role}
                              </Tag>
                              <Tag
                                variant={
                                  staff.isActive ? "COMPLETED" : "neutral"
                                }
                              >
                                {staff.isActive ? "Active" : "Inactive"}
                              </Tag>
                            </div>
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <Select
                              aria-label={`Role for ${staff.name}`}
                              value={staff.role}
                              disabled={isSelf || isBusy}
                              onChange={(e) =>
                                void handleUpdateUser(staff.id, {
                                  role: e.target.value as StaffRole,
                                })
                              }
                            >
                              {STAFF_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </Select>

                            <Button
                              type="button"
                              size="md"
                              variant={staff.isActive ? "danger" : "secondary"}
                              disabled={isSelf}
                              loading={isBusy}
                              onClick={() =>
                                void handleUpdateUser(staff.id, {
                                  isActive: !staff.isActive,
                                })
                              }
                            >
                              {isSelf
                                ? "Your Account"
                                : staff.isActive
                                  ? "Disable"
                                  : "Enable"}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Audit Log Filters */}
          <Card>
            <CardHeader>
              <CardTitle>Filter Audit Logs</CardTitle>
              <CardDescription>
                Inspect immutable system activity metadata by action type or resource.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleApplyAuditFilters}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
              >
                <Field label="Action" htmlFor="audit-action-filter">
                  <Select
                    id="audit-action-filter"
                    value={actionFilter}
                    onChange={(e) => setActionFilter(e.target.value)}
                  >
                    <option value="">All actions</option>
                    {AUDIT_ACTION_OPTIONS.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Resource Type" htmlFor="audit-resource-filter">
                  <Select
                    id="audit-resource-filter"
                    value={resourceFilter}
                    onChange={(e) => setResourceFilter(e.target.value)}
                  >
                    <option value="">All resources</option>
                    {RESOURCE_TYPE_OPTIONS.map((res) => (
                      <option key={res} value={res}>
                        {res}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="flex flex-wrap gap-2 lg:col-span-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={auditLoading}
                  >
                    Apply
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={auditLoading}
                    onClick={handleResetAuditFilters}
                  >
                    Reset
                  </Button>
                </div>
              </form>

              {auditError ? (
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {auditError}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Audit Log Table & Mobile List */}
          <Card>
            <CardHeader>
              <CardTitle>Audit Trail</CardTitle>
              <CardDescription>
                Newest events appear first. Clinical notes and diagnoses are never recorded here.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {auditLogs.items.length === 0 ? (
                <EmptyState
                  title="No matching audit events"
                  description="Try clearing your filters or check back after staff activity occurs."
                />
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Timestamp</TableHead>
                          <TableHead>Actor</TableHead>
                          <TableHead>Action</TableHead>
                          <TableHead>Resource</TableHead>
                          <TableHead>Resource ID</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {auditLogs.items.map((entry) => (
                          <TableRow key={entry.id}>
                            <TableCell className="whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                              {formatTimestamp(entry.createdAt)}
                            </TableCell>
                            <TableCell>
                              {entry.user ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <div>
                                    <div className="font-medium text-slate-900 dark:text-white">
                                      {entry.user.name}
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      {entry.user.email}
                                    </div>
                                  </div>
                                  <Tag variant={getRoleTagVariant(entry.user.role)}>
                                    {entry.user.role}
                                  </Tag>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  System
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Tag variant={getActionTagVariant(entry.action)}>
                                {entry.action}
                              </Tag>
                            </TableCell>
                            <TableCell className="font-medium">
                              {entry.resourceType}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-slate-600 dark:text-slate-300">
                              {entry.resourceId ?? "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="space-y-3 md:hidden">
                    {auditLogs.items.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-[#E2E8F0] bg-slate-50/50 p-4 dark:border-slate-700 dark:bg-slate-800/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Tag variant={getActionTagVariant(entry.action)}>
                            {entry.action}
                          </Tag>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {formatTimestamp(entry.createdAt)}
                          </span>
                        </div>
                        <div className="mt-2 text-sm text-slate-700 dark:text-slate-200">
                          <span className="font-medium">
                            {entry.resourceType}
                          </span>
                          {entry.resourceId ? (
                            <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                              {entry.resourceId}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span>
                            {entry.user
                              ? `${entry.user.name} (${entry.user.email})`
                              : "System"}
                          </span>
                          {entry.user ? (
                            <Tag variant={getRoleTagVariant(entry.user.role)}>
                              {entry.user.role}
                            </Tag>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Pagination Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Page {auditLogs.page} of {auditLogs.totalPages} ({auditLogs.total}{" "}
                  total)
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={auditLoading || auditLogs.page <= 1}
                    onClick={() => void fetchAuditLogs(auditLogs.page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={
                      auditLoading || auditLogs.page >= auditLogs.totalPages
                    }
                    onClick={() => void fetchAuditLogs(auditLogs.page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
