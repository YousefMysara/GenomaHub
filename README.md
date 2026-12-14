# GenomaHub

GenomaHub is a Quotation, Inventory, Invoicing & CRM Management System tailored for medical and laboratory equipment suppliers. It manages the distinct lifecycles of capital equipment (instruments/analyzers) and consumable kits/reagents, tracks batch/serial stock levels, manages client organizations and sales pipelines, and generates branded PDF quotations and invoices.

## Features

- **Dashboard**: KPI monitoring, stock value aggregations, category distributions, low-stock/expiry previews, and recent quotations.
- **Product Catalog**: Master equipment and consumables catalog with FX Shield multi-currency pricing (EGP, USD, EUR), reorder thresholds, and compatible accessories linking.
- **Inventory Management**: Master/batch stock ledger tracking lot numbers, serial numbers, expiry dates, and soft-removal audit reasons.
- **Quotations**: Quote builder with client/contact mapping, per-line and global discounts, status workflows, Convert-to-Invoice handoff, and branded PDF generation.
- **Invoices**: Draft & Finalized invoicing tied to physical inventory batches, with atomic stock deduction via the `finalize_invoice` Supabase RPC and branded Tax Invoice PDFs.
- **Sales Pipeline**: Kanban and table deal management with customizable stages, activity timeline, and quote/invoice linking.
- **Organizations (CRM)**: Hospitals, laboratories, and research centers with contact management and linked quote/invoice histories.
- **Alerts & Analytics**: Low-stock deficits, 30/60/90-day expiry warnings, and EGP stock valuation analytics.
- **Settings**: Brand manager (with logo upload to Supabase Storage), pipeline stage editor, FX exchange rates, bulk catalog FX sync, and invoice payment terms.

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, React Router DOM
- **Backend & Database**: Supabase (PostgreSQL, Storage, RPC)
- **PDF Generation**: `jspdf`, `jspdf-autotable`, and `pdf-lib` (vector letterhead overlay)
- **Charting & Icons**: `recharts`, `lucide-react`
- **Quality & Testing**: ESLint, Prettier, Vitest, React Testing Library

## Getting Started

### Prerequisites

- Node.js (v18+ recommended)
- npm
- A configured Supabase project (see [supabase_schema.sql](supabase_schema.sql) and [supabase_update.sql](supabase_update.sql))

### Installation & Scripts

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Create `.env` with your `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

3. **Run development server:**
   ```bash
   npm run dev
   ```

4. **Verify types, lint, tests, and production build:**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
