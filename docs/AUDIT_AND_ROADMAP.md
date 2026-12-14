# GenomaHub — Codebase Audit & Production Roadmap

This document captures a read-only audit of the **GenomaHub** codebase (`package.json`, build/environment configuration, SQL scripts, and `src/`), a TypeScript migration recommendation, and a prioritized three-phase roadmap to harden the application for production.

---

## 1. React & Codebase Audit

### Logic & Bugs

- **Broken dashboard navigation link (`src/pages/Dashboard.jsx`):** Clicking the **Total Clients** KPI card calls `navigate('/clients')` (`Dashboard.jsx` line 175), which is not a registered route in `src/App.jsx` (the actual route is `/organizations`). The catch-all `<Navigate to="/" replace />` silently redirects back to `/`.
- **Stage index mismatch & orphaned leads (`src/pages/Settings.jsx`):**
  - `stageEdits.filter(s => !s._delete).map((s, i) => ...)` (`Settings.jsx` lines 391–406) passes the *filtered* index `i` into handlers (`setStageEdits`, `moveStage(i, ...)`) that index the *unfiltered* `stageEdits` array. Once any stage is marked `_delete: true`, editing, reordering, or deleting subsequent stages mutates the wrong item.
  - Renaming a stage in `pipeline_stages` does not update `leads.status` (which stores stage names as plain strings rather than stage IDs), stranding existing leads off the Kanban board.
- **Double-counted draft quantities in Invoice Edit (`src/pages/Invoices.jsx`):** In `openEdit` (`Invoices.jsx` line 102), `max_qty` is calculated as `(li.inventory?.quantity || 0) + li.quantity`. Because `Draft` invoices do not deduct stock until `finalize_invoice` runs, adding `li.quantity` doubles the allowed maximum and permits quantities exceeding actual available batch stock.
- **Stale closure in `openEdit` (`src/pages/Invoices.jsx`):** `openEdit` awaits `fetchFormData()` and immediately reads `contacts.find(...)` (`Invoices.jsx` lines 85–109). Because `setContacts` has not updated `contacts` inside that closure yet, opening Edit directly (before opening Create) leaves `contacts` as `[]` and clears the selected contact.
- **In-place array item mutation (`src/pages/Invoices.jsx`):** `updateLineQty` and `updateLinePrice` (`Invoices.jsx` lines 240–248) shallow-copy the array (`const updated = [...lineItems]`) and mutate `updated[idx]` directly.
- **`editingBatch` not reset on row "Receive Batch" (`src/pages/Inventory.jsx`):** Clicking **Receive Batch** on a product row (`Inventory.jsx` lines 340–346) opens the modal without calling `setEditingBatch(null)`. If a user previously opened Edit Batch, saving the new batch overwrites the old batch instead of inserting a new one.
- **`.maybeSingle()` crash on multi-batch products (`src/pages/Catalog.jsx`):** `handleSubmit` calls `supabase.from('inventory').select('id').eq('product_id', productId).maybeSingle()` (`Catalog.jsx` lines 204–209). For any product with 2+ batches, `.maybeSingle()` returns `null` with a PostgREST multi-row error, causing `Catalog` to fall into the `else` branch and insert an empty `inventory` row (`quantity: 0`, no `lot_number` or `serial_number`).
- **Falsy `reorder_level` fallback (`src/pages/Catalog.jsx` & `src/pages/ProductDetails.jsx`):** Using `p.reorder_level || 5` and `parseInt(form.reorder_level) || 5` (`Catalog.jsx` line 148, `ProductDetails.jsx` line 116) silently overwrites an intentional `0` reorder threshold with `5`.
- **Shared `activityForm` state collision (`src/pages/SalesPipeline.jsx`):** The left-pane **Notes** input and right-pane **Add Log** form share the same `activityForm` state (`SalesPipeline.jsx` lines 524–567), causing typing or switching activity types in one to clear or mis-type entries in the other.
- **Mismatched default org type (`src/pages/Organizations.jsx`):** `ORG_TYPES` lists `'Private Laboratory'`, while `orgForm` initializes `type: 'Laboratory'` (`Organizations.jsx` lines 14–24), creating records that do not match any filter chip.
- **Non-atomic line item replacement (`src/pages/Quotations.jsx` & `src/pages/Invoices.jsx`):** Editing a quote or invoice deletes all child line items and then inserts new ones in two separate requests; if the insert fails, the document is left with zero line items.
- **Null dereference risks (`src/pages/Quotations.jsx`):** `viewDetails` (`Quotations.jsx` lines 296–305) and `downloadPDF` (`Quotations.jsx` lines 332–337) access `quote.contacts` / `q.contacts` before checking if `quote` / `q` is null.
- **Currency, filter, nav, and toast key bugs:**
  - `Alerts.jsx` formats the Stock Valuation chart tooltip in USD (`$`) instead of `EGP` (`Alerts.jsx` line 307).
  - `Inventory.jsx` `TYPE_FILTERS` (`Inventory.jsx` line 201) omits `'Training'`, even though `Catalog.jsx` and `supabase_schema.sql` include it.
  - `Sidebar.jsx` checks exact match `location.pathname === item.path` (`Sidebar.jsx` line 51), so detail routes (`/catalog/:id`, `/organizations/:id`) highlight no nav item.
  - `App.jsx` generates toast IDs with `Date.now()` (`App.jsx` lines 30–35), causing duplicate React keys if two toasts fire in the same millisecond.

