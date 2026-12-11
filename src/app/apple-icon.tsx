import { logoIconResponse } from "@/lib/design/logo-image";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return logoIconResponse(size.width);
}
