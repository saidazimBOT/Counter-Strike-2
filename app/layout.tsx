import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CS2 Web — Tactical 5v5 First-Person Shooter",
  description:
    "Counter-Strike 2 inspired 3D Tactical FPS with Offline 5v5 Bots and Online Socket.io Multiplayer",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased overflow-hidden bg-[#0b0e14] text-slate-100">
        {children}
      </body>
    </html>
  );
}
