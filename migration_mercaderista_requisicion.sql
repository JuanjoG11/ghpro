-- ============================================================
-- GH PRO — Agregar cargo 'Mercaderista' a cargos_maestros y
-- a los permisos de requisición de Supervisores y Coordinadores Comerciales
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- ============================================================

-- 1. Asegurar 'Mercaderista' en cargos_maestros (para portal con TODOS y contratación interna)
INSERT INTO cargos_maestros (nombre, area, activo)
SELECT 'Mercaderista', 'Comercial', true
WHERE NOT EXISTS (
  SELECT 1 FROM cargos_maestros WHERE lower(trim(nombre)) = 'mercaderista'
);

-- 2. Agregar 'Mercaderista' a cargos_a_cargo de Supervisores Comerciales y Coordinadores Comerciales
UPDATE jefes_inmediatos
SET
  cargos_a_cargo = array_append(COALESCE(cargos_a_cargo, ARRAY[]::text[]), 'Mercaderista'),
  num_cargos     = COALESCE(array_length(cargos_a_cargo, 1), 0) + 1
WHERE cargo IN ('Supervisor Comercial', 'Coordinador Comercial')
  AND NOT ('Mercaderista' = ANY(COALESCE(cargos_a_cargo, ARRAY[]::text[])))
  AND NOT ('TODOS' = ANY(COALESCE(cargos_a_cargo, ARRAY[]::text[])));

-- 3. Verificar resultado
SELECT nombre, area, activo
FROM cargos_maestros
WHERE lower(trim(nombre)) = 'mercaderista';

SELECT nombre, cargo, empresa, cargos_a_cargo, num_cargos
FROM jefes_inmediatos
WHERE cargo IN ('Supervisor Comercial', 'Coordinador Comercial')
ORDER BY cargo, nombre;
