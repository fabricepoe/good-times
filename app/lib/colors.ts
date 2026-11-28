/**
 * Projektfarben = Namen von Geist-Farbskalen.
 * Klassen stehen ausgeschrieben, damit Tailwind sie beim Build findet.
 */

export const PROJECT_COLORS = [
  "blue",
  "green",
  "teal",
  "purple",
  "pink",
  "red",
  "amber",
  "gray",
] as const;

export type ProjectColor = (typeof PROJECT_COLORS)[number];

const surface: Record<ProjectColor, string> = {
  blue: "bg-blue-700 text-white",
  green: "bg-green-700 text-white",
  teal: "bg-teal-700 text-white",
  purple: "bg-purple-700 text-white",
  pink: "bg-pink-700 text-white",
  red: "bg-red-700 text-white",
  amber: "bg-amber-700 text-amber-1000",
  gray: "bg-gray-700 text-white",
};

const hover: Record<ProjectColor, string> = {
  blue: "hover:bg-blue-800",
  green: "hover:bg-green-800",
  teal: "hover:bg-teal-800",
  purple: "hover:bg-purple-800",
  pink: "hover:bg-pink-800",
  red: "hover:bg-red-800",
  amber: "hover:bg-amber-800",
  gray: "hover:bg-gray-800",
};

const dot: Record<ProjectColor, string> = {
  blue: "bg-blue-700",
  green: "bg-green-700",
  teal: "bg-teal-700",
  purple: "bg-purple-700",
  pink: "bg-pink-700",
  red: "bg-red-700",
  amber: "bg-amber-700",
  gray: "bg-gray-700",
};

function normalize(color: string): ProjectColor {
  return (PROJECT_COLORS as readonly string[]).includes(color)
    ? (color as ProjectColor)
    : "blue";
}

export const colorSurface = (c: string) => surface[normalize(c)];
export const colorHover = (c: string) => hover[normalize(c)];
export const colorDot = (c: string) => dot[normalize(c)];
