import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, send } from "./api";

export type Role = "analyst" | "reviewer" | "admin";
export type Person = { id: string; name: string; email: string; role: Role; title: string; blurb: string; active?: number; last_login_at?: string | null };
export type RoleInfo = { label: string; can: string[]; cannot: string[] };
type Me = { auth_required: boolean; demo: boolean; roles: Record<Role, RoleInfo>; user: Person | null; personas?: Person[] };
export type Ability = "decide" | "intake" | "settings" | "team";

const WHO: Record<Ability, Role[]> = { decide: ["reviewer", "admin"], intake: ["analyst", "admin"], settings: ["admin"], team: ["admin"] };

type Ctx = {
  ready: boolean; me: Me | null; user: Person | null; signedIn: boolean;
  can: (a: Ability) => boolean; why: (a: Ability) => string;
  signInAs: (id: string) => Promise<void>; signIn: (email: string, password: string) => Promise<void>; signOut: () => Promise<void>;
};
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => api<Me>("/auth/me").then(setMe, () => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { // a session that ended on the server sends the person back to sign-in
    window.addEventListener("ct-unauth", load);
    return () => window.removeEventListener("ct-unauth", load);
  }, [load]);
  const value = useMemo<Ctx>(() => {
    const user = me?.user ?? null;
    // With sign-in switched off (private, single-user) nothing is restricted.
    const open = !!me && !me.auth_required;
    const can = (a: Ability) => open || (!!user && WHO[a].includes(user.role));
    return {
      ready: !!me || failed, me, user, signedIn: open || !!user, can,
      why: (a) => `${me?.roles[user?.role ?? "analyst"].label ?? "Your role"} accounts cannot do this. It needs: ${WHO[a].map((r) => me?.roles[r].label ?? r).join(" or ")}.`,
      signInAs: async (id) => { await send("/auth/demo", { user_id: id }); await load(); },
      signIn: async (email, password) => { await send("/auth/login", { email, password }); await load(); },
      signOut: async () => { await send("/auth/logout"); await load(); },
    };
  }, [me, failed, load]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
