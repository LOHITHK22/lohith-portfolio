import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./data/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // v2 tokens (app/design-system.css): cinematic, recruiter (r), developer (d).
        cine: {
          bg: "var(--c-bg)", bg2: "var(--c-bg-2)", bg3: "var(--c-bg-3)", fg: "var(--c-fg)", fg2: "var(--c-fg-2)",
          fg3: "var(--c-fg-3)", accent: "var(--c-accent)", deep: "var(--c-accent-deep)", hi: "var(--c-accent-hi)", line: "var(--c-line)",
        },
        r: { bg: "var(--r-bg)", bg2: "var(--r-bg-2)", fg: "var(--r-fg)", fg2: "var(--r-fg-2)", accent: "var(--r-accent)", line: "var(--r-line)" },
        d: {
          bg: "var(--d-bg)", bg2: "var(--d-bg-2)", bg3: "var(--d-bg-3)", fg: "var(--d-fg)", fg2: "var(--d-fg-2)",
          green: "var(--d-green)", amber: "var(--d-amber)", line: "var(--d-line)",
        },
        // Midnight-blue / charcoal scale for the AI-lab look.
        // Teal-black scale shared with the Design A hero.
        // As CSS variables (same defaults) so the AI Lab can remap them inside `.v2-lab` (design-system.css).
        base: {
          950: "rgb(var(--base-950, 3 8 11) / <alpha-value>)",
          900: "rgb(var(--base-900, 6 16 21) / <alpha-value>)",
          850: "rgb(var(--base-850, 8 21 27) / <alpha-value>)",
          800: "rgb(var(--base-800, 11 28 35) / <alpha-value>)",
          700: "rgb(var(--base-700, 18 38 46) / <alpha-value>)",
          600: "rgb(var(--base-600, 28 54 64) / <alpha-value>)",
          500: "rgb(var(--base-500, 44 75 87) / <alpha-value>)",
        },
        // Design A: teal-black cinematic palette.
        ink: { 950: "#020608", 900: "#041014", 800: "#071a1f", 700: "#0c252b" },
        teal: { DEFAULT: "rgb(var(--teal, 25 211 197) / <alpha-value>)", soft: "rgb(var(--teal-soft, 94 234 212) / <alpha-value>)", glow: "rgb(var(--teal-glow, 160 255 240) / <alpha-value>)" },
        accent: {
          DEFAULT: "#6366f1",
          cyan: "rgb(var(--accent-cyan, 25 211 197) / <alpha-value>)",
          violet: "rgb(var(--accent-violet, 139 92 246) / <alpha-value>)",
          emerald: "#34d399",
          amber: "#fbbf24",
        },
      },
      fontFamily: {
        anton: ["var(--f-display)"],
        hero: ["var(--font-hero)", "var(--font-display)", "ui-sans-serif", "sans-serif"],
        display: ["var(--font-display)", "var(--font-inter)", "ui-sans-serif", "sans-serif"],
        sans: [
          "var(--font-inter)",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        mono: [
          // The Greek face comes first: it covers only Greek (its unicode-range), so everything else
          // falls through to JetBrains Mono, and Greek never reaches the Arial-based fallback.
          "var(--font-jetbrains-mono-greek)",
          "var(--font-jetbrains-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      backgroundImage: {
        "grid-pattern":
          "linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)",
        "radial-fade":
          "radial-gradient(circle at 50% 0%, rgba(99,102,241,0.18), transparent 60%)",
      },
      backgroundSize: {
        grid: "42px 42px",
      },
      animation: {
        "pulse-slow": "pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        float: "float 6s ease-in-out infinite",
        "spin-slow": "spin 12s linear infinite",
        blink: "blink 1s step-end infinite",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-10px)" },
        },
        blink: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
