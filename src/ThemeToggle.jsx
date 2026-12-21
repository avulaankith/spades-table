import { useLayoutEffect, useState } from "react";

const STORAGE_KEY = "spades-table-theme";

function readTheme() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "light" ? "light" : "dark";
  } catch (error) {
    console.warn("Could not read the theme preference.", error);
    return "dark";
  }
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(readTheme);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      console.warn("Could not save the theme preference.", error);
    }
  }, [theme]);

  return <button type="button" className="text-button theme-toggle"
    onClick={() => setTheme(current => current === "dark" ? "light" : "dark")}>
    {theme === "dark" ? "Light mode" : "Dark mode"}
  </button>;
}
