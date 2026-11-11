import "server-only";
import QRCode from "qrcode";

/** The address a printed label points to. Scanning it opens the item (after sign-in) so a label never carries data itself. */
export const qrUrl = (token: string) => `${(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "")}/q/${token}`;

/** Inline SVG generated here from our own token, so it is safe to inject as markup. */
export function qrSvg(token: string): Promise<string> {
  return QRCode.toString(qrUrl(token), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
