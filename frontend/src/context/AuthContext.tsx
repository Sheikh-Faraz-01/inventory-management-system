import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  getCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  type AuthTenant,
  type AuthUser,
} from "../services/auth";

type Credentials = { email: string; password: string };
type Registration = Credentials & { name: string; businessName: string };

type AuthContextValue = {
  user: AuthUser | null;
  tenant: AuthTenant | null;
  isLoading: boolean;
  login: (values: Credentials) => Promise<void>;
  register: (values: Registration) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<AuthTenant | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const applySession = useCallback(
    (data: { user: AuthUser; tenant: AuthTenant }) => {
      setUser(data.user);
      setTenant(data.tenant);
    },
    [],
  );

  useEffect(() => {
    let active = true;

    // Restore the existing server session when the application starts.
    getCurrentUser()
      .then((data) => {
        if (active) applySession(data);
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setTenant(null);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      // Ignore the request result if this provider unmounts before it finishes.
      active = false;
    };
  }, [applySession]);

  const login = useCallback(
    async (values: Credentials) => {
      const data = await loginAccount(values);
      applySession(data);
    },
    [applySession],
  );

  const register = useCallback(
    async (values: Registration) => {
      const data = await registerAccount(values);
      applySession(data);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await logoutAccount();
    setUser(null);
    setTenant(null);
  }, []);

  const value = useMemo(
    () => ({ user, tenant, isLoading, login, register, logout }),
    [user, tenant, isLoading, login, register, logout],
  );

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }

  return context;
}
