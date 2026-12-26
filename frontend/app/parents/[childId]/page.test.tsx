import { describe, expect, it, vi } from "vitest";

import { AttendanceMinimum } from "../_components/AttendanceMinimum";
import { summarizeYear } from "../_lib/attendance-rules";
import { type Language, renderIn } from "../_lib/test-intl";
import en from "@/messages/en.json";
import my from "@/messages/my.json";

import ParentDashboardPage from "./page";

vi.mock("next-intl/server", async () => (await import("../_lib/test-intl")).intlServer);

const render = (childId: string, language: Language = "en") =>
  renderIn(language, () =>
    ParentDashboardPage({ params: Promise.resolve({ childId }), searchParams: Promise.resolve({}) }),
  );

describe("dashboard page", () => {
  it("compares the school year, not the month, with the minimum", async () => {
    const text = (await render("s-1001")).textContent;
    expect(text).toContain("95%139 of 146 school daysSchool minimum: 75%This month: 90%");
    expect(text).not.toContain(en.parents.attendance.belowMinimum);
  });

  it("is translated into Burmese", async () => {
    const text = (await render("s-1001", "my")).textContent;
    expect(text).toContain(my.parents.dashboard.attendance.title);
    expect(text).toContain(my.parents.dashboard.details.title);
  });
});

describe("attendance minimum", () => {
  const minimum = (present: number, absent: number) =>
    renderIn("en", () => (
      <AttendanceMinimum
        year={summarizeYear([
          ...Array.from({ length: present }, () => ({ status: "present" as const })),
          ...Array.from({ length: absent }, () => ({ status: "absent" as const })),
        ])}
      />
    ));

  it("warns in words only when the year so far is below it", async () => {
    expect((await minimum(74, 26)).textContent).toContain(en.parents.attendance.belowMinimum);
    expect((await minimum(75, 25)).textContent).toBe("School minimum: 75%");
  });
});
