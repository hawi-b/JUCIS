import { describe, expect, it } from "vitest";
import { getNavItemsForRole, isNavItemActive } from "./nav";

describe("getNavItemsForRole", () => {
  it("returns only /reception for RECEPTIONIST", () => {
    const items = getNavItemsForRole("RECEPTIONIST");
    expect(items).toHaveLength(1);
    expect(items[0]?.href).toBe("/reception");
    expect(items.some((item) => item.href === "/doctor")).toBe(false);
    expect(items.some((item) => item.href === "/admin")).toBe(false);
  });

  it("returns only /doctor for DOCTOR", () => {
    const items = getNavItemsForRole("DOCTOR");
    expect(items).toHaveLength(1);
    expect(items[0]?.href).toBe("/doctor");
    expect(items.some((item) => item.href === "/reception")).toBe(false);
    expect(items.some((item) => item.href === "/admin")).toBe(false);
  });

  it("returns only /admin for ADMIN", () => {
    const items = getNavItemsForRole("ADMIN");
    expect(items).toHaveLength(1);
    expect(items[0]?.href).toBe("/admin");
    expect(items.some((item) => item.href === "/reception")).toBe(false);
    expect(items.some((item) => item.href === "/doctor")).toBe(false);
  });

  it("returns an empty array for null or undefined", () => {
    expect(getNavItemsForRole(null)).toEqual([]);
    expect(getNavItemsForRole(undefined)).toEqual([]);
  });
});

describe("isNavItemActive", () => {
  it("matches exact routes and trailing slashes", () => {
    expect(isNavItemActive("/reception", "/reception")).toBe(true);
    expect(isNavItemActive("/reception/", "/reception")).toBe(true);
  });

  it("matches nested sub-routes", () => {
    expect(isNavItemActive("/reception/students/123", "/reception")).toBe(true);
    expect(isNavItemActive("/doctor/visits/abc", "/doctor")).toBe(true);
  });

  it("does not false-positive on sibling prefixes or unrelated routes", () => {
    expect(isNavItemActive("/receptionist", "/reception")).toBe(false);
    expect(isNavItemActive("/doctor", "/reception")).toBe(false);
    expect(isNavItemActive("/", "/reception")).toBe(false);
  });
});
