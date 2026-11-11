import type { Metadata } from "next";
import { requireRole } from "@/lib/session";
import { withUser } from "@/lib/db";
import { Alert, PageHeader } from "@/components/ui/primitives";
import { RoleMatrix } from "@/modules/admin/components/admin-forms";
import { setRolePermission } from "@/modules/admin/actions";

export const metadata: Metadata = { title: "Roles & permissions" };
export const dynamic = "force-dynamic";

export default async function RolesPage() {
  const ctx = await requireRole(["super_admin"]);
  const { roles, perms, granted } = await withUser(ctx.userId, async (tx) => ({
    roles: await tx.rows<{ key: string; name: string }>(
      `select key, name from roles order by case key when 'super_admin' then 0 when 'accounts_manager' then 1 when 'accounts_officer' then 2 else 3 end, name`),
    perms: await tx.rows<{ key: string; module: string; description: string }>(`select key, module, description from permissions order by module, key`),
    granted: await tx.rows<{ role: string; perm: string }>(
      `select r.key as role, p.key as perm from role_permissions rp join roles r on r.id = rp.role_id join permissions p on p.id = rp.permission_id`),
  }));
  const modules = [...new Set(perms.map((p) => p.module))].map((m) => ({ module: m, perms: perms.filter((p) => p.module === m) }));

  return (
    <>
      <PageHeader title="Roles & permissions" description="What each role may do. A permission applies inside the user's own region unless the role is global. Changes take effect on the user's next page load." />
      <div className="mb-4">
        <Alert tone="info" title="Region isolation does not depend on this screen">
          Even with a permission ticked, a regional role can never see or change another region&apos;s data. That boundary is enforced in the database.
        </Alert>
      </div>
      <RoleMatrix roles={roles} modules={modules} granted={granted.map((g) => `${g.role}:${g.perm}`)}
        save={setRolePermission} canEdit={ctx.can("role.manage", null)} />
    </>
  );
}
