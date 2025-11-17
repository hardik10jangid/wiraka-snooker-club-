# Snooker Club Management System

## Overview

A comprehensive snooker club management system designed for businesses in Jodhpur, India. This application streamlines operations by managing table billing with real-time timers, tracking customers and their dues, handling refreshment sales, managing inventory, and generating daily sales reports with historical viewing. It supports Rummy game sessions with multi-player functionality and accommodates singles/doubles play for snooker and pool tables with automatic charge splitting. The system features a hybrid accounting model with separate "Today's Revenue" (accrual-based) and "Today's Collections" (cash-based) metrics for precise financial tracking. It includes secure authentication with role-based access control (admin/staff) utilizing bcrypt for password hashing and session management. The system is a full-stack TypeScript application built with React, Express, and PostgreSQL, featuring performance-optimized data fetching.

## Recent Changes (November 14, 2025)

- **Performance Optimization & Instant Page Navigation**: Implemented comprehensive performance improvements to eliminate slow page switching and customer due update delays:
  - Enhanced TanStack Query configuration with `getQueryFn` supporting URL parameters via structured query keys `["/api/path", { param: value }]`
  - Replaced all `refetchQueries` calls with `invalidateQueries` to prevent forced network requests and enable background refetching
  - Implemented hover-based prefetching on sidebar navigation links for instant page loads from cache
  - Modified `/api/transactions` endpoint to return both transaction and updated customer object for authoritative server data
  - Customer deposit mutations now update `selectedCustomer` state immediately with fresh server data and invalidate all related caches (metrics, transactions, refreshments, sessions, list, dashboard)
  - Page navigation is now instant with aggressive caching (staleTime: Infinity) and targeted cache invalidation
  - All query keys standardized to use enhanced `getQueryFn` instead of custom `queryFn` implementations
  - Cache invalidation works correctly with search filters and all query key variations
- **Production Stability Hardening**: Implemented comprehensive stability improvements for paid client deployment to prevent crashes and ensure data integrity:
  - Removed process-crashing error handler that was throwing errors after sending responses
  - Added graceful shutdown handlers for uncaught exceptions and unhandled rejections (process exits and supervisor restarts instead of corrupted state)
  - Implemented database connection resilience with keep-alive configuration (30s intervals) and connection pooling (max 20 connections) for Neon serverless PostgreSQL
  - Added health check endpoint (/api/health) for monitoring database connectivity
  - Environment variable validation on startup with warnings for missing SESSION_SECRET
  - Graceful shutdown handler for SIGTERM signals with proper database pool closure
- **Rummy UI Bug Fix**: Fixed critical bug where Start button didn't change to Stop button after creating Rummy session. Issue was API response structure mismatch - frontend expected direct session object but API returns `{ session: {...} }`. Now correctly extracts session from response.session.
- **Doubles Play Charge Splitting Fix**: Fixed critical bug where doubles play sessions showed full charge amount to each player instead of 50/50 split. Implemented dual-path query system in getCustomerMetrics, getSessionsByCustomer, and getSessionsByCustomerAndDate methods that correctly handles both multi-player sessions (using sessionParticipants.contribution) and legacy single-player sessions (using sessions.tableCharges). Customer metrics and session lists now accurately display each participant's individual contribution.

## Recent Changes (November 13, 2025)

- **Timezone-Aware Date Filtering**: Implemented comprehensive date-filtered customer activity viewing with Asia/Kolkata (IST) timezone support. Created centralized time utility module with business timezone handling using date-fns-tz. Date validation includes normalization detection (rejects invalid dates like "2025-02-30"). Session filtering correctly handles spanning sessions (sessions that started before but end during/after the selected day) and active sessions. All date boundaries converted from IST to UTC for PostgreSQL compatibility. Frontend Calendar UI with visual filter indicators and metric cards that update based on selected date.
- **Customer Refreshment Display Enhancement**: Fixed customer refreshment history to display actual item names (e.g., "Tea", "Coffee") instead of item IDs. Backend now uses LEFT JOIN with refreshment_items table, returns CustomerRefreshmentWithItem type with nullable itemName field. Frontend gracefully handles deleted items with "Unknown Item" fallback.
- **User Profile Management**: Implemented complete profile management with password change and display name editing capabilities. Includes proper session regeneration on password change and cache invalidation for immediate UI updates.
- **Default Admin Seeding**: Added automatic seeding of default admin user (username: admin, password: admin123) on startup if no admin exists. Password configurable via DEFAULT_ADMIN_PASSWORD environment variable.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

The frontend is built with React 18+ and TypeScript, using Vite for development and Wouter for routing. UI components are powered by Shadcn/ui and Radix UI primitives, styled with Tailwind CSS following Material Design principles, and support light/dark modes. State management and data fetching are handled by TanStack Query, configured for optimal performance with aggressive caching, app-level prefetching, and a strategic cache update mechanism to ensure instant UI responses. Form management uses React Hook Form with Zod validation. Key pages include Login, Dashboard, Active Sessions (with Rummy management), Customers, Refreshments (POS), Inventory, Daily Sales, Expenditures, and Admin-only User Management.

### Backend Architecture

The backend is an Express.js server developed with TypeScript, featuring custom middleware for logging and JSON body parsing. It connects to a PostgreSQL database hosted on Neon, leveraging Drizzle ORM for type-safe queries and migrations. The database schema includes tables for users, customers, sessions, session participants, refreshment items, session refreshments, attendance, expenditures, and transactions. The API follows RESTful patterns with dedicated endpoints for authentication, user management (admin only), customer management, session lifecycle, Rummy game management, and aggregated reporting. Data validation is enforced using Zod schemas derived from Drizzle table definitions.

### Key Features

- **Authentication & Role-Based Access Control**: Secure username/password login system with bcrypt password hashing and session-based authentication using Express sessions with PostgreSQL session store. Supports two roles: admin (full access including user management) and staff (limited to operational features). Default admin account provided (username: admin, password: admin123). Sessions persist across multiple devices.
- **Singles and Doubles Play (Snooker/Pool Tables)**: Supports both single and double-player sessions with automated 50/50 charge splitting for doubles, handling new customer creation, and robust validation to prevent duplicate player selection.
- **Rummy Game Management**: Facilitates multi-player Rummy sessions (3-12 players) with a fixed entry fee charged to customer dues. Utilizes atomic transactions for session creation, participant charging, and due updates, with database-level constraints for table availability.
- **Hybrid Accounting System**: Implements dual financial tracking with "Today's Revenue" (accrual-based on service date) and "Today's Collections" (cash-based on payment receipt date) to provide comprehensive business insights without double-counting.
- **Timezone-Aware Date Filtering**: Customer activity can be filtered by calendar date using interactive Calendar UI. System uses Asia/Kolkata (IST) business timezone with robust date validation and normalization detection. Session filtering handles spanning/active sessions correctly. All database queries use UTC boundaries for PostgreSQL compatibility.

## External Dependencies

- **Core Runtime**: React 18, React DOM, Wouter, Express, `@neondatabase/serverless`, Drizzle ORM, Zod, React Hook Form, Radix UI, Tailwind CSS, `date-fns`, `date-fns-tz`, TanStack Query v5.
- **Development**: TypeScript, Vite, ESBuild, Drizzle Kit, PostCSS.
- **Third-Party Services**: Neon Database (PostgreSQL hosting), Google Fonts CDN (for Inter font).