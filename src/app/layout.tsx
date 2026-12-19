import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cartoon Wars: Ancient Realms — 2P QR Castle Defense",
  description:
    "Mobile-first 2D Tug-of-War Castle Defense RTS inspired by Cartoon Wars 2: Heroes, featuring Aztec & Ancient African warriors and instant 2-Player QR Code WebRTC PvP.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0d0b09",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased overflow-hidden bg-[#0d0b09] text-[#f4ead5]">
        {children}
      </body>
    </html>
  );
}
