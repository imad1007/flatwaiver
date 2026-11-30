import { WaiverParticipantList } from "@/components/waiver-participant-list";
import Link from "next/link";
import { FileSignature } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getRequestTimeZone } from "@/lib/dashboard-kpis";
import { channelLabel, formatSignedAt, formatSignedAtFull, signatureHasMinor } from "@/lib/signature-format";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataLoadError } from "@/components/data-load-error";
import { SignatureExportButtons } from "@/components/signature-export-buttons";

const PAGE_SIZE = 50;

interface SearchParams {
  q?: string;
  email?: string;
  from?: string;
  to?: string;
  template?: string;
  flagged?: string;
  page?: string;
}

export default async function SignaturesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const email = params.email?.trim() ?? "";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const templateFilter = params.template ?? "";
  const flaggedOnly = params.flagged === "1";
  const page = Math.max(1, parseInt(params.page ?? "1", 10) || 1);

  const [supabase, timeZone] = await Promise.all([createClient(), getRequestTimeZone()]);

  const { data: templates, error: templatesError } = await supabase
    .from("waiver_templates")
    .select("id, name")
    .order("name");

  let query = supabase
    .from("signed_waivers")
    .select(
      "id, signer_name, signer_email, is_minor, flagged, signed_at, signing_channel, template_id, participants",
      { count: "exact" }
    )
    .order("signed_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (q) query = query.ilike("participant_search", `%${q}%`);
  if (email) query = query.ilike("signer_email", `%${email}%`);
  if (from) query = query.gte("signed_at", `${from}T00:00:00Z`);
  if (to) query = query.lte("signed_at", `${to}T23:59:59Z`);
  if (templateFilter) query = query.eq("template_id", templateFilter);
  if (flaggedOnly) query = query.eq("flagged", true);

  const { data: rows, count, error: signaturesError } = await query;
  const templateNames = new Map((templates ?? []).map((t) => [t.id, t.name]));
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  const exportQuery = new URLSearchParams();
  if (q) exportQuery.set("q", q);
  if (email) exportQuery.set("email", email);
  if (from) exportQuery.set("from", from);
  if (to) exportQuery.set("to", to);
  if (templateFilter) exportQuery.set("template", templateFilter);
  if (flaggedOnly) exportQuery.set("flagged", "1");

  const hasFilters = Boolean(q || email || from || to || templateFilter || flaggedOnly);

  if (signaturesError || templatesError) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Signatures</h1>
        <DataLoadError
          className="mt-6"
          retryHref="/signatures"
          title="We couldn't load your signatures"
          description="Your records are still safe. Try loading the list and waiver filters again."
        />
      </div>
    );
  }

  // Zero signatures ever (not just a filtered miss): a designed first-run
  // moment instead of an empty toolbar and table.
  if ((count ?? 0) === 0 && !hasFilters) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Signatures</h1>
        <EmptyState
          className="mt-8"
          icon={FileSignature}
          title="Signatures will appear here"
          description="The moment your first customer signs — from a link, QR code, or kiosk — the record lands here with its full evidence trail."
          action={
            <Button size="lg" render={<Link href="/waivers" />}>
              Get your signing link
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Signatures</h1>
        <div className="flex gap-2">
          <Link
            href="/signatures/renewals"
            className="rounded-md border border-input px-4 py-2 text-sm font-semibold hover:border-ring"
          >
            Renewals
          </Link>
          <SignatureExportButtons query={exportQuery.toString()} />
        </div>
      </div>

      {/* Filters */}
      <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">
            Signer name
          </span>
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search names…"
            className="rounded-md border border-input px-3 py-2 text-sm focus:border-ring focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">
            Signer email
          </span>
          <input
            type="search"
            inputMode="email"
            name="email"
            defaultValue={email}
            placeholder="Search emails…"
            autoComplete="off"
            className="rounded-md border border-input px-3 py-2 text-sm focus:border-ring focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">From</span>
          <input
            type="date"
            name="from"
            defaultValue={from}
            className="rounded-md border border-input px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">To</span>
          <input
            type="date"
            name="to"
            defaultValue={to}
            className="rounded-md border border-input px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Waiver</span>
          <select
            name="template"
            defaultValue={templateFilter}
            className="rounded-md border border-input px-3 py-2 text-sm"
          >
            <option value="">All waivers</option>
            {(templates ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 self-center pb-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            name="flagged"
            value="1"
            defaultChecked={flaggedOnly}
            className="size-4 accent-warning"
          />
          Flagged only
        </label>
        <button
          type="submit"
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Filter
        </button>
        {(q || email || from || to || templateFilter || flaggedOnly) && (
          <Link href="/signatures" className="text-sm text-muted-foreground underline">
            Clear
          </Link>
        )}
      </form>

      {/* Results */}
      <p className="mt-4 text-sm text-muted-foreground">
        {count ?? 0} signature{(count ?? 0) === 1 ? "" : "s"}
      </p>

      {/* Mobile results: keep the key evidence scannable without squeezing a
          six-column table into a phone viewport. */}
      <div className="mt-2 space-y-3 md:hidden">
        {(rows ?? []).length === 0 ? (
          <div className="rounded-xl border border-border px-4 py-10 text-center text-sm text-muted-foreground/70">
            No signatures match these filters.
          </div>
        ) : (
          (rows ?? []).map((s) => (
            <Link
              key={s.id}
              href={`/signatures/${s.id}`}
              className={`block rounded-xl border p-4 transition-colors hover:border-ring ${
                s.flagged
                  ? "border-amber-500/30 bg-amber-500/5"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{s.signer_name}</p>
                  <WaiverParticipantList participants={s.participants} />
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">
                    {s.signer_email ?? "No email provided"}
                  </p>
                </div>
                {s.flagged && (
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    Flagged
                  </span>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/60 pt-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Waiver</dt>
                  <dd className="mt-0.5 truncate font-medium">
                    {templateNames.get(s.template_id) ?? "Unknown waiver"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Signed</dt>
                  <dd className="mt-0.5 font-medium" title={formatSignedAtFull(s.signed_at, timeZone)}>
                    {formatSignedAt(s.signed_at, timeZone)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Channel</dt>
                  <dd className="mt-0.5"><Badge variant="secondary">{channelLabel(s.signing_channel)}</Badge></dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Participant</dt>
                  <dd className="mt-0.5 font-medium">
                    {signatureHasMinor(s) ? <MinorBadge /> : "Adult"}
                  </dd>
                </div>
              </dl>
            </Link>
          ))
        )}
      </div>

      <div className="mt-2 hidden overflow-hidden rounded-xl border border-border md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Signer</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Waiver</th>
              <th className="px-4 py-3 font-medium">Minor</th>
              <th className="px-4 py-3 font-medium">Channel</th>
              <th className="px-4 py-3 font-medium">Signed</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground/70">
                  No signatures match these filters.
                </td>
              </tr>
            ) : (
              (rows ?? []).map((s) => (
                <tr
                  key={s.id}
                  className={`border-b border-border/60 last:border-0 ${s.flagged ? "bg-amber-500/5" : ""}`}
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/signatures/${s.id}`}
                      className="inline-flex items-center gap-2 font-medium hover:underline"
                    >
                      {s.signer_name}
                        {s.participants?.length > 0 && <span className="text-xs text-muted-foreground">Primary signer</span>}
                      {s.flagged && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          Flagged
                        </span>
                      )}
                    </Link>
                    <WaiverParticipantList participants={s.participants} href={`/signatures/${s.id}`} />
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{s.signer_email ?? "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {templateNames.get(s.template_id) ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    {signatureHasMinor(s) ? <MinorBadge /> : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="secondary">{channelLabel(s.signing_channel)}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground" title={formatSignedAtFull(s.signed_at, timeZone)}>
                    {formatSignedAt(s.signed_at, timeZone)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          {page > 1 && (
            <Link
              href={buildPageHref(params, page - 1)}
              className="rounded-md border border-input px-3 py-1.5 hover:border-ring"
            >
              ← Previous
            </Link>
          )}
          <span className="text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          {page < totalPages && (
            <Link
              href={buildPageHref(params, page + 1)}
              className="rounded-md border border-input px-3 py-1.5 hover:border-ring"
            >
              Next →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function MinorBadge() {
  return (
    <span className="inline-flex rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
      Minor
    </span>
  );
}

function buildPageHref(params: SearchParams, page: number): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.email) qs.set("email", params.email);
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.template) qs.set("template", params.template);
  if (params.flagged === "1") qs.set("flagged", "1");
  qs.set("page", String(page));
  return `/signatures?${qs.toString()}`;
}
