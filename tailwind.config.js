/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['Playfair Display', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Playfair Display', 'Georgia', 'serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
        technical: ['Outfit', 'system-ui', 'sans-serif'],
      },
      colors: {
        // KAYARD Classic Teal compatibility palette
        charcoal: {
          950: '#073B46', 900: '#073B46', 800: '#08636F', 700: '#08636F', 600: '#087780',
        },
        cream: {
          50: '#EFF9F9', 100: '#E2F5F5', 200: '#CFF5F4', 300: '#ADE7E7', 400: '#85D5D4',
        },
        // Cool white and mint surface containers
        surface: {
          base: '#EFF9F9', dim: '#CAE5E6', bright: '#EFF9F9', lowest: '#FFFFFF',
          low: '#E2F5F5', DEFAULT: '#EFF9F9', high: '#CFF5F4', highest: '#ADE7E7',
        },
        // Canonical KAYARD Classic Teal brand scale
        brand: {
          50: '#F4FBFB', 100: '#CFF5F4', 200: '#ADE7E7', 300: '#85D5D4',
          400: '#429E9D', 500: '#0E8A8A', 600: '#087780', 700: '#08636F',
          800: '#084B58', 900: '#073B46',
        },
        // Deprecated gold utility names resolve to the original KAYARD Classic Teal palette.
        gold: {
          50: '#F4FBFB', 100: '#CFF5F4', 200: '#ADE7E7', 300: '#85D5D4',
          400: '#429E9D', 500: '#0E8A8A', 600: '#087780', 700: '#08636F',
          800: '#084B58', 900: '#073B46',
        },
        // Accent aliases from the canonical brand scale
        accent: {
          400: '#429E9D', 500: '#087780', 600: '#08636F',
        },
        warm: {
          100: '#EFF9F9', 200: '#E2F5F5', 300: '#CFF5F4',
          400: '#ADE7E7', 500: '#85D5D4', 600: '#429E9D', 700: '#087780',
        },
        // Semantic colors: status meaning remains distinct; warning/info use the brand palette
        success: '#0E8A8A',
        danger: '#EF4444',
        warning: '#087780',
        info: '#087780',
      },
      backgroundImage: {
        // Deep Classic Teal overlays for premium, brand-consistent hero surfaces
        'hero-gradient': 'linear-gradient(to right, rgba(10,51,64,0.95) 45%, rgba(10,51,64,0.5) 100%)',
        'dark-gradient': 'linear-gradient(180deg, rgba(10,51,64,0) 0%, rgba(10,51,64,0.85) 100%)',
        // Brand gradient
        'brand-gradient': 'linear-gradient(135deg, #087780, #08636F)',
        'brand-gradient-light': 'linear-gradient(135deg, #17BEB8, #087780)',
      },
      boxShadow: {
        'brand': '0 4px 14px 0 rgba(19, 184, 166, 0.25)',
        'brand-lg': '0 8px 30px 0 rgba(19, 184, 166, 0.35)',
        'brand-glow': '0 0 20px rgba(19, 184, 166, 0.3)',
      },
      borderRadius: {
        DEFAULT: '12px',
        sm: '8px',
        lg: '16px',
        xl: '24px',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'bounce-subtle': 'bounce-subtle 2s ease-in-out infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'marquee': 'marquee 28s linear infinite',
      },
      keyframes: {
        'bounce-subtle': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-4px)' },
        },
        'glow': {
          '0%': { boxShadow: '0 0 5px rgba(22, 196, 164, 0.2)' },
          '100%': { boxShadow: '0 0 20px rgba(22, 196, 164, 0.5)' },
        },
        'marquee': {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
      letterSpacing: {
        widest2: '0.22em',
      },
      transitionTimingFunction: {
        'spring': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    },
  },
  plugins: [],
};
