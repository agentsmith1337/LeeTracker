import type { ReactNode } from "react";
import { useAuth, useUser } from "../lib/auth.tsx";
import { Link, usePathname } from "../lib/router.tsx";
import { setTheme, type ThemeChoice, useTheme } from "../lib/theme.ts";
import { Icon, type IconName } from "./Icon.tsx";

/** `short` is the label in the phone tab bar, where space is tight. */
export const NAV_ITEMS: { to: string; label: string; short?: string; icon: IconName }[] = [
  { to: "/", label: "Revisions", icon: "today" },
  { to: "/contests", label: "Contests & Mocks", short: "Contests", icon: "trophy" },
  { to: "/lectures", label: "Lectures", icon: "lectures" },
  { to: "/progress", label: "Progress", icon: "chart" },
];

export const PLANNED_SECTIONS = ["System Design", "GATE Revision", "Dev Projects"];

function isActive(pathname: string, to: string) {
  return to === "/" ? pathname === "/" : pathname.startsWith(to);
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const user = useUser();
  const { logout } = useAuth();

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link to="/" className="brand">
          <BrandMark />
          <span>LeeTrack</span>
        </Link>

        <nav className="side-nav" aria-label="Main">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="side-link"
              aria-current={isActive(pathname, item.to) ? "page" : undefined}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="side-section">
          <p className="side-heading">Planned</p>
          {PLANNED_SECTIONS.map((label) => (
            <span key={label} className="side-link is-disabled">
              <Icon name="sparkle" />
              {label}
            </span>
          ))}
        </div>

        <div className="side-footer">
          <ThemeSwitch />
          <div className="side-user">
            <div className="avatar" aria-hidden="true">
              {(user.name || user.email).charAt(0).toUpperCase()}
            </div>
            <div className="side-user-text">
              <strong>{user.name || "Signed in"}</strong>
              <span>{user.email}</span>
            </div>
            <button type="button" className="icon-btn" onClick={() => void logout()} aria-label="Sign out" title="Sign out">
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">{children}</main>

      <nav className="tabbar" aria-label="Main">
        {[...NAV_ITEMS, { to: "/more", label: "More", short: undefined, icon: "more" as const }].map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="tab"
            aria-current={isActive(pathname, item.to) ? "page" : undefined}
          >
            <span className="tab-icon">
              <Icon name={item.icon} size={22} />
            </span>
            {item.short ?? item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function BrandMark({ size = 30 }: { size?: number }) {
  return <img src="/icons/favicon.svg" width={size} height={size} alt="" className="brand-mark" />;
}

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: IconName }[] = [
  { value: "system", label: "Auto", icon: "monitor" },
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
];

export function ThemeSwitch() {
  const theme = useTheme();
  return (
    <div className="segmented segmented-sm" role="radiogroup" aria-label="Theme">
      {THEME_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={theme === option.value}
          onClick={() => setTheme(option.value)}
        >
          <Icon name={option.icon} size={15} />
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action && <div className="page-header-action">{action}</div>}
    </header>
  );
}

export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="fab" onClick={onClick} aria-label={label}>
      <Icon name="plus" size={26} />
    </button>
  );
}
