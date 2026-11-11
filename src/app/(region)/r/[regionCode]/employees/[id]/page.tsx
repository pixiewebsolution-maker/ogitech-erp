import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/session";
import { getRegion, listRegionsWithBranches } from "@/lib/regions";
import { daysUntil, fmtDate, fmtDateTime, fmtTime } from "@/lib/format";
import { DataTable } from "@/components/ui/data-table";
import { ConfirmButton } from "@/components/ui/form";
import { LinkButton, PageHeader, Panel, StatusTag, type Tone } from "@/components/ui/primitives";
import { getEmployee } from "@/modules/employees/queries";
import { STATUS_LABEL, statusTone } from "@/modules/employees/schema";
import {
  addCertification, addSkill, createLogin, deleteCertification, deleteDocument, deleteSkill, resetPassword,
  setAccountActive, transferEmployee, uploadDocument,
} from "@/modules/employees/actions";
import {
  AddCertificationForm, AddSkillForm, CreateLoginForm, ResetPasswordForm, TransferForm, UploadDocumentForm,
} from "@/modules/employees/components/detail-forms";

export const metadata: Metadata = { title: "Employee" };
export const dynamic = "force-dynamic";

function expiry(date: string | null, warn: number): { tone: Tone; label: string } {
  const d = daysUntil(date);
  if (d === null) return { tone: "neutral", label: "No expiry" };
  if (d < 0) return { tone: "reject", label: `Expired ${-d} d ago` };
  if (d <= warn) return { tone: "restrict", label: `Expires in ${d} d` };
  return { tone: "ok", label: "Valid" };
}

const Item = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><dt className="label">{label}</dt><dd className="mt-0.5 text-sm text-ink">{children || <span className="text-ink-3">—</span>}</dd></div>
);

