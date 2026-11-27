import { useState, useEffect } from "react";

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: string;
  organizationId?: string;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const storedToken = localStorage.getItem("ff_token");
      const storedUser = localStorage.getItem("ff_user");

      if (storedToken && storedUser) {
        setUser(JSON.parse(storedUser));
      } else if (storedToken) {
        // Fallback: parse payload from JWT
        const parts = storedToken.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(atob(parts[1]));
          setUser({
            id: payload.sub,
            fullName: payload.fullName || "User",
            email: payload.email || "",
            role: payload.role || "FARMER",
          });
        }
      }
    } catch (e) {
      console.warn("Failed to decode session user:", e);
      localStorage.removeItem("ff_token");
      localStorage.removeItem("ff_user");
    } finally {
      setLoading(false);
    }
  }, []);

  const login = (token: string, userData: User) => {
    localStorage.setItem("ff_token", token);
    localStorage.setItem("ff_user", JSON.stringify(userData));
    setUser(userData);
  };

  const logout = () => {
    localStorage.removeItem("ff_token");
    localStorage.removeItem("ff_user");
    setUser(null);
  };

  return { user, loading, login, logout };
}
