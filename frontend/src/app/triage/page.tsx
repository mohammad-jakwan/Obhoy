import type { Metadata } from "next";
import { TriageApp } from "@/triage/TriageApp";

export const metadata: Metadata = {
  title: "Obhoy Triage",
  description: "Obhoy Triage: the hospital emergency desk. Demo: all data is fictional.",
};

// Obhoy Triage (hospital desk). Sign-in, live updates and timers all run in
// the browser, so the page is a static shell around the client app.
export default function TriagePage() {
  return <TriageApp />;
}
