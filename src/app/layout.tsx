import type { Metadata, Viewport } from "next";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/inter";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "OAGITECH ERP", template: "%s · OAGITECH ERP" },
  description: "Regional operations, employees, equipment and accounts for OAGI TECH.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#202d44", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
