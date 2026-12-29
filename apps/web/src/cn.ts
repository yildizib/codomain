import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      // The type scale from globals.css, so `text-h2` is not taken for a colour.
      "font-size": [
        {
          text: [
            "body",
            "small",
            "caption",
            "h1",
            "h1-mobile",
            "h2",
            "h3",
            "hero",
          ],
        },
      ],
    },
  },
});

/** Join class names; the last conflicting Tailwind utility wins. */
export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
