/** @type {import('tailwindcss').Config} */
// tailwind.config.js

module.exports = {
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

      },
      fontFamily: {
        heading: ["Inter", "sans-serif"], // Advanced sans-serif for headings
        body: ["Nunito", "sans-serif"], // Clean, modern sans-serif for body
        accent: ["Raleway", "sans-serif"], // Stylish sans-serif for buttons/highlights
        elegant: ["Lora", "serif"],
        geist: ["geist", "sans-serif"] // Optional elegant serif font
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

