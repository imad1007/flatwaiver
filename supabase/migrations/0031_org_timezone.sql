-- Business timezone: drives "today", daily chart buckets, export dates and the
-- local time printed on newly generated PDFs. Storage is unchanged: every
-- timestamp stays timestamptz (UTC instant); this only affects presentation
-- and day boundaries. Full IANA validity is enforced in the app with Intl;
-- the check below is a cheap shape guard, not a pg_timezone_names lookup.
alter table public.organizations
  add column timezone text not null default 'UTC'
    check (timezone ~ '^[A-Za-z0-9_+/-]{1,64}$'),
  -- True once an owner/admin picks a zone in Settings; auto-detect never
  -- overwrites a manual choice.
  add column timezone_set_manually boolean not null default false;
