-- ============================================================
-- GH PRO — Migración: Módulo de Entrevista de Retiro
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- ============================================================

create table if not exists entrevistas_retiro (
  id                            uuid primary key default gen_random_uuid(),
  token                         text unique not null default replace(gen_random_uuid()::text, '-', ''),
  trabajador_id                 uuid references trabajadores(id) on delete set null,
  telefono                      text,
  estado                        text not null default 'pendiente'
                                  check (estado in ('pendiente', 'respondida', 'no_autorizada')),
  fecha_envio                   timestamptz,
  fecha_respuesta               timestamptz,
  created_at                    timestamptz not null default now(),

  -- Sección 1. Autorización (Ley 1581 de 2012)
  autoriza_datos                boolean,

  -- Sección 2. Datos del retiro (arrastrados desde GH PRO)
  empresa                       text,
  nombre_completo               text not null,
  cedula                        text,
  cargo                         text,
  area                          text,
  sede                          text,
  jefe_inmediato                text,
  fecha_ingreso                 date,
  ultimo_dia_laborado           date,
  tipo_contrato                 text,
  forma_retiro                  text,

  -- Sección 3. Motivo del retiro
  motivo_principal              text,
  motivo_principal_otro         text,
  razon_palabras                text,
  que_hubiera_hecho_quedar      text,

  -- Sección 4. Experiencia en la empresa (16 ítems Likert)
  experiencia                   jsonb not null default '{}'::jsonb,

  -- Sección 5. Comentarios
  mas_gusto                     text,
  menos_gusto                   text,
  funciones_correspondieron     text,
  mejorar_jefe                  text,
  cambiaria_area_cargo          text,
  situacion_conflicto_acoso     text,
  celular_contacto_confidencial text,
  ofrece_nuevo_empleo           text,

  -- Sección 6. Recomendación
  recomendaria_empresa          text,
  volveria_trabajar             text,
  calificacion_general          integer check (calificacion_general between 1 and 5),
  agregar_algo_mas              text,

  -- Control interno Gestión Humana
  alerta_convivencia            boolean not null default false,
  revisada_gh                   boolean not null default false
);

create index if not exists idx_entrevistas_retiro_token
  on entrevistas_retiro (token);

create index if not exists idx_entrevistas_retiro_trabajador
  on entrevistas_retiro (trabajador_id);

create index if not exists idx_entrevistas_retiro_estado
  on entrevistas_retiro (estado, created_at desc);

-- Políticas RLS (acceso público controlado por token para responder desde el link,
-- y gestión completa desde GH PRO con la anon key, igual que las demás tablas de la app)
alter table entrevistas_retiro enable row level security;

drop policy if exists "entrevistas_retiro_select" on entrevistas_retiro;
create policy "entrevistas_retiro_select"
  on entrevistas_retiro for select
  using (true);

drop policy if exists "entrevistas_retiro_insert" on entrevistas_retiro;
create policy "entrevistas_retiro_insert"
  on entrevistas_retiro for insert
  with check (true);

drop policy if exists "entrevistas_retiro_update" on entrevistas_retiro;
create policy "entrevistas_retiro_update"
  on entrevistas_retiro for update
  using (true)
  with check (true);

drop policy if exists "entrevistas_retiro_delete" on entrevistas_retiro;
create policy "entrevistas_retiro_delete"
  on entrevistas_retiro for delete
  using (true);
