import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Bonfire",
  description:
    "Party rooms where one screen plays the music and everyone adds songs and votes from their own phone.",
  icons: { apple: "/bonfire_logo.png" },
};

export const viewport: Viewport = {
  // The page ground from globals.css; browser chrome cannot read CSS variables.
  themeColor: "#121212",
  // Draw under the notch and home bar; layouts pad with the --safe-* properties.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} antialiased`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
