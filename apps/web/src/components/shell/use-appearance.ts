"use client";

import { useCallback, useEffect, useState } from "react";
import {
  readAppearance,
  saveAppearance,
  type Appearance,
} from "../../appearance";

/** The saved choice, whether the page is dark now, and a way to change it. */
export function useAppearance() {
  const [choice, setChoice] = useState<Appearance>("system");
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    setChoice(readAppearance());
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(query.matches);
    const follow = () => setSystemDark(query.matches);
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);
  const choose = useCallback((next: Appearance) => {
    saveAppearance(next);
    setChoice(next);
  }, []);
  const dark = choice === "dark" || (choice === "system" && systemDark);
  return { choice, dark, choose };
}
