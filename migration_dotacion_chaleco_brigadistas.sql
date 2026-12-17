-- ============================================================
-- GH PRO — Migración: Sección Brigadistas
--   · Nuevo tipo de prenda 'chaleco' (sección Brigadistas)
--   · Prenda UNISEX llamada "Chaleco" · tallas S M L XL
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- Idempotente: se puede ejecutar más de una vez sin duplicar.
-- ============================================================

-- ── 1. Ampliar el CHECK de tipo para incluir 'chaleco' ────────
ALTER TABLE dotacion_prendas
  DROP CONSTRAINT IF EXISTS dotacion_prendas_tipo_check;

ALTER TABLE dotacion_prendas
  ADD CONSTRAINT dotacion_prendas_tipo_check
  CHECK (tipo IN ('camisa','pantalon','chaqueta','calzado','epp','chaleco'));

-- ── 2. Ampliar el CHECK de genero para incluir 'unisex' ──────
--    El campo "genero" guarda 'unisex' en los registros de tipo 'chaleco'.
ALTER TABLE dotacion_prendas
  DROP CONSTRAINT IF EXISTS dotacion_prendas_genero_check;

ALTER TABLE dotacion_prendas
  ADD CONSTRAINT dotacion_prendas_genero_check
  CHECK (genero IN ('hombre','mujer','bodega','cuarto_frio','unisex'));

-- ── 3. Comentario de tabla ────────────────────────────────────
COMMENT ON TABLE dotacion_prendas IS
  'Inventario de prendas y EPP. tipo: camisa|pantalon|chaqueta|calzado|epp|chaleco. '
  'genero: hombre|mujer|bodega|cuarto_frio|unisex (bodega/cuarto_frio solo para epp; unisex solo para chaleco).';

-- ── 4. SEED: Chaleco Brigadista · unisex · tallas S M L XL ────
INSERT INTO dotacion_prendas (tipo, referencia, genero, talla, stock_min)
SELECT 'chaleco', 'Chaleco', 'unisex', t.talla, 2
FROM (VALUES ('S'), ('M'), ('L'), ('XL')) AS t(talla)
ON CONFLICT (tipo, referencia, genero, talla) DO NOTHING;

-- ── Verificación rápida ───────────────────────────────────────
SELECT tipo, referencia, genero, talla, stock, stock_min
FROM dotacion_prendas
WHERE tipo = 'chaleco'
ORDER BY referencia, talla;
