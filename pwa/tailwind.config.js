/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Палитра AltynFarmHub: зелёный (основа) + золотой (alt-yn = золото).
        brand: {
          50: '#eef4f0',
          100: '#dce5de',
          600: '#2f7a52',
          700: '#1e5a3c',
          900: '#123524'
        },
        gold: {
          100: '#f6e9c8',
          500: '#d4a23a',
          600: '#b98a2c',
          ink: '#6b4a0b'
        }
      },
      borderRadius: {
        DEFAULT: '10px',
        lg: '14px'
      },
      minHeight: {
        touch: '48px'
      }
    }
  },
  plugins: []
};
