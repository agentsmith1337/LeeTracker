import { useEffect, useState } from "react";
import { Icon } from "../components/Icon.tsx";
import { PageHeader, PLANNED_SECTIONS, ThemeSwitch } from "../components/Shell.tsx";
import { useAuth, useUser } from "../lib/auth.tsx";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: InstallPromptEvent | null = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPrompt = event as InstallPromptEvent;
});

export function MorePage() {
  const user = useUser();
  const { logout } = useAuth();

  return (
    <div className="page page-narrow">
      <PageHeader title="More" />

      <div className="stack-lg">
        <section className="card card-pad account">
          <div className="avatar avatar-lg" aria-hidden="true">
            {(user.name || user.email).charAt(0).toUpperCase()}
          </div>
          <div className="account-text">
            <strong>{user.name || "Your account"}</strong>
            <span>{user.email}</span>
          </div>
        </section>

        <section className="card card-pad stack">
          <h2 className="card-title">Appearance</h2>
          <ThemeSwitch />
        </section>

        <InstallCard />

        <section className="card card-pad">
          <h2 className="card-title">Planned</h2>
          <ul className="planned">
            {PLANNED_SECTIONS.map((label) => (
              <li key={label}>
                <Icon name="sparkle" size={16} />
                {label}
                <span className="tag">Soon</span>
              </li>
            ))}
          </ul>
        </section>

        <button type="button" className="btn btn-secondary btn-block" onClick={() => void logout()}>
          <Icon name="logout" size={18} /> Sign out
        </button>
      </div>
    </div>
  );
}

function InstallCard() {
  const [canPrompt, setCanPrompt] = useState(deferredPrompt !== null);
  const standalone = window.matchMedia("(display-mode: standalone)").matches;

  useEffect(() => {
    const ready = () => setCanPrompt(true);
    window.addEventListener("beforeinstallprompt", ready);
    return () => window.removeEventListener("beforeinstallprompt", ready);
  }, []);

  if (standalone) return null;

  return (
    <section className="card card-pad stack">
      <h2 className="card-title">Install as an app</h2>
      {canPrompt ? (
        <>
          <p className="muted">Add LeeTrack to your home screen. It opens full-screen like a normal app.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              await deferredPrompt?.prompt();
              deferredPrompt = null;
              setCanPrompt(false);
            }}
          >
            <Icon name="download" size={18} /> Install LeeTrack
          </button>
        </>
      ) : window.isSecureContext ? (
        <p className="muted">
          In Chrome, open the <strong>⋮</strong> menu and choose <strong>Add to Home screen</strong> (or{" "}
          <strong>Install app</strong>). On iPhone, use Safari's <strong>Share → Add to Home Screen</strong>.
        </p>
      ) : (
        <p className="muted">
          You're on a plain <code>http://</code> address, so Chrome only offers a home-screen shortcut. For the
          full app, see <strong>"Install on your phone"</strong> in the README. It takes a one-time Chrome setting.
        </p>
      )}
    </section>
  );
}
