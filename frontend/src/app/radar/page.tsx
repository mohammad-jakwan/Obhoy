import type { Metadata } from "next";
import { RadarApp } from "@/radar/RadarApp";

export const metadata: Metadata = {
  title: "Obhoy Radar",
  description: "Obhoy Radar: ICU beds short by district, for health planners. Demo data is marked as demo.",
};

// Obhoy Radar (health planners). Sign-in, live updates and the map all run in
// the browser, so the page is a static shell around the client app.
export default function RadarPage() {
  return <RadarApp />;
}
