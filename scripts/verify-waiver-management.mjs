// Database contract for waiver list management (migration 0034): the delete
// guard, owner/admin-only delete and archive, the bulk delete RPC and the
// overview aggregate. Runs locally against PGlite with RLS on, acting as the
// `authenticated` role; never touches a real database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { testDatabase } from "./lib/data-transfer-test-db.mjs";

const fixture = await testDatabase();
const { pg } = fixture;
try {
  await pg.exec(`
    alter table waiver_templates add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now();
    alter table template_versions add column group_signing_enabled boolean not null default false;
    alter table template_versions add constraint tv_tpl foreign key (template_id) references waiver_templates(id) on delete restrict;
    alter table signed_waivers add constraint sw_tpl foreign key (template_id) references waiver_templates(id);
    create or replace function auth_org_id() returns uuid language sql stable as $$ select org_id from profiles where id = auth.uid() $$;
    alter table waiver_templates enable row level security;
    alter table signed_waivers enable row level security;
    alter table template_versions enable row level security;
    create policy tpl_select on waiver_templates for select using (org_id = auth_org_id());
    create policy tpl_update on waiver_templates for update using (org_id = auth_org_id()) with check (org_id = auth_org_id());
    create policy sig_select on signed_waivers for select using (org_id = auth_org_id());
    create policy ver_select on template_versions for select using (exists (select 1 from waiver_templates t where t.id = template_id and t.org_id = auth_org_id()));
    grant select, update, delete on waiver_templates to authenticated;
    grant select on signed_waivers, template_versions, organizations to authenticated;
  `);
  await pg.exec(await readFile("supabase/migrations/0034_waiver_template_management.sql", "utf8"));

  const orgA = randomUUID(), orgB = randomUUID();
  const owner = randomUUID(), admin = randomUUID(), staff = randomUUID(), ownerB = randomUUID();
  await pg.query("insert into organizations values ($1,'A'),($2,'B')", [orgA, orgB]);
  await pg.query(
    "insert into profiles values ($1,$5,'owner','o@a.test'),($2,$5,'admin','a@a.test'),($3,$5,'staff','s@a.test'),($4,$6,'owner','o@b.test')",
    [owner, admin, staff, ownerB, orgA, orgB],
  );
  const tpl = async (org, name, status = "draft") => {
    const id = randomUUID();
    await pg.query("insert into waiver_templates(id,org_id,name,slug,status) values ($1,$2,$3,$4,$5)", [id, org, name, id, status]);
    return id;
  };
  const publish = async (id, n = 1) => {
    const v = randomUUID();
    await pg.query("insert into template_versions(id,template_id,version_number,body,fields,consent_text,minor_mode) values ($1,$2,$3,'[]','[]','c','allowed')", [v, id, n]);
    await pg.query("update waiver_templates set status='published', current_version_id=$1 where id=$2", [v, id]);
    return v;
  };
  const sign = async (org, id, v, at = "2026-12-01") =>
    pg.query("insert into signed_waivers(id,org_id,template_id,template_version_id,signer_name,signed_at) values ($1,$2,$3,$4,'X',$5)", [randomUUID(), org, id, v, at]);

  const draft1 = await tpl(orgA, "test waiver");
  const draft2 = await tpl(orgA, "test waiver");
  const publishedUnsigned = await tpl(orgA, "Published unsigned");
  await publish(publishedUnsigned);
  const signed = await tpl(orgA, "Imad Hamdouch");
  const sv1 = await publish(signed, 1);
  await sign(orgA, signed, sv1, "2026-11-01T12:00:00Z");
  const sv2 = randomUUID();
  await pg.query("insert into template_versions(id,template_id,version_number,body,fields,consent_text,minor_mode) values ($1,$2,2,'[]','[]','c','allowed')", [sv2, signed]);
  await pg.query("update waiver_templates set current_version_id=$1 where id=$2", [sv2, signed]);
  await sign(orgA, signed, sv2, "2026-12-05T12:00:00Z");
  const importedOnly = await tpl(orgA, "Imported only");
  const job = randomUUID();
  await pg.query("insert into data_jobs(id,org_id,user_id,direction,format,status) values ($1,$2,$3,'import','csv','completed')", [job, orgA, owner]);
  await pg.query("insert into imported_waivers(id,org_id,import_job_id,imported_by,source_provider,dedupe_key,template_id,original_signed_at) values ($1,$2,$3,$4,'x','k',$5,'2026-10-01')", [randomUUID(), orgA, job, owner, importedOnly]);
  const otherOrgDraft = await tpl(orgB, "B draft");

  const as = async (uid, fn) => {
    await pg.exec(`set test.uid = '${uid}'; set role authenticated;`);
    try { return await fn(); } finally { await pg.exec("reset role; set test.uid = '';"); }
  };

  // Overview: counts, last signed, deletability, org isolation.
  const rows = await as(staff, async () => (await pg.query("select * from waiver_template_overview()")).rows);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(rows.length, 5, "only the caller's org");
  assert.equal(byId[otherOrgDraft], undefined);
  assert.equal(byId[signed].signed_count, 2);
  assert.equal(byId[signed].version_count, 2);
  assert.equal(byId[signed].current_version_number, 2);
  assert.equal(new Date(byId[signed].last_signed_at).toISOString().slice(0, 10), "2026-12-05");
  assert.equal(byId[signed].deletable, false);
  assert.equal(byId[importedOnly].imported_count, 1, "staff see imported counts despite owner-only RLS");
  assert.equal(byId[importedOnly].deletable, false);
  assert.equal(byId[publishedUnsigned].deletable, false, "published history is immutable");
  assert.equal(byId[draft1].deletable, true);
  assert.equal(byId[draft1].signed_count, 0);

  // Staff cannot delete or archive (DB-enforced, not just UI).
  await as(staff, async () => {
    await assert.rejects(pg.query("select * from delete_waiver_templates($1)", [[draft1]]), /Only owners and admins can delete/);
    const direct = await pg.query("delete from waiver_templates where id=$1", [draft1]);
    assert.equal(direct.affectedRows, 0, "RLS hides the row from a staff delete");
    await assert.rejects(pg.query("update waiver_templates set status='archived' where id=$1", [publishedUnsigned]), /Only owners and admins can archive/);
    await pg.query("update waiver_templates set name='renamed' where id=$1", [draft2]);
  });

  // Direct SQL delete of a signed waiver as owner fails with the clear error.
  await as(owner, async () => {
    await assert.rejects(pg.query("delete from waiver_templates where id=$1", [signed]), /Signed waivers can't be deleted/);
    await assert.rejects(pg.query("delete from waiver_templates where id=$1", [importedOnly]), /Signed waivers can't be deleted/);
    await assert.rejects(pg.query("delete from waiver_templates where id=$1", [publishedUnsigned]), /version history permanently/);
  });
  // Even the service role (no auth.uid) cannot delete signed records.
  await assert.rejects(pg.query("delete from waiver_templates where id=$1", [signed]), /Signed waivers can't be deleted/);

  // Bulk delete: 2 unsigned drafts + 1 signed + 1 other-org id → 2 deleted, 1 skipped, other org untouched.
  const result = await as(admin, async () =>
    (await pg.query("select * from delete_waiver_templates($1)", [[draft1, draft2, signed, otherOrgDraft]])).rows);
  const outcome = Object.fromEntries(result.map((r) => [r.template_id, r.outcome]));
  assert.deepEqual(outcome, { [draft1]: "deleted", [draft2]: "deleted", [signed]: "has_signatures" });
  const left = (await pg.query("select id from waiver_templates")).rows.map((r) => r.id);
  assert.ok(!left.includes(draft1) && !left.includes(draft2));
  assert.ok(left.includes(signed) && left.includes(otherOrgDraft));
  assert.equal((await pg.query("select count(*)::int n from signed_waivers")).rows[0].n, 2, "signatures untouched");
  assert.equal((await pg.query("select count(*)::int n from template_versions where template_id=$1", [signed])).rows[0].n, 2, "versions untouched");

  // Owner archive → restore works; signatures still point at their versions.
  await as(owner, async () => {
    await pg.query("update waiver_templates set status='archived' where id=$1", [signed]);
    await pg.query("update waiver_templates set status='published' where id=$1", [signed]);
  });
  const pins = (await pg.query("select template_version_id from signed_waivers order by signed_at")).rows.map((r) => r.template_version_id);
  assert.deepEqual(pins, [sv1, sv2]);

  console.log("PASS: overview aggregate (counts, last signed, org isolation, imported counts for staff), delete guard (signed/imported/published history, incl. service role), owner/admin-only delete + archive, bulk delete skips signed and other orgs, signatures/versions untouched.");
} finally {
  await fixture.close();
}
