import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./ui.css";
import "./shell-fixes.css";
import "./concept-mockup.css";
import "./unslop.css";
import "./flow-b.css";

export const metadata: Metadata = {
  title: "Kairo",
  description: "Create, approve and publish social content you can trust",
  icons: { icon: "/kairo-logo.svg" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
