import type { UnitDataSource } from "../types";
import { createFixtureSource } from "./fixture";
import { createGitHubSource } from "./github";

/** The one place that chooses the unit data source. */
export function getUnitDataSource(): UnitDataSource {
  if (
    process.env.UNIT_DATA_SOURCE === "fixture" &&
    process.env.NODE_ENV !== "production"
  ) {
    return createFixtureSource("b");
  }
  return createGitHubSource();
}
