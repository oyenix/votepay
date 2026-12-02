import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0D0D0D", soft: "#1C1B22" },
        paper: "#FFF6E5",
        card: "#FFFFFF",
        line: "#EADFCB",
        muted: "#5B5566",
        brand: { DEFAULT: "#C6FF3D", dark: "#3D6B00", tint: "#EEFFC2" },
        grape: { DEFAULT: "#8B5CF6", tint: "#EDE6FF" },
        bubble: { DEFAULT: "#FF5CA8", tint: "#FFE3F0" },
        sky: { DEFAULT: "#4CC9FF", tint: "#DFF5FF" },
        gold: "#FFD23F",
        danger: "#FF4D4D",
        warn: "#FF9F1C",
      },
      fontFamily: {
        display: ["'Bricolage Grotesque'", "system-ui", "sans-serif"],
        sans: ["'DM Sans'", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "5px 5px 0 0 #0D0D0D",
        lift: "8px 8px 0 0 #0D0D0D",
        pop: "3px 3px 0 0 #0D0D0D",
      },
      maxWidth: { content: "1200px" },
      keyframes: {
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        flash: { "0%": { backgroundColor: "rgba(198,255,61,.6)" }, "100%": { backgroundColor: "transparent" } },
        sheetUp: { from: { transform: "translateY(100%)" }, to: { transform: "none" } },
        pop: { from: { opacity: "0", transform: "scale(.94)" }, to: { opacity: "1", transform: "none" } },
        confetti: {
          "0%": { transform: "translate(0,0) rotate(0)", opacity: "1" },
          "100%": { transform: "translate(var(--x), var(--y)) rotate(540deg)", opacity: "0" },
        },
        marquee: { from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } },
        float: { "0%,100%": { transform: "translateY(0) rotate(var(--r,0deg))" }, "50%": { transform: "translateY(-10px) rotate(var(--r,0deg))" } },
        wiggle: { "0%,100%": { transform: "rotate(-3deg)" }, "50%": { transform: "rotate(3deg)" } },
      },
      animation: {
        fadeIn: "fadeIn .2s ease-out both",
        flash: "flash 1.2s ease-out",
        sheetUp: "sheetUp .25s ease-out both",
        pop: "pop .22s cubic-bezier(.34,1.56,.64,1) both",
        confetti: "confetti 1.4s ease-out forwards",
        marquee: "marquee 28s linear infinite",
        float: "float 4s ease-in-out infinite",
        wiggle: "wiggle 2.5s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;