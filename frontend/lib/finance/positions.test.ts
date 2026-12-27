import { describe, expect, it } from "vitest";

import { FINANCE_NAV } from "./nav";
import { navFor } from "./positions";

const keys = (position: Parameters<typeof navFor>[1]) => navFor(FINANCE_NAV, position).map((item) => item.key);

describe("navFor", () => {
  it("shows every page to the clerk, the manager and the admin", () => {
    for (const position of ["clerk", "manager", "admin"] as const) expect(keys(position)).toHaveLength(FINANCE_NAV.length);
  });

  it("hides office pages from the cashier, and when the position is not known", () => {
    for (const position of ["cashier", null] as const) {
      expect(keys(position)).not.toContain("payroll");
      expect(keys(position)).not.toContain("concessions");
      expect(keys(position)).toContain("collection");
    }
  });
});
