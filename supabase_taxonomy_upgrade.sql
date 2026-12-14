-- ========================================================
-- GENOMA CUSTOMIZABLE CATALOG TAXONOMY MIGRATION
-- ========================================================
-- Run this in your Supabase SQL Editor so custom Item Types
-- added in Settings -> Catalog can be saved to public.products.

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_item_type_check;
