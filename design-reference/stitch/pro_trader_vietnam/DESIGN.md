---
name: Pro-Trader Vietnam
colors:
  surface: '#11131b'
  surface-dim: '#11131b'
  surface-bright: '#373941'
  surface-container-lowest: '#0c0e15'
  surface-container-low: '#191b23'
  surface-container: '#1d1f27'
  surface-container-high: '#272a32'
  surface-container-highest: '#32343d'
  on-surface: '#e1e2ed'
  on-surface-variant: '#c2c6d7'
  inverse-surface: '#e1e2ed'
  inverse-on-surface: '#2e3038'
  outline: '#8c90a0'
  outline-variant: '#424654'
  surface-tint: '#b2c5ff'
  primary: '#b2c5ff'
  on-primary: '#002b73'
  primary-container: '#2e6ff2'
  on-primary-container: '#000417'
  inverse-primary: '#0055d3'
  secondary: '#c2c7d0'
  on-secondary: '#2c3138'
  secondary-container: '#42474f'
  on-secondary-container: '#b1b5bf'
  tertiary: '#ffb692'
  on-tertiary: '#552000'
  tertiary-container: '#c65400'
  on-tertiary-container: '#0e0200'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#dae2ff'
  primary-fixed-dim: '#b2c5ff'
  on-primary-fixed: '#001848'
  on-primary-fixed-variant: '#0040a1'
  secondary-fixed: '#dee2ec'
  secondary-fixed-dim: '#c2c7d0'
  on-secondary-fixed: '#171c23'
  on-secondary-fixed-variant: '#42474f'
  tertiary-fixed: '#ffdbcb'
  tertiary-fixed-dim: '#ffb692'
  on-tertiary-fixed: '#341100'
  on-tertiary-fixed-variant: '#793100'
  background: '#11131b'
  on-background: '#e1e2ed'
  surface-variant: '#32343d'
typography:
  display-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Be Vietnam Pro
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  title-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  body-md:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  mono-data:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
  label-xs:
    fontFamily: Be Vietnam Pro
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.05em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  sidebar_width: 240px
  topbar_height: 56px
  gutter: 16px
  container_padding: 24px
  component_gap: 12px
---

## Brand & Style
The design system is engineered for high-performance stock analysis, catering to modern Vietnamese investors who require speed, clarity, and reliability. The aesthetic is **High-Tech Minimalism**, characterized by a deep "Obsidian" workspace that reduces eye strain during long trading sessions. 

The UI prioritizes data density without sacrificing airiness, utilizing a structured grid, thin lines, and a focused color palette. The emotional response is one of calm authority—a professional-grade terminal that feels like a sophisticated tool rather than a cluttered web page.

## Colors
This design system utilizes a dark-first palette to highlight critical financial data. 

- **Core Surfaces**: The background uses a deep charcoal (#0C0F14) to provide maximum contrast for green and red price movements. Cards and containers use a slightly lighter slate (#151A21) to establish hierarchy.
- **Accents**: Blue (#2E6FF2) is reserved strictly for interaction cues: primary buttons, active navigation states, and text links.
- **Price Semantics**: 
    - **Tăng (Up)**: #22C55E
    - **Giảm (Down)**: #EF4444
    - **Tham chiếu (Ref)**: #EAB308
    - **Trần (Ceiling)**: #C084FC
    - **Sàn (Floor)**: #22D3EE
- **Text**: Primary content uses a soft off-white (#E4E8EE) to prevent "glow" on dark backgrounds, while metadata uses a muted grey (#97A1B0).

## Typography
The design system employs **Be Vietnam Pro** for its modern, geometric construction that remains highly legible in Vietnamese. 

**Financial Data Rules:**
- All price values, percentages, and volumes must use **Tabular Figures** (`tnum`) to ensure columns of numbers align vertically in tables and watchlists.
- **Currency**: Format as `1.250.000 ₫`.
- **Stock Prices**: Display in thousands with two decimal places (e.g., `61.50`).
- **Percentage Changes**: Must always include the explicit sign prefix (e.g., `+2.45%` or `-1.20%`).

## Layout & Spacing
The layout follows a rigid functional grid suited for a multi-pane terminal. 

- **Fixed Elements**: A 240px left navigation sidebar for market sectors and watchlists, and a 56px top bar for global search and account settings.
- **The Workspace**: A fluid dashboard area where widgets (charts, order books, news) are separated by 1px borders (#232B36).
- **Desktop Strategy**: Use a "Tiled" approach. Content should never scroll globally; instead, individual panes (like the Stock List or Order History) should have independent internal scrolling.
- **Padding**: Maintain a consistent 16px internal padding for cards to ensure data feels professional and breathable.

## Elevation & Depth
In this dark-mode system, depth is communicated through **Tonal Layering** and subtle borders rather than heavy shadows.

- **Level 0 (Background)**: #0C0F14 - The canvas.
- **Level 1 (Panes/Cards)**: #151A21 with a 1px border (#232B36).
- **Level 2 (Popovers/Modals)**: Use the Card color but add a 12px blur ambient shadow `rgba(0, 0, 0, 0.4)` to lift the element from the workspace.
- **Transitions**: Use a subtle 150ms ease-in-out for hover states on interactive cards to reinforce the "soft-tech" feel.

## Shapes
The shape language is precise and calibrated. 
- **Standard Radius**: 10px for cards, main workspace containers, and large buttons.
- **Small Radius**: 4px for tags, input fields, and tooltips.
- **Icons**: Lucide-style line icons with a 1.5px stroke weight. Icons should always be centered in a 20px or 24px bounding box for consistency.

## Components

### Buttons
- **Primary**: Solid #2E6FF2 with #E4E8EE text. 10px border radius.
- **Secondary**: Ghost style with #232B36 border.
- **Price Action**: Large "Mua" (Buy) buttons use the Green palette; "Bán" (Sell) buttons use the Red palette.

### Watchlist & Tables
- **Rows**: 40px minimum height. Zebra striping is avoided; use 1px bottom borders. 
- **Hover State**: Highlight row with #1C232C.
- **Visual Indicators**: Small sparklines (mini charts) should use 1.5px stroke width in the color of the current price trend.

### Input Fields
- Dark backgrounds (#0C0F14) with a 1px border (#232B36).
- Focus state: Border changes to #2E6FF2 with a 2px outer glow of the same color at 20% opacity.

### Chips & Badges
- **Status Badges**: Use low-opacity backgrounds (10%) of the semantic color with high-opacity text (e.g., a green chip has a dark green background and bright green text).

### Trading View Widget
- Integrated charts should match the system colors exactly: Background #151A21, Grid Lines #232B36, Crosshair #97A1B0.