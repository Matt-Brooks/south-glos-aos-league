import { usesLocalDb } from "../../../db";
import type { UnitDataSource } from "../types";
import { createFixtureSource } from "./fixture";
import { createGitHubSource } from "./github";

/** The one place that chooses the unit data source. */
export function getUnitDataSource(): UnitDataSource {
  if (
    process.env.UNIT_DATA_SOURCE === "fixture" &&
    (process.env.NODE_ENV !== "production" || usesLocalDb())
  ) {
    return createFixtureSource("b");
  }
  return createGitHubSource();
}
