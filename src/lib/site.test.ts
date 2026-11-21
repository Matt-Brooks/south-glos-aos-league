import { describe, expect, it } from "vitest";
import { SITE_NAME } from "@/lib/site";

describe("SITE_NAME", () => {
  it("is the league's full name", () => {
    expect(SITE_NAME).toBe("South Gloucestershire Age of Sigmar League");
  });
});
