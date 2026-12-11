import { ImageResponse } from "next/og";
import { LOGO_COLOURS, logoDataUri } from "@/lib/design/logo";
import { SITE_NAME } from "@/lib/site";

export const alt = SITE_NAME;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The link preview for every page without its own image. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, padding: "0 88px", background: LOGO_COLOURS.background, color: LOGO_COLOURS.foreground, borderTop: `14px solid ${LOGO_COLOURS.ember}` }}>
        <img src={logoDataUri()} width={340} height={340} alt="" />
        <div style={{ display: "flex", flexDirection: "column", gap: 20, flex: 1 }}>
          <div style={{ display: "flex", fontSize: 68, fontWeight: 700, lineHeight: 1.05, textTransform: "uppercase", letterSpacing: 1 }}>{SITE_NAME}</div>
          <div style={{ display: "flex", fontSize: 32, color: "#c0b7ad" }}>Games, lists and insights</div>
        </div>
      </div>
    ),
    size,
  );
}
