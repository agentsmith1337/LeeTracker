import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "../../shared/types.ts";
import { ApiError, api, onUnauthorized } from "./api.ts";
import { forgetThisDevice } from "./push.ts";
import { resetStores } from "./store.ts";

type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "offline"; message: string }
  | { status: "signed-in"; user: User };

interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const check = useCallback(() => {
    setState({ status: "loading" });
    api<User>("/auth/me")
      .then((user) => setState({ status: "signed-in", user }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) setState({ status: "signed-out" });
        else setState({ status: "offline", message: error instanceof Error ? error.message : "Server unavailable." });
      });
  }, []);

  useEffect(() => {
    check();
    onUnauthorized(() => {
      resetStores();
      setState({ status: "signed-out" });
    });
  }, [check]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      retry: check,
      async login(email, password) {
        const user = await api<User>("/auth/login", { method: "POST", body: { email, password } });
        resetStores();
        setState({ status: "signed-in", user });
      },
      async signup(name, email, password) {
        const user = await api<User>("/auth/signup", { method: "POST", body: { name, email, password } });
        resetStores();
        setState({ status: "signed-in", user });
      },
      async logout() {
        // While still signed in: stop this device receiving the account's reminders.
        await forgetThisDevice();
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        resetStores();
        setState({ status: "signed-out" });
      },
    }),
    [state, check],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

export function useUser(): User {
  const { state } = useAuth();
  if (state.status !== "signed-in") throw new Error("useUser needs a signed-in user");
  return state.user;
}
