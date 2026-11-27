import React, { createContext, useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";

interface ThemeContextProps {
  theme: Theme;
  setTheme: (t: Theme) => void;
}

export const ThemeContext = createContext<ThemeContextProps>({
  theme: "system",
  setTheme: () => {},
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>("system");

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    const saved = localStorage.getItem("ff_theme") as Theme | null;
    const effective = saved ?? "system";
    setTheme(effective);
    if (effective === "dark") root.classList.add("dark");
    else if (effective === "light") root.classList.remove("dark");
    else {
      // system: follow prefers-color-scheme
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      if (media.matches) root.classList.add('dark');
      else root.classList.remove('dark');
    }
  }, []);

  const updateTheme = (t: Theme) => {
    localStorage.setItem("ff_theme", t);
    setTheme(t);
    const root = document.documentElement;
    if (t === "dark") root.classList.add("dark");
    else if (t === "light") root.classList.remove("dark");
    else {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      if (media.matches) root.classList.add('dark');
      else root.classList.remove('dark');
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme: updateTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
