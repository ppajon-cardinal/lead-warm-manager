import type { Config } from "tailwindcss";
import cardinalBosque from "./docs/design-handoff/design-system/tailwind.theme.snippet";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      ...cardinalBosque,
      colors: {
        ...cardinalBosque.colors,
        background: "var(--bg)",
        foreground: "var(--ink)",
      },
      borderRadius: {
        ...cardinalBosque.borderRadius,
        full: "var(--radius-full)",
      },
    },
  },
  plugins: [],
};

export default config;
