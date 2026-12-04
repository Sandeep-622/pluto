import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/styles/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Medeula | Your medical reading companion",
  description: "Explore your medical books with grounded answers and clear sources.",
  robots: { index: false, follow: false }
};

export const viewport: Viewport = {
  themeColor: "#ffffff"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${fontVariables} antialiased`}><body>{children}</body></html>;
}
