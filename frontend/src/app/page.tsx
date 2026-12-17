import { HelpApp } from "@/help/HelpApp";

// Obhoy Help. Everything on this screen runs in the browser (GPS, voice,
// live status), so the page is a static shell around the client app.
export default function Page() {
  return <HelpApp />;
}