### React Anti-Patterns & Legacy Code

- **Modern stack with legacy leftovers:** The app already runs **Vite 8.0.2** and **React 18.3.1** with functional components and hooks (no class components). However, legacy Express/SQLite artifacts remain:
  - `README.md`, `DEVELOPER_GUIDE.md`, and `server/genomahub.db*` reference an old Express + SQLite backend that no longer exists.
  - Root scripts `test_fetch.mjs` (imports `dotenv`, missing from `package.json`) and `check_inventory.mjs` are ad-hoc debug scripts.
- **Oversized "god" components & duplicated UI/business logic:**
  - Six pages are 420–630+ lines (`Catalog.jsx`, `ProductDetails.jsx`, `Inventory.jsx`, `Quotations.jsx`, `SalesPipeline.jsx`, `Settings.jsx`), mixing Supabase queries, FX math, modal forms, and UI rendering in single files.
  - `TAXONOMY` and the ~150-line product form are duplicated between `Catalog.jsx` and `ProductDetails.jsx` and have already drifted (`ProductDetails.jsx` lacks FX currency fields and `inventory.reorder_level` sync).
  - `src/lib/generateInvoicePDF.js` and `src/lib/generateQuotePDF.js` duplicate the `pdf-lib` + `letterheadBase64` merge + blob download pipeline, and re-parse `PDFDocument.load(bytes)` inside the multi-page loop on every page.
- **Prop drilling & inline styling:** `addToast` is prop-drilled through `Routes` in `App.jsx` (unused on `Dashboard` and `Alerts`), `Sidebar.jsx` embeds a 190-line `<style>` block on every render, and pages mix large inline `style={{...}}` objects with `src/index.css` classes.
- **Missing `@keyframes spin`:** `InvoiceDetailsModal.jsx` (line 113) and `QuoteDetailsModal.jsx` (line 108) apply `animation: 'spin 1s linear infinite'` on `<Loader>`, but `spin` is not defined in `src/index.css`.

### State & Data Fetching

- **Race conditions & un-debounced search:** `Catalog.jsx`, `Inventory.jsx`, `Organizations.jsx`, and `Quotations.jsx` fire full Supabase fetches in `useEffect` on every `search` keystroke without debouncing or cancellation (`AbortController` / stale-request guard). `Inventory.jsx` re-fetches *all* products and *all* inventory rows from Supabase on every keystroke only to filter them client-side.
- **Silent errors & missing loading/error states:**
  - `Dashboard.jsx` checks no Supabase `{ error }` fields and returns `null` when `!data` (`Dashboard.jsx` line 111), rendering a blank screen on network or DB errors.
  - `Alerts.jsx`, `Invoices.jsx`, `Quotations.jsx`, `Organizations.jsx`, `Catalog.jsx`, and `SalesPipeline.jsx` either swallow errors to `console.error` or lack loading indicators and error/retry UI states.
- **No double-submit protection:** Submit buttons across `Catalog`, `Inventory`, `Invoices`, `Quotations`, `Organizations`, `OrganizationDetails`, `SalesPipeline`, and `Settings` (brands/pipeline) lack `submitting` disabled states.
- **Duplicated/un-cached reference data & N+1 updates:** `brands`, `contacts`, `products`, and FX `settings` are re-fetched independently across pages. `Settings.jsx` `handleSyncCatalog` (`Settings.jsx` lines 254–274) runs sequential `await supabase.from('products').update(...)` requests inside a `for` loop.
- **URL state clearing:** `Invoices.jsx` and `Quotations.jsx` call `window.history.replaceState` to clear `location.state`, leaving React Router's internal `location.state` stale instead of using `navigate(location.pathname, { replace: true, state: {} })`.

