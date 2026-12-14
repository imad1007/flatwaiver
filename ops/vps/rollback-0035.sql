-- Production only. Both signatures were absent at preflight.
-- Before use, stop workers, compare pg_get_functiondef and ACLs to 0035,
-- and obtain explicit rollback approval. Apply as a new forward migration.
-- RESTRICT aborts on dependent objects. Never use CASCADE.
DO $rollback$
BEGIN
  DROP FUNCTION public.begin_data_cleanup(uuid) RESTRICT;
  DROP FUNCTION public.recover_data_jobs() RESTRICT;
END
$rollback$;
