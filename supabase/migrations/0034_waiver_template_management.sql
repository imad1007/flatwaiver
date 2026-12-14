-- Waiver list management: overview aggregate, safe delete, archive permissions.
--
-- Nothing here touches signed_waivers, imported_waivers or template_versions
-- rows, their triggers or their policies. Published versions stay immutable:
-- a template that was ever published (has any template_versions row) is never
-- deletable, so deleting never needs to remove a version.
--
-- Rollback:
--   drop function if exists public.delete_waiver_templates(uuid[]);
--   drop function if exists public.waiver_template_overview();
--   drop trigger if exists waiver_templates_guard_delete on public.waiver_templates;
--   drop function if exists public.guard_waiver_template_delete();
--   drop trigger if exists waiver_templates_guard_archive on public.waiver_templates;
--   drop function if exists public.guard_waiver_template_archive();
--   -- and recreate tpl_delete from 0015 (owner/admin/staff).

-- ── 1. Database-level delete rule ───────────────────────────────────────────
-- Raised for ANY delete path (app, RPC, SQL editor, service role). The FKs from
-- signed_waivers / imported_waivers / template_versions would also refuse, but
-- with a generic error; this gives a clear, stable one first.
create or replace function public.guard_waiver_template_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from signed_waivers s where s.template_id = old.id)
     or exists (select 1 from imported_waivers i where i.template_id = old.id) then
    raise exception 'Signed waivers can''t be deleted — they''re legal records. Archive it instead.'
      using errcode = 'FW001';
  end if;
  if exists (select 1 from template_versions v where v.template_id = old.id) then
    raise exception 'Published waivers keep their version history permanently. Archive it instead.'
      using errcode = 'FW002';
  end if;
  return old;
end
$$;

drop trigger if exists waiver_templates_guard_delete on public.waiver_templates;
create trigger waiver_templates_guard_delete
  before delete on public.waiver_templates
  for each row execute function public.guard_waiver_template_delete();

-- ── 2. Only owners/admins may delete (was owner/admin/staff in 0015) ────────
drop policy if exists tpl_delete on public.waiver_templates;
create policy tpl_delete on public.waiver_templates for delete
  using (
    org_id = auth_org_id()
    and exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.org_id = waiver_templates.org_id
        and p.role in ('owner', 'admin')
    )
  );

-- ── 3. Only owners/admins may archive or restore ─────────────────────────────
-- tpl_update must still allow staff (they edit drafts and publish), so the
-- archive boundary is enforced on the status transition itself. Service-role
-- writes (auth.uid() is null) are server code that has already checked roles.
create or replace function public.guard_waiver_template_archive()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (old.status = 'archived') is distinct from (new.status = 'archived')
     and auth.uid() is not null
     and not exists (
       select 1 from profiles p
       where p.id = auth.uid() and p.org_id = new.org_id and p.role in ('owner', 'admin')
     ) then
    raise exception 'Only owners and admins can archive or restore waivers.'
      using errcode = '42501';
  end if;
  return new;
end
$$;

drop trigger if exists waiver_templates_guard_archive on public.waiver_templates;
create trigger waiver_templates_guard_archive
  before update of status on public.waiver_templates
  for each row execute function public.guard_waiver_template_archive();

-- ── 4. List aggregate (one round trip, no N+1) ──────────────────────────────
-- SECURITY DEFINER because imported_waivers is readable by owners only, and
-- staff/admins still need correct counts. Every row is pinned to the caller's
-- organization via auth_org_id(); no content is returned, only counts.
-- Callers filter/sort/paginate on top with PostgREST (.ilike/.eq/.order/.range).
create or replace function public.waiver_template_overview()
returns table (
  id uuid,
  name text,
  slug text,
  status text,
  current_version_id uuid,
  current_version_number integer,
  group_signing_enabled boolean,
  version_count integer,
  signed_count integer,
  imported_count integer,
  last_signed_at timestamptz,
  deletable boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth_org_id() as org_id),
  sig as (
    select s.template_id, count(*)::int as n, max(s.signed_at) as last_at
    from signed_waivers s, me
    where s.org_id = me.org_id
    group by s.template_id
  ),
  imp as (
    select i.template_id, count(*)::int as n, max(i.original_signed_at) as last_at
    from imported_waivers i, me
    where i.org_id = me.org_id and i.template_id is not null
    group by i.template_id
  ),
  ver as (
    select v.template_id, count(*)::int as n
    from template_versions v
    join waiver_templates t on t.id = v.template_id, me
    where t.org_id = me.org_id
    group by v.template_id
  )
  select
    t.id, t.name, t.slug, t.status, t.current_version_id,
    cv.version_number, coalesce(cv.group_signing_enabled, false),
    coalesce(ver.n, 0),
    coalesce(sig.n, 0),
    coalesce(imp.n, 0),
    greatest(sig.last_at, imp.last_at),
    coalesce(sig.n, 0) = 0 and coalesce(imp.n, 0) = 0 and coalesce(ver.n, 0) = 0,
    t.created_at, t.updated_at
  from waiver_templates t
  cross join me
  left join template_versions cv on cv.id = t.current_version_id
  left join sig on sig.template_id = t.id
  left join imp on imp.template_id = t.id
  left join ver on ver.template_id = t.id
  where t.org_id = me.org_id
$$;

revoke all on function public.waiver_template_overview() from public, anon;
grant execute on function public.waiver_template_overview() to authenticated;

-- ── 5. Bulk/single delete in one transaction ────────────────────────────────
-- SECURITY INVOKER: the caller's RLS (tpl_select + owner/admin tpl_delete)
-- applies, and the guard trigger above is the single source of truth for
-- eligibility. Ineligible rows are reported as skipped, not raised, so one
-- signed waiver never blocks deleting the rest of a selection.
create or replace function public.delete_waiver_templates(p_ids uuid[])
returns table (template_id uuid, template_name text, outcome text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  r record;
  n integer;
begin
  if not exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.org_id = auth_org_id() and p.role in ('owner', 'admin')
  ) then
    raise exception 'Only owners and admins can delete waivers.' using errcode = '42501';
  end if;

  for r in
    select t.id, t.name from waiver_templates t
    where t.id = any(p_ids) and t.org_id = auth_org_id()
    order by t.id
    for update
  loop
    template_id := r.id;
    template_name := r.name;
    begin
      delete from waiver_templates t where t.id = r.id;
      get diagnostics n = row_count;
      outcome := case when n = 1 then 'deleted' else 'forbidden' end;
    exception
      when sqlstate 'FW001' then outcome := 'has_signatures';
      when sqlstate 'FW002' then outcome := 'has_versions';
      when foreign_key_violation then outcome := 'has_signatures';
    end;
    return next;
  end loop;
end
$$;

revoke all on function public.delete_waiver_templates(uuid[]) from public, anon;
grant execute on function public.delete_waiver_templates(uuid[]) to authenticated;