### Incomplete Features

- **Settings "Users" tab:** Renders `"This section is under construction."` (`Settings.jsx` lines 514–518).
- **Authentication / User identity:** No Supabase Auth or login flow exists; `assigned_to` and `created_by` in `SalesPipeline.jsx` are free-text fields.
- **Cross-module deep linking:** `SalesPipeline.jsx` **View** buttons on linked quotes/invoices navigate to `/quotations` or `/invoices` (`SalesPipeline.jsx` lines 456, 488) without passing `{ state: { openQuote } }` / `{ state: { openInvoice } }`. There is also no "Convert Accepted Quote to Draft Invoice" flow.
- **Dead code & unused static assets:**
  - `ProductDetails.jsx` defines unused `brandLogoError`, `productLogoError`, `brandLogoUrl`, and `productImgUrl` (`ProductDetails.jsx` lines 53–54, 170–171).
  - `Sidebar.jsx` has an unused `Dna` import; `ProductDetails.jsx` has unused `Package` and `Filter` imports; `Inventory.jsx` attaches an unused `dropdownRef`; `generateQuotePDF.js` defines an unused `LETTERHEAD_URL = '/Letterhead.dat'`.
  - `public/` contains ~1.49 MB of unused assets: `pdf.worker.min.mjs` (1.24 MB), `letterhead_base64.txt` (142 KB), `Letterhead.pdf` (106 KB), and `favicon.svg`.

### Production Readiness Gaps

- **Security & `.env` / RLS exposure:**
  - `.gitignore` has `#.env` and `#.env.*` commented out (`.gitignore` lines 26–29), so `.env` is not ignored by Git.
  - Because `VITE_SUPABASE_ANON_KEY` is public in client-side SPA builds, security relies on Supabase RLS—yet `supabase_update.sql` disables RLS on `settings` (line 15), `docs/DATABASE_SCHEMA.md` documents public read/write policies on `brands` and `brand-logos`, and `finalize_invoice` is `SECURITY DEFINER` with no auth guard. Anyone with the anon key can read/modify/delete data and FX rates.
- **No Error Boundaries:** Any uncaught render or chart error crashes the entire React app to a blank page.
- **Bundle size & missing code-splitting:** All 11 pages + `recharts` are eagerly imported in `src/App.jsx`, producing a ~963 KB main JS chunk (`dist/assets/index-*.js`). Routes do not use `React.lazy` + `Suspense`.
- **Accessibility & UX gaps:**
  - `src/components/Modal.jsx` lacks `role="dialog"`, `aria-modal="true"`, `Escape` key handling, focus trapping, and icon button `aria-label`s.
  - `SalesPipeline.jsx` drag-and-drop only supports HTML5 pointer drag (no keyboard or touch alternative), and its custom modal/stats grid (`repeat(4, 1fr)`) plus `ProductDetails.jsx` (`3fr 2fr`) lack responsive mobile breakpoints.
  - Native `window.confirm()` and `window.alert()` are used for destructive actions and PDF errors.
- **Zero automated tests & no linter/formatter:** No Vitest/React Testing Library suite, no ESLint config, and no Prettier config exist.

---

## 2. JavaScript vs. TypeScript Recommendation

**Recommendation: Migrate incrementally to TypeScript (`allowJs: true`, moving `.js`/`.jsx` → `.ts`/`.tsx` module-by-module).**

### Assessment
- **Project size & tooling fit:** The codebase is small (23 files under `src/`, ~4,900 lines of JS/JSX) and already runs **Vite 8.0.2** and **React 18.3.1**, with `@types/react` and `@types/react-dom` already present in `package.json` `devDependencies`.
- **Supabase alignment:** Most runtime mismatches found in the audit—missing fields between `OrganizationDetails.jsx` and `InvoiceDetailsModal.jsx`, `client` vs. `clients` join shapes, `reorder_level` null/zero handling, and `stage_id` vs. `status` strings—stem from untyped Supabase payloads. Generating `src/types/database.ts` via `supabase gen types typescript` provides end-to-end compile-time safety across queries, views (`v_critical_alerts`), and RPCs (`finalize_invoice`).
- **Pros:** Catches mismatched modal/API shapes at compile time, enforces `null`/`undefined` checks, makes refactoring the 500+ line page files safe, and documents form/domain types cleanly.
- **Cons / Effort:** Requires adding `typescript` and `tsconfig.json` plus typing props, hooks, and Supabase responses (~1–2 days across all 23 files if done together, or ~1–2 hours per module incrementally).

