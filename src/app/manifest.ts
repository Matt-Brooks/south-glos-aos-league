import type { MetadataRoute } from "next";
import { APP_ICON_SIZES } from "@/lib/design/logo-image";
import { LOGO_COLOURS } from "@/lib/design/logo";
import { SITE_NAME } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: "South Glos AoS",
    description: `Game tracker with statistics and insights for the ${SITE_NAME}.`,
    start_url: "/",
    display: "standalone",
    background_color: LOGO_COLOURS.background,
    theme_color: LOGO_COLOURS.background,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      ...APP_ICON_SIZES.map((size) => ({ src: `/app-icon/${size}`, sizes: `${size}x${size}`, type: "image/png" })),
    ],
  };
}
