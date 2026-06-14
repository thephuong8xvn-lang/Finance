/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Accent color for buttons, links, etc.
        blue: {
          50: '#EFF5FF',
          100: '#DBE8FE',
          200: '#BFD5FE',
          300: '#93B8FD',
          400: '#6094FA',
          500: '#2E6FF2', // primary accent
          600: '#1D58D8',
          700: '#1846AE',
          800: '#183C8A',
          900: '#18356F',
        },
        // VN Price semantic colors (Dark mode values as default/extend)
        price: {
          up: {
            DEFAULT: '#22C55E', // xanh tăng
            light: '#16A34A',
          },
          down: {
            DEFAULT: '#EF4444', // đỏ giảm
            light: '#DC2626',
          },
          ref: {
            DEFAULT: '#EAB308', // vàng tham chiếu
            light: '#CA8A04',
          },
          ceil: {
            DEFAULT: '#C084FC', // tím trần
            light: '#A855F7',
          },
          floor: {
            DEFAULT: '#22D3EE', // xanh cyan sàn
            light: '#06B6D4',
          }
        },
        // Custom neutrals mapped for easy use
        brand: {
          bg: {
            page: '#0C0F14',
            surface: '#151A21',
            hover: '#1C232C',
          },
          border: {
            DEFAULT: '#232B36',
            emphasis: '#2F3947',
          },
          text: {
            primary: '#E4E8EE',
            secondary: '#97A1B0',
            tertiary: '#6B7585',
            white: '#F7F9FB',
          }
        }
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      spacing: {
        sidebar_width: "240px",
        topbar_height: "56px",
        component_gap: "12px",
        gutter: "16px",
        container_padding: "24px"
      },
      borderRadius: {
        sm: '4px',
        md: '6px',
        base: '8px',
        lg: '10px',
        xl: '14px',
      },
      boxShadow: {
        'xs': '0 1px 2px rgba(12, 15, 20, 0.04)',
        'sm': '0 2px 6px -1px rgba(12, 15, 20, 0.08)',
        'md': '0 8px 24px -4px rgba(12, 15, 20, 0.12)',
      }
    },
  },
  plugins: [],
}