### Migration Strategy (Incremental)
1. Add `typescript` and `tsconfig.json` with `"allowJs": true` and `"checkJs": false` so existing `.js`/`.jsx` files continue to build uninterrupted.
2. Generate `src/types/database.ts` from Supabase and convert `src/lib/supabase.ts` plus domain helpers/PDF utilities to `.ts`.
3. Convert shared UI components (`Modal`, `Toast`, `Sidebar`, detail modals) and context providers to `.tsx`.
4. Convert each page in `src/pages/` to `.tsx` as it is refactored during Phase 2, then enable `"strict": true` once all files are migrated.

---

## 3. Production Roadmap

### Phase 1: Critical Fixes (Security, Broken Logic, Data Integrity)
*Goal: Eliminate data-corrupting bugs, security exposures, and broken navigation.*

1. **Secrets & Repo Hygiene**
   - **Files:** `.gitignore`, `.env.example` (new), `test_fetch.mjs`, `check_inventory.mjs`
   - Uncomment `.env` and `.env.*` in `.gitignore`, rotate exposed keys if committed to Git history, add `.env.example`, and remove or relocate ad-hoc debug scripts.
2. **Authentication & Supabase RLS Hardening**
   - **Files:** `supabase_schema.sql`, `supabase_update.sql`, `src/lib/supabase.js`, `src/App.jsx`, `src/pages/Login.jsx` (new), `src/contexts/AuthContext.jsx` (new)
   - Add Supabase Auth sign-in/session handling and enable strict RLS policies on all 13 tables, `brand-logos` storage bucket, and `finalize_invoice` RPC (`auth.uid() IS NOT NULL` / role-based policies).
3. **Fix Critical Business Logic & UI Bugs**
   - `src/pages/Dashboard.jsx`: Fix `/clients` → `/organizations`; add error UI instead of `return null`.
   - `src/pages/Catalog.jsx`: Replace `.maybeSingle()` inventory check with `.limit(1)`/aggregate check; preserve `reorder_level = 0` using `??`; recalculate EGP `base_price` on currency change.
   - `src/pages/Inventory.jsx`: Call `setEditingBatch(null)` on row **Receive Batch**; add `'Training'` to `TYPE_FILTERS`; validate `quantity > 0`.
   - `src/pages/Invoices.jsx`: Fix Draft `max_qty` calculation (`li.inventory?.quantity || 0`); fix stale `contacts` closure in `openEdit`; eliminate in-place state mutations in `updateLineQty` / `updateLinePrice`; confirm before finalizing.
   - `src/pages/Settings.jsx`: Key `stageEdits` updates/reordering/deletes by `s.id` instead of filtered index `i`; cascade stage renames to `leads.status` (or migrate `leads` to `stage_id` FK).
   - `src/pages/Organizations.jsx`: Change default `orgForm.type` from `'Laboratory'` to `'Private Laboratory'`.
   - `src/pages/SalesPipeline.jsx`: Separate state for quick Notes vs. Activity Log; check `error` before keeping optimistic drag-and-drop updates.
   - `src/pages/Alerts.jsx`: Fix chart tooltip formatter from `$` to `EGP`.
   - `src/index.css`: Add `@keyframes spin` for loading spinners.

### Phase 2: Completion & Refactoring (TypeScript Migration, Architecture, Missing Flows)
*Goal: Transition incrementally to TypeScript, consolidate duplicated logic, fix data-fetching patterns, and finish partial features.*

1. **Incremental TypeScript Setup**
   - **Files:** `package.json`, `tsconfig.json` (new), `src/types/database.ts` (new), `src/lib/supabase.ts`
   - Install `typescript`, configure `allowJs: true`, generate Supabase DB types, and type the Supabase client.
2. **Global Toast/Confirm Context & Shared UI Primitives**
   - **Files:** `src/App.jsx`, `src/components/Toast.jsx`, `src/components/Modal.jsx`, `src/components/Sidebar.jsx`, `src/components/ConfirmModal.tsx` (new)
   - Replace `addToast` prop drilling with `ToastContext` (using `crypto.randomUUID()` for IDs) and replace `window.confirm()` / `window.alert()` with `ConfirmModal`.
   - Add `Escape` key handling, `role="dialog"`, `aria-modal="true"`, and focus management to `Modal`.
   - Fix `Sidebar` active route highlighting (`NavLink` `end={item.path === '/'}`), remove unused `Dna` import, and extract its inline `<style>` block into CSS.
