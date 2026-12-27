import { describe, expect, it } from "vitest";

import catalog from "./catalog.json";
import { findCie10Code, searchCie10 } from "./search";

describe("catálogo local CIE-10", () => {
  it("has a bounded catalog with unique codes and Spanish labels", () => {
    expect(catalog).toHaveLength(500);
    expect(new Set(catalog.map(({ code }) => code)).size).toBe(catalog.length);
    expect(
      catalog.every(
        ({ code, description }) =>
          /^[A-Z]\d{2}(\.\d)?$/.test(code) && description.trim().length > 0,
      ),
    ).toBe(true);
  });

  it("ranks the exact code first and accepts both dotted and compact codes", () => {
    expect(searchCie10(" e119 ")[0]?.code).toBe("E11.9");
    expect(searchCie10("e11")[0]?.code).toBe("E11");
    expect(findCie10Code("e11.9")).toEqual(findCie10Code("E119"));
  });

  it("matches accented Spanish and terms out of order", () => {
    expect(
      searchCie10("primaria hipertensión").map(({ code }) => code),
    ).toContain("I10");
    expect(searchCie10("")).toEqual([]);
    expect(searchCie10("ZZZ")).toEqual([]);
  });
});
