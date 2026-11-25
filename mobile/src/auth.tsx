import React, { createContext, useContext, useEffect, useState } from "react";
import { storage } from "@/src/utils/storage";
import { api, setToken } from "@/src/api";

export type User = {
  id: string;
  username: string;
  name: string;
  surname: string;
  phone: string;
  email: string;
  dni: string;
  position: string;
  role: "admin" | "driver";
  can_clock?: boolean;
  discipline_signed?: boolean;
  active: boolean;
};

type Ctx = {
  user: User | null;
  setUser: (u: User) => void;
  loading: boolean;
  login: (u: string, pin: string) => Promise<User>;
  logout: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>({} as Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const t = await storage.secureGet<string | null>("ponus_token", null);
      if (t) {
        setToken(t);
        try {
          setUser(await api<User>("/auth/me"));
        } catch {
          setToken(null);
          await storage.secureRemove("ponus_token");
        }
      }
      setLoading(false);
    })();
  }, []);

  const login = async (username: string, pin: string) => {
    const r = await api<{ token: string; user: User }>("/auth/login", { method: "POST", body: { username, pin } });
    setToken(r.token);
    await storage.secureSet("ponus_token", r.token);
    setUser(r.user);
    return r.user;
  };

  const logout = async () => {
    setToken(null);
    await storage.secureRemove("ponus_token");
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, setUser, loading, login, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
