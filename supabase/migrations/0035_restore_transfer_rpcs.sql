-- Repair only absent signatures. Preserve already-installed functions on fresh databases.
DO $repair$
BEGIN
  IF to_regprocedure('public.recover_data_jobs()') IS NULL THEN
create function public.recover_data_jobs() returns void
language sql security definer set search_path = '' as $$
  update public.data_jobs set status='failed',error='Worker attempts exhausted or transfer expired. Retry an unexpired transfer to resume safely.',
    lease_token=null,leased_until=null
  where status in ('queued','ready','processing') and (leased_until is null or leased_until < now())
    and (attempts >= 5 or expires_at <= now());
$$;
revoke all on function public.recover_data_jobs() from public,anon,authenticated;
grant execute on function public.recover_data_jobs() to service_role;


  END IF;
  IF to_regprocedure('public.begin_data_cleanup(uuid)') IS NULL THEN
-- Fence database commits before deleting expired artifacts. Never clean an
-- actively leased transfer, even if a worker has not yet noticed its expiry.
create function public.begin_data_cleanup(p_job uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.data_jobs set status='expired',lease_token=null,leased_until=null
    where id=p_job and expires_at < now()-interval '2 hours'
      and (leased_until is null or leased_until < now())
      and output_path is distinct from 'cleaned';
  return found;
end;
$$;
revoke all on function public.begin_data_cleanup(uuid) from public,anon,authenticated;
grant execute on function public.begin_data_cleanup(uuid) to service_role;

  END IF;
END
$repair$;
