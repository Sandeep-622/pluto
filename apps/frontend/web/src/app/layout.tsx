import type { Metadata, Viewport } from "next";
import { authStorageKey } from "@/lib/auth";
import { themeScript } from "@/lib/theme";
import { fontVariables } from "@/styles/fonts";
import "./globals.css";

// Runs before first paint: marks a returning, signed-in visitor so the landing stays hidden until the session is restored.
const sessionHintScript = `(function(){try{if(localStorage.getItem(${JSON.stringify(authStorageKey)})!==null)document.documentElement.setAttribute("data-session","");}catch(e){}})();`;

export const metadata: Metadata = {
  title: "Medeula | Your medical reading companion",
  description: "Explore your medical books with grounded answers and clear sources.",
  robots: { index: true, follow: true }
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15171d" }
  ]
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${fontVariables} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: sessionHintScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
