import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Obhoy Help",
  description: "Emergency help for families: the right hospital, the first time. Demo: all data is fictional.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#8C1C2E",
};

// Bangla is the default for families; the Help screen switches `lang` when they pick English.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="bn" className="h-full antialiased">
      <body className="min-h-full">
        <div className="glow-bg" aria-hidden />
        {children}
      </body>
    </html>
  );
}
