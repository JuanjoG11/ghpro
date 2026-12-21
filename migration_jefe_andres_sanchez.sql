-- ============================================================
-- GH PRO — Agregar a ANDRES FERNANDO SANCHEZ VILLEGAS
-- como Supervisor Comercial para el portal de requisición
-- (mismos permisos que Diego Alejandro González y Bibiana Montoya)
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- ============================================================

do $$
begin
  if exists (
    select 1 from jefes_inmediatos
    where cedula = '1053766771' or nombre = 'ANDRES FERNANDO SANCHEZ VILLEGAS'
  ) then
    update jefes_inmediatos set
      nombre         = 'ANDRES FERNANDO SANCHEZ VILLEGAS',
      cedula         = '1053766771',
      cargo          = 'Supervisor Comercial',
      empresa        = 'TYM',
      proveedores    = 'ALPINA',
      sedes          = 'MANIZALES',
      cargos_a_cargo = array['Asesor Comercial', 'Supernumerario Comercial', 'Mercaderista'],
      num_cargos     = 3,
      activo         = true
    where cedula = '1053766771' or nombre = 'ANDRES FERNANDO SANCHEZ VILLEGAS';
  else
    insert into jefes_inmediatos (
      nombre,
      cedula,
      cargo,
      empresa,
      proveedores,
      sedes,
      cargos_a_cargo,
      num_cargos,
      pin,
      activo
    ) values (
      'ANDRES FERNANDO SANCHEZ VILLEGAS',
      '1053766771',
      'Supervisor Comercial',
      'TYM',
      'ALPINA',
      'MANIZALES',
      array['Asesor Comercial', 'Supernumerario Comercial', 'Mercaderista'],
      3,
      '1014',
      true
    );
  end if;
end $$;

-- Verificar resultado
select nombre, cedula, cargo, empresa, proveedores, sedes, cargos_a_cargo, activo
from jefes_inmediatos
where cedula = '1053766771';
