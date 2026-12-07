import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { navigate } from "./lib/router.tsx";
import { readTheme, setTheme } from "./lib/theme.ts";
import "./styles.css";

// Sync the status-bar colour with any saved theme override.
setTheme(readTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The service worker gives the installed app an offline shell and receives
// reminder notifications. Browsers only allow it on HTTPS or localhost (or an
// address allowed through the Chrome setting described in the README).
if ("serviceWorker" in navigator && window.isSecureContext) {
  void navigator.serviceWorker.register("/sw.js");

  // Tapping a notification while the app is open moves it to that page.
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<{ type?: string; path?: string }>) => {
    if (event.data?.type === "navigate" && event.data.path) navigate(event.data.path);
  });
}
