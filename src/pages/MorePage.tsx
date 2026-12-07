import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "../components/Icon.tsx";
import { PageHeader, PLANNED_SECTIONS, ThemeSwitch } from "../components/Shell.tsx";
import { CONTEST_LEAD_OPTIONS } from "../../shared/types.ts";
import { useAuth, useUser } from "../lib/auth.tsx";
import {
  disableThisDevice,
  enableThisDevice,
  loadPush,
  pushSupport,
  sendTestNotification,
  updateSettings,
  usePush,
} from "../lib/push.ts";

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

        <NotificationsCard />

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
          full app, see <strong>"Install it as an app"</strong> in the README. It takes a one-time Chrome setting.
        </p>
      )}
    </section>
  );
}

const LEAD_LABELS: Record<number, string> = {
  10: "10 min before",
  30: "30 min before",
  60: "1 hour before",
  180: "3 hours before",
  1440: "1 day before",
};

function NotificationsCard() {
  const support = pushSupport();
  const push = usePush();

  let device: ReactNode;
  if (support === "insecure") {
    device = (
      <p className="notify-note">
        Phones only allow notifications from a secure address, and this is a plain <code>http://</code> one. Set
        up the one-time Chrome setting or Tailscale from the README's <strong>"Install it as an app"</strong>{" "}
        section, then turn notifications on here.
      </p>
    );
  } else if (support === "ios-install") {
    device = (
      <p className="notify-note">
        On iPhone, first add LeeTrack to your Home Screen (Safari: <strong>Share → Add to Home Screen</strong>),
        then open it from there and turn notifications on.
      </p>
    );
  } else if (support === "unsupported") {
    device = <p className="notify-note">This browser can't show notifications. Try Chrome.</p>;
  } else if (push.status === "error") {
    device = (
      <div className="stack">
        <p className="notify-note">{push.error}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadPush()}>
          Try again
        </button>
      </div>
    );
  } else if (!push.server) {
    device = <p className="muted">Checking this device…</p>;
  } else if (push.device === "blocked") {
    device = (
      <p className="notify-note">
        Notifications are blocked for LeeTrack. Allow them in the site settings (tap the icon left of the
        address, or long-press the app icon → <strong>App info → Notifications</strong>), then reload.
      </p>
    );
  } else if (push.device === "off") {
    device = (
      <button type="button" className="btn btn-primary" disabled={push.busy} onClick={() => void enableThisDevice()}>
        <Icon name="bell" size={18} /> Turn on for this device
      </button>
    );
  } else {
    const others = push.server.devices - 1;
    device = (
      <p className="notify-status">
        <Icon name="check" size={16} /> On for this device
        {others > 0 && <span> and {others === 1 ? "1 other" : `${others} others`}</span>}
      </p>
    );
  }

  const server = push.server;
  const settings = server?.settings;

  return (
    <section className="card card-pad stack">
      <h2 className="card-title">Notifications</h2>
      <p className="muted">Reminders for due revisions and upcoming contests, even when LeeTrack is closed.</p>
      {device}

      {server && settings && server.devices > 0 && (
        <>
          <div className="notify-list">
            <div className="notify-row">
              <div className="notify-text">
                <strong>Revisions due</strong>
                <span>A summary of what's due, once a day</span>
              </div>
              <Switch
                label="Revisions due"
                checked={settings.daily}
                onChange={(daily) => void updateSettings({ daily })}
              />
            </div>
            {settings.daily && (
              <label className="notify-sub">
                Every day at
                <input
                  type="time"
                  className="input input-inline"
                  value={settings.dailyTime}
                  required
                  onChange={(event) => {
                    if (/^\d{2}:\d{2}$/.test(event.target.value)) void updateSettings({ dailyTime: event.target.value });
                  }}
                />
              </label>
            )}

            <div className="notify-row">
              <div className="notify-text">
                <strong>Contests</strong>
                <span>A heads-up before each one starts</span>
              </div>
              <Switch
                label="Contests"
                checked={settings.contests}
                onChange={(contests) => void updateSettings({ contests })}
              />
            </div>
            {settings.contests && (
              <label className="notify-sub">
                Remind me
                <select
                  className="input input-inline"
                  value={settings.contestLeadMinutes}
                  onChange={(event) => void updateSettings({ contestLeadMinutes: Number(event.target.value) })}
                >
                  {CONTEST_LEAD_OPTIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {LEAD_LABELS[minutes]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="notify-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={push.busy}
              onClick={() => void sendTestNotification()}
            >
              Send a test
            </button>
            {push.device === "on" && (
              <button
                type="button"
                className="link-btn"
                disabled={push.busy}
                onClick={() => void disableThisDevice()}
              >
                Turn off for this device
              </button>
            )}
          </div>
          <p className="notify-foot">
            Times are in {settings.timeZone.replace(/_/g, " ")}. Reminders come from the LeeTrack server, so
            they only go out while it's running.
          </p>
        </>
      )}
    </section>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={() => onChange(!checked)}
    />
  );
}
