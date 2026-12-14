# Transfer worker

The VPS runs one worker container that processes every customer import and
export. It holds the service role for the queue RPCs and private storage, so
it bypasses RLS: keep the key only in `/opt/flatwaiver/secrets/service_role`
(root:flatwaiver 0440). Never log signed URLs or put the key on a command line.

Safety checks before every claim: at least 5 GiB free on the Docker root
filesystem, a verified encrypted `flatwaiver-scratch` ext4 mount with 12 GiB
free, and scratch owned by the service UID with mode 0700. The activated worker
deletes orphaned scratch entries left by a crashed attempt; the job itself is
retried from its expired database lease (at most 5 attempts).

From the VPS directory containing compose.yaml, define this Bash helper.

```bash
fw() {
  sudo env FW_UID="$(id -u flatwaiver)" FW_GID="$(id -g flatwaiver)" \
    FLATWAIVER_ACTIVATED="${FLATWAIVER_ACTIVATED:-no}" \
    docker compose -f compose.yaml --profile production "$@"
}
```

## Restricted QA (smoke) runs

Use the dedicated QA organization with synthetic records only. Create one job
through the owner UI, verify it belongs to the QA owner and organization, set
QA_ORG and QA_JOB, and run only this one-shot command:

```bash
fw run --rm --no-deps worker node scripts/data-transfer-worker.mjs --smoke "${QA_ORG:?}" "${QA_JOB:?}"
```

The smoke path claims only that job, skips global recovery and cleanup, and
never deletes scratch files. Never substitute --once. Do not run a smoke job
while the production worker is up: production clears scratch between jobs.

## Production

```bash
FLATWAIVER_ACTIVATED=yes fw up -d --no-build worker
fw ps        # wait for (healthy)
```

Startup cleans expired transfers, fails exhausted or expired queued jobs, then
claims the oldest eligible job. Run exactly one replica.

Availability:

- `restart: unless-stopped` restarts the worker after a crash, OOM kill or
  reboot. A worker stopped with `fw stop` stays stopped, including across
  reboots, until started again.
- `flatwaiver-scratch.service` (installed from scratch-boot.sh) re-keys and
  reformats the reserved scratch image before Docker starts. If it fails the
  bind mount is missing, the worker cannot start, and the monitor alerts.
- The container health check fails when no Supabase request has succeeded for
  3 minutes or host free space falls under 5 GiB. Docker reports it; it does
  not restart the container.

Monitoring: `GET https://www.flatwaiver.com/api/health/transfers` returns
`{"status":"ok"}` (200) or `stalled`/`unknown` (503) when a job the worker
could claim has waited over 30 minutes. The scheduled GitHub workflow
"Transfer worker health" probes it twice an hour; GitHub emails the owner when
a run fails. Response:

```bash
fw ps; sudo docker logs --tail 50 flatwaiver-worker-1
df -h / ; findmnt /opt/flatwaiver/scratch; systemctl status flatwaiver-scratch
```

## Emergency shutdown

Graceful (finishes the current request, the job retries later from its lease):

```bash
fw stop -t 90 worker
```

Immediate containment (suspected compromise or runaway disk use):

```bash
fw kill worker
```

To also cut database access, rotate the Supabase service role key in the
dashboard; the Vercel app must then be given the new key. Stopped workers stay
stopped across reboots. Customers see jobs remain queued; nothing is lost.

## Rollback

- Worker code: set `image:` in compose.yaml back to the previous tag (kept on
  the host; list with `sudo docker images flatwaiver-transfer`), then
  `FLATWAIVER_ACTIVATED=yes fw up -d --no-build worker`.
- Disable processing entirely: `fw stop -t 90 worker`. The app keeps accepting
  jobs as queued; downloads of completed exports keep working.
- Never undo committed imports, drop the transfer RPCs or delete storage
  objects as part of an operational rollback. rollback-0035.sql exists for a
  separately reviewed schema rollback only.
- Before restarting after an incident, check `fw ps`, free space and leftover
  leases (`data_jobs` rows with `leased_until` in the future).
