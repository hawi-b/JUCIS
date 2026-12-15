import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
} from "./index";

describe("UI primitives", () => {
  it("Tag renders WAITING, WITH_DOCTOR, and COMPLETED with distinct semantic classes and labels", () => {
    const waitingHtml = renderToStaticMarkup(
      React.createElement(Tag, { variant: "WAITING" }),
    );
    const doctorHtml = renderToStaticMarkup(
      React.createElement(Tag, { variant: "WITH_DOCTOR" }),
    );
    const completedHtml = renderToStaticMarkup(
      React.createElement(Tag, { variant: "COMPLETED" }),
    );

    expect(waitingHtml).toContain("Waiting");
    expect(waitingHtml).toContain("bg-[#FFFBEB]");

    expect(doctorHtml).toContain("With Doctor");
    expect(doctorHtml).toContain("bg-[#F5F3FF]");

    expect(completedHtml).toContain("Completed");
    expect(completedHtml).toContain("bg-[#ECFDF5]");
  });

  it("Field renders label, htmlFor, aria-invalid, and role=alert error message", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Field,
        {
          label: "University ID",
          htmlFor: "student-id",
          error: "University ID is required",
        },
        React.createElement(Input, {
          id: "student-id",
          hasError: true,
          "aria-describedby": "student-id-error",
        }),
      ),
    );

    expect(html).toContain('for="student-id"');
    expect(html).toContain("University ID");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("University ID is required");
  });

  it("Button renders min-h-11 touch target, focus-visible ring, and disabled state", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Button,
        { variant: "primary", disabled: true },
        "Save Visit",
      ),
    );

    expect(html).toContain("min-h-11");
    expect(html).toContain("focus-visible:outline-2");
    expect(html).toContain("disabled");
    expect(html).toContain("Save Visit");
  });

  it("EmptyState and ErrorState render title, description, and role=alert on error", () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(EmptyState, {
        title: "No students waiting",
        description: "The waiting queue is currently empty.",
      }),
    );
    const errorHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        title: "Access denied",
        description: "Staff account is inactive.",
      }),
    );

    expect(emptyHtml).toContain('role="status"');
    expect(emptyHtml).toContain("No students waiting");
    expect(emptyHtml).toContain("The waiting queue is currently empty.");

    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Access denied");
    expect(errorHtml).toContain("Staff account is inactive.");
  });

  it("Card and Table render responsive wrappers and accent styles", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Card,
        { accentColor: "blue" },
        React.createElement(
          CardHeader,
          null,
          React.createElement(CardTitle, null, "Queue"),
        ),
        React.createElement(
          CardContent,
          null,
          React.createElement(
            Table,
            null,
            React.createElement(
              TableHeader,
              null,
              React.createElement(
                TableRow,
                null,
                React.createElement(TableHead, null, "Patient"),
              ),
            ),
            React.createElement(
              TableBody,
              null,
              React.createElement(
                TableRow,
                null,
                React.createElement(TableCell, null, "JU-000001"),
              ),
            ),
          ),
        ),
      ),
    );

    expect(html).toContain("border-t-[3px]");
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("min-w-full");
    expect(html).toContain("JU-000001");
  });
});
