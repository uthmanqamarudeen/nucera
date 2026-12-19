/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#10B981',     // Emerald Green
        accent: '#059669',      // Darker Emerald
        background: '#F9FAFB',  // Soft Gray
        card: '#FFFFFF',
        border: '#E5E7EB',
        textPrimary: '#111827',
        textMuted: '#6B7280',
        danger: '#EF4444',
        warning: '#F59E0B',
        success: '#10B981',
        sidebar: {
          bg: '#FFFFFF',
          text: '#4B5563',
          activeBorder: '#10B981',
          activeBg: '#ECFDF5'     // Light Emerald background for active links
        }
      },
      fontFamily: {
        sans: ['Outfit', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
