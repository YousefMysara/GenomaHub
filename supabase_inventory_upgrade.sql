-- ========================================================
-- GENOMA INVENTORY LIFECYCLE & AUDIT UPGRADE MIGRATION
-- ========================================================
-- Optional (gracefully handled by the app even before running):
-- Adds landed cost / PO / supplier fields, instrument calibration & loan tracking,
-- and a full inventory_movements audit ledger table.

-- 1. Extend public.inventory with optional lifecycle & procurement columns
ALTER TABLE public.inventory
  ADD COLUMN IF NOT EXISTS cost_price numeric,
  ADD COLUMN IF NOT EXISTS supplier text,
  ADD COLUMN IF NOT EXISTS po_number text,
  ADD COLUMN IF NOT EXISTS next_calibration_date date,
  ADD COLUMN IF NOT EXISTS loaned_to_client uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS loan_return_date date;

-- 2. Create Inventory Movements Audit Ledger
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  inventory_id uuid REFERENCES public.inventory(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type text NOT NULL,
  quantity_delta integer NOT NULL DEFAULT 0,
  previous_qty integer,
  new_qty integer,
  from_location text,
  to_location text,
  reason text,
  reference_number text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT inventory_movements_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_id
  ON public.inventory_movements (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_inventory_id
  ON public.inventory_movements (inventory_id, created_at DESC);

ALTER TABLE public.inventory_movements DISABLE ROW LEVEL SECURITY;
