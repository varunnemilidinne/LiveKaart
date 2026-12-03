/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./lib/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        brand: "#FF6B35",
        "brand-dark": "#E55A24",
        "brand-light": "#FFF3EE",
        surface: "#FFFFFF",
        muted: "#F5F5F5",
        border: "#EBEBEB",
        text: "#1A1A1A",
        "text-muted": "#757575",
        "text-faint": "#BDBDBD",
        success: "#22C55E",
        deal: "#FF6B35",
      },
    },
  },
  plugins: [],
};
