# Transfer worker

Use the approved dedicated QA organization with synthetic records only. The
worker needs the service role for restricted queue RPCs and private storage.
It bypasses RLS, so keep the key in the root-only secrets directory. Never
log signed URLs. The worker checks 5 GiB free on the Docker root filesystem
and 12 GiB on encrypted scratch before accepting work. The health check
monitors host space and recent API success. After reboot the scratch key is
lost. Stop and reprovision under operator supervision if the mount is absent.

From the VPS directory containing compose.yaml, define this Bash helper.

```bash
fw() {
  sudo env FW_UID="$(id -u flatwaiver)" FW_GID="$(id -g flatwaiver)" \
    FLATWAIVER_ACTIVATED="${FLATWAIVER_ACTIVATED:-no}" \
    docker compose -f compose.yaml --profile production "$@"
}
```

Create one job at a time through the owner UI. Independently verify that
the job belongs to the approved test owner and QA organization. Set QA_ORG
and QA_JOB to those UUIDs. Run only the following one-shot command.

```bash
fw run --rm --no-deps worker node scripts/data-transfer-worker.mjs --smoke "${QA_ORG:?}" "${QA_JOB:?}"
```

Check the UI for completion, download CSV, PDF ZIP and template JSON/ZIP,
compare counts and hashes, and verify anonymous raw storage access fails.
For imports review preview, confirm in the UI and run the same job again.
Check that scratch/jobs is empty and unrelated queue rows are unchanged.
The smoke path skips global recovery and cleanup. Never substitute --once.

## Production and shutdown

Only after approval, refresh the queue and confirm the cleanup set.
Startup immediately cleans expired transfers, recovers exhausted jobs
and claims the oldest eligible job. Run one replica.

```bash
FLATWAIVER_ACTIVATED=yes fw up -d --no-build worker
fw ps
```

To stop and roll back to the disabled state run `fw stop -t 90 worker`.
For immediate containment use `fw kill worker`. Check leases and leftover
scratch before retry. Keep the service stopped until the cause is resolved.
Do not undo committed imports or drop RPCs as part of an operational stop.
