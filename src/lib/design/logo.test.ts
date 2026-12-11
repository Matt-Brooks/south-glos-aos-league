import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { logoDataUri, logoSvg } from "./logo";

describe("logo", () => {
  it("keeps the favicon in step with the logo source", () => {
    // Regenerate with: pnpm tsx -e 'import {logoSvg} from "./src/lib/design/logo"; process.stdout.write(logoSvg())' > src/app/icon.svg
    expect(readFileSync(join(process.cwd(), "src/app/icon.svg"), "utf8")).toBe(logoSvg());
  });

  it("is a self-contained SVG with no ids, scripts or external references", () => {
    const svg = logoSvg();
    expect(svg).not.toMatch(/\bid=|<script|href=|url\(/);
    expect(logoDataUri()).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});
