/** @type {import('tailwindcss').Config} */
// tailwind.config.js

module.exports = {
  darkMode: "class",
  content: [
    './pages/**/*.{html,js,jsx,ts,tsx}',
    './src/**/*.{html,js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      backgroundImage: {
        'chat-bg' : "url('/public/chat-bg.jpg')",
        'chat-bg-2' : "url('/public/chat-bg2.jpeg')",
      },
      textShadow: {
        sm: '1px 1px 2px rgba(0, 0, 0, 0.25)',
        DEFAULT: '2px 2px 4px rgba(0, 0, 0, 0.25)',
        lg: '4px 4px 12px rgba(50, 50, 50, 0.9)',
      },
      colors: {
        bluePrimary:'#798dcc',
        darkBackground: '#976fef',
        darkSecondary: '#c1abf3',
        grayAccent: '#c2c5de',
        textColor:'#a1a4ab',
        primary: "#09090a", // Rich Black
        secondary: "#4E4E50", // Gunmetal Gray
        tertiary: "#c2c2c2", // Silver
        accent: "#75abad", // Goldenrod
        accentText:"#f3fdfe",
        highlight: "#fffffe", // White Smoke
        complementary: "#8A8D8F", // Slate Gray
        brand: {
          50: "#EFF6FF",
          100: "#DBEAFE",
          500: "#3B82F6",
          600: "#2563EB",
          700: "#1D4ED8",
        },
        ink: {
          900: "#0F172A",
          700: "#334155",
          500: "#64748B",
        },
        surface: {
          DEFAULT: "#F8FAFC",
          card: "#FFFFFF",
          line: "#E2E8F0",
        },
        rq: {
          app: "var(--rq-app)",
          sidebar: "var(--rq-sidebar)",
          panel: "var(--rq-panel)",
          elevated: "var(--rq-elevated)",
          line: "var(--rq-line)",
          text: "var(--rq-text)",
          muted: "var(--rq-muted)",
          faint: "var(--rq-faint)",
          accent: "var(--rq-accent)",
          "accent-soft": "var(--rq-accent-soft)",
          hover: "var(--rq-hover)",
          danger: "var(--rq-danger)",
          online: "var(--rq-online)",
        },

      },
      fontFamily: {
        heading: ["Inter", "sans-serif"], // Advanced sans-serif for headings
        body: ["Nunito", "sans-serif"], // Clean, modern sans-serif for body
        accent: ["Raleway", "sans-serif"], // Stylish sans-serif for buttons/highlights
        elegant: ["Lora", "serif"],
        geist: ["geist", "sans-serif"], // Optional elegant serif font
        sans: ["Inter", "system-ui", "sans-serif"],
        inter: ["Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(15,23,42,0.06), 0 4px 12px rgba(15,23,42,0.06)",
      },
    },
    screens:{
      'xs': '300px',
      'sm': '400px',
      'md': '700px',
      'lg': '1300px'
    }
  },

  
  plugins: [
    require('tailwindcss'),
    require('autoprefixer'),

    function ({ addUtilities }) {
      const newUtilities = {
        '.text-shadow-sm': {
          'text-shadow': '1px 1px 2px rgba(0, 0, 0, 0.25)',
        },
        '.text-shadow': {
          'text-shadow': '2px 2px 4px rgba(0, 0, 0, 0.25)',
        },
        '.text-shadow-lg': {
          'text-shadow': '4px 4px 12px rgba(50, 50, 50, 0.9)',
        },
        '.text-shadow-none': {
          'text-shadow': 'none',
        },
      };

      addUtilities(newUtilities, ['responsive', 'hover']);
    },
  ],
};