export default async function EmployeeDetailPage({ params }: { params: Promise<{ regionCode: string; id: string }> }) {
  const { regionCode, id } = await params;
  const ctx = await requireContext();
  const region = await getRegion(ctx.userId, regionCode);
  const d = await getEmployee(ctx.userId, id);
  // A manager of another region (or a plain employee viewing someone else) gets no row from RLS: 404.
  if (!region || !d || d.e.region_id !== region.id) notFound();
  const e = d.e;

  const canManage = ctx.can("employee.manage", region.id);
  const canDocs = ctx.can("employee.documents", region.id);
  const canTransfer = ctx.can("employee.transfer", null);
  const canAccounts = ctx.can("user.manage", null);
  const isSelf = e.user_id === ctx.userId;
  const regions = canTransfer ? await listRegionsWithBranches(ctx.userId) : [];

  return (
    <>
      <PageHeader
        title={e.full_name}
        description={`${e.designation} · ${e.department} · ${e.branch}, ${e.region_name}`}
        actions={<>
          <StatusTag tone={statusTone(e.status)}>{STATUS_LABEL[e.status as keyof typeof STATUS_LABEL]}</StatusTag>
          {canManage && <LinkButton href={`/r/${region.code}/employees/${e.id}/edit`}>Edit</LinkButton>}
          {ctx.can("employee.read", region.id) && <LinkButton variant="ghost" href={`/r/${region.code}/employees`}>All employees</LinkButton>}
        </>}
      />

      <div className="grid gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel>
            <div className="flex items-center gap-4">
              {e.photo_file_id
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`/api/files/${e.photo_file_id}`} alt={`Photograph of ${e.full_name}`} className="size-20 rounded-panel border border-line object-cover" />
                : <span aria-hidden className="grid size-20 place-items-center rounded-panel bg-rail font-display text-2xl font-semibold text-rail-ink">
                    {e.full_name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase()}
                  </span>}
              <div className="min-w-0">
                <p className="code text-lg text-ink">{e.employee_no}</p>
                {e.is_sample && <StatusTag tone="info">Demo record</StatusTag>}
              </div>
            </div>
            <dl className="mt-5 grid gap-4">
              <Item label="Email">{e.email}</Item>
              <Item label="Mobile">{e.mobile}</Item>
              <Item label="Joining date">{e.joining_date ? fmtDate(e.joining_date) : null}</Item>
              <Item label="Reporting manager">{e.manager_name}</Item>
              <Item label="Qualifications">{e.qualifications ? <span className="whitespace-pre-line">{e.qualifications}</span> : null}</Item>
            </dl>
          </Panel>

          {canAccounts && (
            <Panel title="Sign-in account">
              {d.account ? (
                <div className="space-y-4">
                  <dl className="grid gap-3">
                    <Item label="Email">{d.account.email}</Item>
                    <Item label="Role">{d.account.role_names.join(", ")}</Item>
                    <Item label="Status">
                      <span className="flex flex-wrap gap-1.5">
                        <StatusTag tone={d.account.is_active ? "ok" : "neutral"}>{d.account.is_active ? "Enabled" : "Disabled"}</StatusTag>
                        {d.account.must_change_password && <StatusTag tone="watch">Password change pending</StatusTag>}
                        <StatusTag tone={d.account.two_factor ? "ok" : "neutral"}>{d.account.two_factor ? "2FA on" : "2FA off"}</StatusTag>
                      </span>
                    </Item>
                  </dl>
                  <ResetPasswordForm action={resetPassword.bind(null, e.id)} />
                  {!isSelf && (
                    <ConfirmButton
                      variant={d.account.is_active ? "danger" : "secondary"}
                      label={d.account.is_active ? "Disable account" : "Enable account"}
                      title={d.account.is_active ? "Disable this account?" : "Enable this account?"}
                      message={d.account.is_active
                        ? `${e.full_name} will be signed out everywhere and will not be able to sign in until the account is enabled again.`
                        : `${e.full_name} will be able to sign in again.`}
                      confirmLabel={d.account.is_active ? "Disable account" : "Enable account"}
                      action={setAccountActive.bind(null, e.id, !d.account.is_active)} />
                  )}
                </div>
              ) : ["resigned", "terminated"].includes(e.status) ? (
                <p className="text-sm text-ink-2">This employee has left, so no sign-in account can be created.</p>
              ) : (
                <CreateLoginForm action={createLogin.bind(null, e.id)} defaultEmail={e.email} roleName={e.default_role_name} />
              )}
            </Panel>
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Certifications" description={`Expiry warning window: ${d.warnDays} days. Expired certificates block crew assignment (Phase 4).`} flush>
            <DataTable
              rows={d.certs}
              rowKey={(c) => c.id}
              empty={{ title: "No certifications recorded" }}
              columns={[
                { key: "t", header: "Certificate", cell: (c) => <span className="font-semibold">{c.cert_type}{c.level ? ` · ${c.level}` : ""}</span> },
                { key: "n", header: "Number", className: "text-ink-2", cell: (c) => c.cert_number ?? "—" },
                { key: "i", header: "Issuer", className: "text-ink-2", cell: (c) => c.issuer ?? "—" },
                { key: "x", header: "Expires", cell: (c) => (c.expires_on ? fmtDate(c.expires_on) : "—") },
                { key: "s", header: "Status", cell: (c) => { const x = expiry(c.expires_on, d.warnDays); return <StatusTag tone={x.tone}>{x.label}</StatusTag>; } },
                ...(canManage ? [{ key: "a", header: "", align: "right" as const, cell: (c: typeof d.certs[number]) => (
                  <ConfirmButton variant="secondary" label="Remove" title="Remove this certification?"
                    message={`${c.cert_type} will be removed from ${e.full_name}'s record.`} confirmLabel="Remove"
                    action={deleteCertification.bind(null, e.id, c.id)} />) }] : []),
              ]}
            />
            {canManage && <div className="border-t border-line p-5"><AddCertificationForm action={addCertification.bind(null, e.id)} /></div>}
          </Panel>

          <Panel title="Technical skills">
            {d.skills.length === 0 ? <p className="text-sm text-ink-2">No skills recorded.</p> : (
              <ul className="flex flex-wrap gap-2">
                {d.skills.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-control border border-line bg-sunken py-1 pl-3 pr-1.5 text-sm">
                    <span className="font-medium">{s.skill}</span>
                    <span className="text-[13px] capitalize text-ink-3">{s.proficiency}</span>
                    {canManage && (
                      <ConfirmButton variant="secondary" label="×" title="Remove this skill?" message={`${s.skill} will be removed.`}
                        confirmLabel="Remove" action={deleteSkill.bind(null, e.id, s.id)} />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canManage && <div className="mt-5 border-t border-line pt-5"><AddSkillForm action={addSkill.bind(null, e.id)} /></div>}
          </Panel>

          {(canDocs || isSelf) && (
            <Panel title="Documents" description="Private. Only HR staff of this region, the Super Admin and the employee can open these files." flush>
              <DataTable
                rows={d.docs}
                rowKey={(x) => x.id}
                empty={{ title: "No documents uploaded" }}
                columns={[
                  { key: "t", header: "Document", cell: (x) => (
                    <a href={`/api/files/${x.file_id}`} target="_blank" rel="noreferrer" className="font-semibold text-steel underline">{x.title}</a>) },
                  { key: "k", header: "Type", className: "text-ink-2", cell: (x) => x.doc_type },
                  { key: "n", header: "Number", className: "text-ink-2", cell: (x) => x.doc_number ?? "—" },
                  { key: "x", header: "Expires", cell: (x) => { if (!x.expires_on) return "—"; const s = expiry(x.expires_on, d.warnDays); return <StatusTag tone={s.tone}>{fmtDate(x.expires_on)}</StatusTag>; } },
                  ...(canDocs ? [{ key: "a", header: "", align: "right" as const, cell: (x: typeof d.docs[number]) => (
                    <ConfirmButton variant="secondary" label="Delete" title="Delete this document?"
                      message="The file is permanently deleted and cannot be recovered." confirmLabel="Delete"
                      action={deleteDocument.bind(null, e.id, x.id)} />) }] : []),
                ]}
              />
              {canDocs && <div className="border-t border-line p-5"><UploadDocumentForm action={uploadDocument.bind(null, e.id)} /></div>}
            </Panel>
          )}

          <Panel title="Recent attendance" flush>
            <DataTable
              rows={d.attendance}
              rowKey={(a) => a.work_date}
              empty={{ title: "No attendance recorded yet" }}
              columns={[
                { key: "d", header: "Date", cell: (a) => fmtDate(a.work_date) },
                { key: "i", header: "Check in", cell: (a) => fmtTime(a.check_in) },
                { key: "o", header: "Check out", cell: (a) => fmtTime(a.check_out) },
                { key: "s", header: "Source", cell: (a) => <span className="capitalize text-ink-2">{a.source}</span> },
              ]}
            />
          </Panel>

          <Panel title="Transfer history" flush>
            <DataTable
              rows={d.transfers}
              rowKey={(t) => t.id}
              empty={{ title: "Never transferred" }}
              columns={[
                { key: "d", header: "Effective", cell: (t) => fmtDate(t.effective_date) },
                { key: "f", header: "From", cell: (t) => t.from_region },
                { key: "t", header: "To", cell: (t) => t.to_region },
                { key: "r", header: "Reason", className: "text-ink-2", cell: (t) => t.reason ?? "—" },
                { key: "b", header: "By", className: "text-ink-2", cell: (t) => t.by ?? "—" },
              ]}
            />
          </Panel>

          {canTransfer && !["resigned", "terminated"].includes(e.status) && (
            <Panel title="Transfer to another region" description="Super Admin only. The move is recorded in the transfer history and the audit log.">
              <TransferForm action={transferEmployee.bind(null, e.id)} regions={regions} currentRegionId={e.region_id} />
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

void Link; void fmtDateTime;
