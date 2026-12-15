import type { Role } from "@/generated/prisma/client";

export interface NavItem {
  href: string;
  label: string;
  description: string;
  role: Role;
}

const ROLE_NAV_MAP: Record<Role, readonly NavItem[]> = {
  RECEPTIONIST: [
    {
      href: "/reception",
      label: "Reception",
      description: "Student lookup, registration, and waiting queue",
      role: "RECEPTIONIST",
    },
  ],
  DOCTOR: [
    {
      href: "/doctor",
      label: "Doctor",
      description: "Waiting queue and clinical consultations",
      role: "DOCTOR",
    },
  ],
  ADMIN: [
    {
      href: "/admin",
      label: "Admin",
      description: "Staff management, reports, and audit logs",
      role: "ADMIN",
    },
  ],
};

/**
 * Returns the navigation items permitted for the given verified user role.
 * Returns an empty array when the user is unauthenticated or unprovisioned.
 */
export function getNavItemsForRole(role: Role | null | undefined): NavItem[] {
  if (!role) {
    return [];
  }
  const items = ROLE_NAV_MAP[role];
  return items ? [...items] : [];
}

function normalizePath(path: string): string {
  if (path.length > 1 && path.endsWith("/")) {
    return path.slice(0, -1);
  }
  return path;
}

/**
 * Checks whether a navigation item href matches the current pathname
 * (exact match or nested sub-route), avoiding partial segment false positives.
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  const normalizedPath = normalizePath(pathname);
  const normalizedHref = normalizePath(href);

  if (normalizedHref === "/") {
    return normalizedPath === "/";
  }

  return (
    normalizedPath === normalizedHref ||
    normalizedPath.startsWith(`${normalizedHref}/`)
  );
}
