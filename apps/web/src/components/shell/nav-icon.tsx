import type { CustomerSection } from "./navigation";

/** The icon shapes of the design (20x20, 1.6 stroke). */
const shapes: Record<CustomerSection, string> = {
  overview: "M3 9l7-6 7 6v8h-5v-5H8v5H3z",
  sites: "M2.5 4h15v12h-15zM2.5 7.5h15M5 5.8h.01M7 5.8h.01",
  assistants: "M3 4h14v9.5H9L5.5 17v-3.500H3zM7 8.800h6",
  usage: "M3 17h14M5 17v-5M10 17V5M15 17V9",
  notifications:
    "M5 13.500V9a5 5 0 0110 0v4.500l1.500 1.500h-13zM8.500 17.500h3",
  settings:
    "M3 6h8M15 6h2M3 14h2M9 14h8M11 6a2 2 0 104 0 2 2 0 10-4 0M5 14a2 2 0 104 0 2 2 0 10-4 0",
};

export function NavIcon({
  name,
  size = 20,
}: {
  name: CustomerSection;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      <path d={shapes[name]} />
    </svg>
  );
}
