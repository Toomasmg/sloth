-- =====================================================================
-- Sloth · Chat del equipo — 0010: color y emoji del grupo
-- Correr en el SQL Editor DESPUÉS de 0001–0009. Es idempotente. Se aplica a mano.
--
-- Qué suma: teams.color y teams.emoji, compartidos por todos los miembros. Los cambia quien ya puede
-- editar el equipo (teams_update). Las versiones de Sloth que no los conocen los ignoran.
-- =====================================================================

alter table public.teams add column if not exists color text;
alter table public.teams add column if not exists emoji text;

alter table public.teams drop constraint if exists teams_color_hex;
alter table public.teams add constraint teams_color_hex check (color is null or color ~ '^#[0-9a-fA-F]{6}$');
alter table public.teams drop constraint if exists teams_emoji_corto;
alter table public.teams add constraint teams_emoji_corto check (emoji is null or (char_length(emoji) between 1 and 8 and emoji !~ '[[:cntrl:][:space:]]'));

-- La 0004 limita por columna lo que se puede actualizar.
grant update (color, emoji) on public.teams to authenticated;

create or replace function public.chat_schema_version() returns integer
language sql immutable security invoker set search_path = '' as $$ select 10 $$;
revoke execute on function public.chat_schema_version() from public;
grant execute on function public.chat_schema_version() to anon, authenticated;
