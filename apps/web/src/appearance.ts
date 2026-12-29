import { readChoice, saveChoice } from "./saved-choice";

export type Appearance = "system" | "light" | "dark";
export const appearanceKey = "codomain-appearance";

export function readAppearance(): Appearance {
  const saved = readChoice(appearanceKey);
  return saved === "light" || saved === "dark" ? saved : "system";
}

/** `system` removes the attribute so the stylesheet follows the system. */
export function applyAppearance(appearance: Appearance) {
  if (appearance === "system")
    delete document.documentElement.dataset.appearance;
  else document.documentElement.dataset.appearance = appearance;
}

export function saveAppearance(appearance: Appearance) {
  saveChoice(appearanceKey, appearance);
  applyAppearance(appearance);
}

/**
 * Runs in <head> before the first paint, so a saved dark choice never flashes
 * light and the page language is right from the start. Keep it free of
 * dependencies; it mirrors `readAppearance` and `readCustomerLanguage`.
 */
export const appearanceBootScript = `(function(){try{var d=document.documentElement;var a=localStorage.getItem("${appearanceKey}");if(a==="light"||a==="dark")d.dataset.appearance=a;var l=location.pathname==="/tr"?"tr":location.pathname==="/"?"en":localStorage.getItem("codomain-language");if(l!=="en"&&l!=="tr"){l="en";var n=navigator.languages||[];for(var i=0;i<n.length;i++){var b=String(n[i]).toLowerCase().split("-")[0];if(b==="en"||b==="tr"){l=b;break}}}d.lang=l}catch(e){}})();`;
