# Design Guidelines: Snooker Club Management System

## Design Approach
**Selected Approach:** Design System - Material Design  
**Justification:** This is a utility-focused, data-intensive business application requiring efficiency, clarity, and rapid information processing. Material Design provides excellent patterns for dashboards, data tables, and form-heavy interfaces.

**Key Principles:**
- **Speed First:** Every interaction optimized for rapid data entry and retrieval
- **Information Clarity:** Dense data presented in scannable, organized layouts
- **Operational Efficiency:** Minimize clicks, maximize visibility of critical information

## Typography System
- **Primary Font:** Inter (via Google Fonts CDN)
- **Headings:** 
  - H1: 2xl, font-semibold (Dashboard titles)
  - H2: xl, font-semibold (Section headers)
  - H3: lg, font-medium (Card titles, table headers)
- **Body Text:** base, font-normal (Forms, table data)
- **Data Display:** text-base to text-lg, font-medium (Prices, totals, metrics)
- **Small Text:** text-sm (Labels, timestamps, metadata)

## Layout System
**Spacing Primitives:** Use Tailwind units of 2, 4, 6, and 8 consistently
- Component padding: p-4, p-6
- Section gaps: gap-4, gap-6
- Margins: m-2, m-4
- Card spacing: p-6 for content, gap-4 between elements

**Grid Structure:**
- Dashboard: 2-3 column grid (grid-cols-1 md:grid-cols-2 lg:grid-cols-3) for metric cards
- Main Layout: Sidebar navigation (w-64) + main content area with max-w-7xl container
- Tables: Full-width responsive tables with horizontal scroll on mobile

## Component Library

### Navigation
- **Top Bar:** Fixed header with club name, current date/time, quick actions (logout)
- **Sidebar:** Vertical navigation with icons + labels for: Dashboard, Active Sessions, Customers, Refreshments, Inventory, Daily Sales
- Active state: font-semibold with subtle background treatment

### Dashboard Cards
- Metric cards showing: Active Tables, Today's Revenue, Pending Dues, Stock Alerts
- Structure: Icon (top-left) + Label (small) + Large Number + Trend/Change indicator
- Card padding: p-6, rounded-lg, shadow-sm
- Grid layout: 4 cards across on desktop, stack on mobile

### Active Session Management
- **Timer Cards:** Large, prominent display showing:
  - Table name/type
  - START/STOP button (large, w-full on mobile)
  - Running time display (text-3xl, font-bold, monospace)
  - Current amount (₹ symbol + calculated total)
- Layout: 3 cards side-by-side on desktop (Snooker 1, Snooker 2, Pool)
- Spacing: gap-6 between cards

### Data Tables
- **Customer List:** Striped rows, hover states, sortable columns
- Columns: Name, Phone, Due Amount, Last Visit, Actions
- Search bar: Top-right, w-full md:w-96, with search icon
- Action buttons: Icon buttons (Edit, View History, Delete) in row-end position
- Pagination: Bottom-center, showing page numbers + prev/next

### Forms & Input
- **Customer Form:** 2-column layout on desktop (grid-cols-2 gap-4)
- Input fields: Full-width, p-3, rounded-md, border
- Labels: text-sm, font-medium, mb-1
- Required indicators: Asterisk in label
- Submit buttons: Full-width on mobile, auto-width on desktop, p-3

### Invoice/Bill Display
- **Modal Dialog:** Centered overlay, max-w-2xl
- Structure:
  - Header: Customer name, session details
  - Table charges section: Table type + duration + rate + subtotal
  - Refreshments section: Itemized list with quantities and prices
  - Total: Large, bold display at bottom
  - Actions: Print, Mark Paid, Send SMS buttons (horizontal layout)

### Refreshments POS
- **Item Grid:** 3-4 columns of clickable cards showing item name, price, stock status
- Quick add: Click to add to current customer's tab
- Cards: p-4, centered text, hover lift effect
- Out of stock: Reduced opacity, disabled state

### Daily Sales Report
- **Two-Panel Layout:**
  - Left: Payment entries list (scrollable table with customer, amount, time)
  - Right: Summary metrics (Total Table Revenue, Total Refreshments, Grand Total)
- Date selector: Top of page, date picker input
- Export button: Top-right (Excel/PDF icon)

### Inventory Management
- **Stock Cards:** Display item name, opening stock, sold, remaining
- Input mode: Inline editable fields for opening stock at start of day
- View mode: Read-only display with progress bars showing depletion
- Alert indicators: Low stock warnings (< 20% remaining)

## Interactive Elements
- **Primary Actions:** Rounded buttons, p-3 px-6, font-medium (Start Session, Add Customer, Save)
- **Secondary Actions:** Outlined style, same sizing
- **Icon Buttons:** p-2, rounded, for table actions
- **Loading States:** Spinner overlays for form submissions
- **Validation:** Inline error messages below fields, text-sm

## Responsive Behavior
- **Mobile:** Single column stacks, full-width cards, collapsible sidebar
- **Tablet:** 2-column grids, visible sidebar
- **Desktop:** 3-column grids, fixed sidebar, multi-panel layouts
- Breakpoints: sm (640px), md (768px), lg (1024px), xl (1280px)

## Accessibility
- All form inputs have associated labels
- Buttons have clear text or aria-labels
- Keyboard navigation support for tables and forms
- Focus indicators on all interactive elements
- Color contrast ratios meet WCAG AA standards

## Icons
**Library:** Heroicons (via CDN)
- Navigation: Home, Users, ShoppingCart, ClipboardList, ChartBar
- Actions: Play, Stop, Plus, Edit, Trash, Search, Print, Download
- Status: CheckCircle, ExclamationCircle, Clock