3. **Consolidate Duplicated Logic & Service Layer**
   - **Files:** `src/services/*` (new), `src/components/ProductFormModal.tsx` (new), `src/pages/Catalog.jsx`, `src/pages/ProductDetails.jsx`, `src/pages/OrganizationDetails.jsx`, `src/pages/Quotations.jsx`, `src/pages/Invoices.jsx`, `src/lib/generateInvoicePDF.js`, `src/lib/generateQuotePDF.js`
   - Extract shared `ProductFormModal` + `TAXONOMY` constant so `Catalog` and `ProductDetails` share FX fields and `inventory.reorder_level` sync; remove dead logo-fallback state/variables in `ProductDetails.jsx`.
   - Unify invoice and quote enrichment (`getEnrichedInvoice`, `getEnrichedQuote`) into shared service functions so PDFs triggered from `OrganizationDetails` include contact, address, and payment terms.
   - Extract shared `stampLetterheadPDF()` helper (loading the letterhead `PDFDocument` once per export; remove dead `LETTERHEAD_URL`).
   - Move quote/invoice edit line-item replacement into transactional Supabase RPCs and generate `quote_number` via DB sequences.
4. **Fix Data Fetching, Caching & Double-Submit Guards**
   - **Files:** `src/pages/Dashboard.jsx`, `src/pages/Inventory.jsx`, `src/pages/Catalog.jsx`, `src/pages/Quotations.jsx`, `src/pages/Organizations.jsx`, `src/pages/Settings.jsx`
   - Parallelize independent queries with `Promise.all`, add consistent `loading` / `error` / `submitting` states, debounce search inputs (or filter loaded datasets in memory), and add stale-request guards.
   - Optionally adopt `@tanstack/react-query` for caching shared `brands`, `contacts`, `products`, and `settings`.
5. **Complete Unfinished Features & Responsive Fixes**
   - `src/pages/Settings.jsx`: Complete the **Users** tab (user list/role management) or hide behind admin gating; batch `handleSyncCatalog` updates via RPC or single upsert.
   - `src/pages/SalesPipeline.jsx`: Filter linkable quotes/invoices by `activeLead.client_id`, wire **View** buttons to pass `{ state: { openQuote } }` / `{ state: { openInvoice } }` (clearing router state via `navigate(..., { replace: true, state: {} })`), add keyboard/mobile stage controls on cards, and make stats grid/Lead Detail modal responsive.
   - `src/pages/Quotations.jsx` & `src/pages/ProductDetails.jsx`: Add "Convert Accepted Quote to Draft Invoice" flow; make `ProductDetails.jsx` 2-column grid responsive on mobile.

### Phase 3: Production Hardening (Resilience, Performance, Testing, Tooling)
*Goal: Optimize bundle size, enforce linting/types, and verify critical flows with automated tests.*

1. **Error Boundaries & Route Code Splitting**
   - **Files:** `src/App.jsx`, `src/components/ErrorBoundary.tsx` (new)
   - Wrap routes in a top-level and per-route `ErrorBoundary` with a recovery fallback; lazy-load all page modules with `React.lazy` + `Suspense` to shrink the ~963 KB initial bundle.
2. **Asset & Documentation Cleanup**
   - **Files:** `public/`, `server/`, `docs/`, `README.md`, `DEVELOPER_GUIDE.md`
   - Remove unused `public/pdf.worker.min.mjs` (1.24 MB), `public/Letterhead.pdf`, `public/letterhead_base64.txt`, `public/favicon.svg`, and legacy `server/genomahub.db*`; update `README.md` and `DEVELOPER_GUIDE.md` to reflect the Supabase architecture.
3. **Linting, Formatting & Strict Type Checking**
   - **Files:** `package.json`, `eslint.config.js` (new), `.prettierrc` (new), `tsconfig.json`
   - Add ESLint (`eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`), Prettier, and `"typecheck"` / `"lint"` npm scripts; enable `"strict": true` in `tsconfig.json`.
4. **Automated Testing**
   - **Files:** `package.json`, `vitest.config.ts` (new), `src/**/__tests__/*` (new)
   - Add **Vitest** + **React Testing Library** covering:
     - FX price conversions (`USD`/`EUR` → `EGP`) and quotation line/discount calculations
     - Inventory batch validation (serial vs. lot uniqueness) and Draft invoice `max_qty` limits
     - Pipeline stage edit/reorder/delete state transitions
     - Modal accessibility (`Escape` closing, ARIA roles) and PDF generation smoke tests
