import { ImageResponse } from "next/og";
import { LOGO_COLOURS, logoDataUri } from "@/lib/design/logo";

/** Sizes served at /app-icon/<size> for the web app manifest. */
export const APP_ICON_SIZES = [192, 512] as const;

/** The logo on the site background, square, with room for phones that round or mask the corners. */
export function logoIconResponse(size: number): ImageResponse {
  const mark = Math.round(size * 0.78);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: LOGO_COLOURS.background }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoDataUri()} width={mark} height={mark} alt="" />
      </div>
    ),
    { width: size, height: size },
  );
}
