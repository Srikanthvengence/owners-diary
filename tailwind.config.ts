import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        gold: {
          DEFAULT: '#C8A56A',
          hover: '#E3C994',
          light: '#E3C994',
          dark: '#B28E52',
          muted: 'rgba(200, 165, 106, 0.15)',
          border: 'rgba(200, 165, 106, 0.25)',
        },
        charcoal: {
          DEFAULT: '#171719',
          50: '#2a2a2e',
          100: '#242428',
          200: '#1e1e22',
          900: '#171719',
        },
        panel: {
          dark: '#242428',
          elevated: '#303034',
          light: '#FFFFFF',
          cream: '#F5F0E6',
        },
        cream: {
          DEFAULT: '#F5F0E6',
          50: '#FAF7F2',
          100: '#F5F0E6',
          200: '#EDE5D5',
        },
        status: {
          success: '#21865B',
          error: '#C74646',
          warning: '#D99A27',
          partial: '#C74646',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        lg: '10px',
        md: '8px',
        sm: '6px',
      },
      boxShadow: {
        subtle: '0 1px 3px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04)',
        gold: '0 0 0 1px rgba(200, 165, 106, 0.3)',
      },
    },
  },
  plugins: [],
};

export default config;
