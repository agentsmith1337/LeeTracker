import { useEffect } from "react";
import { Shell } from "./components/Shell.tsx";
import { Toaster } from "./components/Toaster.tsx";
import { AuthProvider, useAuth } from "./lib/auth.tsx";
import { navigate, usePathname } from "./lib/router.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { ContestsPage } from "./pages/ContestsPage.tsx";
import { LecturesPage } from "./pages/LecturesPage.tsx";
import { MorePage } from "./pages/MorePage.tsx";
import { ProgressPage } from "./pages/ProgressPage.tsx";
import { RevisionsPage } from "./pages/RevisionsPage.tsx";

const ROUTES: Record<string, { title: string; Page: () => React.JSX.Element }> = {
  "/": { title: "Today", Page: RevisionsPage },
  "/contests": { title: "Contests & Mocks", Page: ContestsPage },
  "/lectures": { title: "Lectures", Page: LecturesPage },
  "/progress": { title: "Progress", Page: ProgressPage },
  "/more": { title: "More", Page: MorePage },
};

export function App() {
  return (
    <AuthProvider>
      <Gate />
      <Toaster />
    </AuthProvider>
  );
}

function Gate() {
  const { state, retry } = useAuth();

  if (state.status === "loading") {
    return <div className="boot" aria-busy="true" />;
  }

  if (state.status === "offline") {
    return (
      <div className="auth">
        <div className="auth-card">
          <div className="auth-brand">
            <h1>Can't reach LeeTrack</h1>
            <p>{state.message}</p>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={retry}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (state.status === "signed-out") return <AuthPage />;

  return (
    <Shell>
      <Routes />
    </Shell>
  );
}

function Routes() {
  const pathname = usePathname();
  const route = ROUTES[pathname];

  useEffect(() => {
    if (!route) navigate("/", { replace: true });
    else document.title = route.title === "Today" ? "LeeTrack" : `${route.title} · LeeTrack`;
  }, [route]);

  if (!route) return null;
  const { Page } = route;
  return <Page />;
}
