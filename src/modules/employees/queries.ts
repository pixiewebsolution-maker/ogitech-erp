import "server-only";
import { withUser } from "@/lib/db";

export type EmployeeRow = {
  id: string; employee_no: string; full_name: string; status: string; email: string | null; mobile: string | null;
  designation: string; department: string; branch: string; region_code: string; region_name: string;
  expired_certs: string; expiring_certs: string;
};

export type EmployeeFilters = { regionId?: string | null; q?: string; designationId?: string; status?: string; branchId?: string; page?: number };
export const PAGE_SIZE = 25;

export async function listEmployees(userId: string, f: EmployeeFilters) {
  return withUser(userId, async (tx) => {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
    if (f.regionId) add("e.region_id = ?", f.regionId);
    if (f.designationId) add("e.designation_id = ?", f.designationId);
    if (f.branchId) add("e.branch_id = ?", f.branchId);
    if (f.status) add("e.status = ?", f.status);
    if (f.q?.trim()) add("(e.full_name ilike ? or e.employee_no ilike ?)", `%${f.q.trim().replace(/[%_]/g, "")}%`);
    const w = where.length ? "where " + where.join(" and ") : "";
    const page = Math.max(1, f.page ?? 1);
    const warn = await tx.one<{ v: number }>(
      `select coalesce((select (value #>> '{}')::int from settings where key = 'alerts.certification_warning_days' and region_id is null), 60) as v`);
    const total = await tx.one<{ n: string }>(`select count(*)::text as n from employees e ${w}`, params);
    const rows = await tx.rows<EmployeeRow>(
      `select e.id, e.employee_no, e.full_name, e.status, e.email, e.mobile,
              d.name as designation, dep.name as department, b.name as branch, r.code as region_code, r.name as region_name,
              (select count(*) from employee_certifications c where c.employee_id = e.id and c.expires_on < current_date)::text as expired_certs,
              (select count(*) from employee_certifications c where c.employee_id = e.id
                  and c.expires_on >= current_date and c.expires_on <= current_date + ($${params.length + 1})::int)::text as expiring_certs
         from employees e
         join designations d on d.id = e.designation_id
         join departments dep on dep.id = e.department_id
         join branches b on b.id = e.branch_id
         join regions r on r.id = e.region_id
         ${w}
        order by r.sort_order, d.sort_order, e.full_name
        limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, [...params, warn!.v]);
    return { rows, total: Number(total!.n), page };
  });
}

export type HeadcountRow = { designation_id: string; designation: string; authorised: number; filled: number };

export async function headcount(userId: string, regionId: string): Promise<HeadcountRow[]> {
  return withUser(userId, (tx) => tx.rows<HeadcountRow>(
    `select d.id as designation_id, d.name as designation, rp.authorised_qty as authorised,
            (select count(*)::int from employees e where e.region_id = rp.region_id and e.designation_id = d.id
                and e.status in ('active','on_leave','suspended')) as filled
       from region_positions rp join designations d on d.id = rp.designation_id
      where rp.region_id = $1 order by d.sort_order`, [regionId]));
}

export type FormOptions = {
  designations: { id: string; name: string; department_id: string }[];
  departments: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  managers: { id: string; name: string }[];
};

export async function employeeFormOptions(userId: string, regionId: string, excludeId?: string): Promise<FormOptions> {
  return withUser(userId, async (tx) => ({
    designations: await tx.rows(`select id, name, department_id from designations order by sort_order`),
    departments: await tx.rows(`select id, name from departments order by sort_order`),
    branches: await tx.rows(`select id, name from branches where region_id = $1 and is_active order by name`, [regionId]),
    managers: await tx.rows(
      `select id, full_name || ' (' || employee_no || ')' as name from employees
        where region_id = $1 and status in ('active','on_leave') and ($2::uuid is null or id <> $2) order by full_name`,
      [regionId, excludeId ?? null]),
  }));
}

export type EmployeeDetail = {
  e: {
    id: string; employee_no: string; full_name: string; status: string; email: string | null; mobile: string | null;
    joining_date: string | null; qualifications: string | null; photo_file_id: string | null; is_sample: boolean;
    designation_id: string; department_id: string; branch_id: string; region_id: string; reporting_manager_id: string | null;
    user_id: string | null; designation: string; department: string; branch: string; region_code: string; region_name: string;
    manager_name: string | null; default_role_key: string; default_role_name: string;
  };
  certs: { id: string; cert_type: string; level: string | null; cert_number: string | null; issuer: string | null; issued_on: string | null; expires_on: string | null }[];
  skills: { id: string; skill: string; proficiency: string }[];
  docs: { id: string; doc_type: string; title: string; doc_number: string | null; expires_on: string | null; file_id: string; original_name: string; size_bytes: string }[];
  transfers: { id: string; from_region: string; to_region: string; effective_date: string; reason: string | null; by: string | null }[];
  attendance: { work_date: string; check_in: Date | null; check_out: Date | null; source: string }[];
  account: { is_active: boolean; email: string; must_change_password: boolean; two_factor: boolean; role_names: string[] } | null;
  warnDays: number;
};

export async function getEmployee(userId: string, id: string): Promise<EmployeeDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(userId, async (tx) => {
    const e = await tx.one<EmployeeDetail["e"]>(
      `select e.id, e.employee_no, e.full_name, e.status, e.email, e.mobile, e.joining_date::text, e.qualifications, e.photo_file_id,
              e.is_sample, e.designation_id, e.department_id, e.branch_id, e.region_id, e.reporting_manager_id, e.user_id,
              d.name as designation, dep.name as department, b.name as branch, r.code as region_code, r.name as region_name,
              m.full_name as manager_name, ro.key as default_role_key, ro.name as default_role_name
         from employees e
         join designations d on d.id = e.designation_id
         join departments dep on dep.id = e.department_id
         join branches b on b.id = e.branch_id
         join regions r on r.id = e.region_id
         join roles ro on ro.id = d.role_id
         left join employees m on m.id = e.reporting_manager_id
        where e.id = $1`, [id]);
    if (!e) return null;
    const warn = await tx.one<{ v: number }>(
      `select coalesce((select (value #>> '{}')::int from settings where key = 'alerts.certification_warning_days' and region_id is null), 60) as v`);
    const certs = await tx.rows<EmployeeDetail["certs"][number]>(
      `select id, cert_type, level, cert_number, issuer, issued_on::text, expires_on::text from employee_certifications
        where employee_id = $1 order by expires_on nulls last, cert_type`, [id]);
    const skills = await tx.rows<EmployeeDetail["skills"][number]>(`select id, skill, proficiency from employee_skills where employee_id = $1 order by skill`, [id]);
    const docs = await tx.rows<EmployeeDetail["docs"][number]>(
      `select d.id, d.doc_type, d.title, d.doc_number, d.expires_on::text, d.file_id, f.original_name, f.size_bytes::text
         from employee_documents d join files f on f.id = d.file_id where d.employee_id = $1 order by d.created_at desc`, [id]);
    const transfers = await tx.rows<EmployeeDetail["transfers"][number]>(
      `select t.id, fr.name as from_region, tr.name as to_region, t.effective_date::text, t.reason, p.full_name as by
         from employee_transfers t join regions fr on fr.id = t.from_region_id join regions tr on tr.id = t.to_region_id
         left join profiles p on p.user_id = t.performed_by where t.employee_id = $1 order by t.created_at desc`, [id]);
    const attendance = await tx.rows<EmployeeDetail["attendance"][number]>(
      `select work_date::text, check_in, check_out, source from attendance where employee_id = $1 order by work_date desc limit 10`, [id]);
    let account: EmployeeDetail["account"] = null;
    if (e.user_id) {
      account = (await tx.one<NonNullable<EmployeeDetail["account"]>>(
        `select p.is_active, u.email, p.must_change_password, coalesce(u."twoFactorEnabled", false) as two_factor,
                coalesce((select array_agg(r.name order by r.name) from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = p.user_id), '{}') as role_names
           from profiles p join "user" u on u.id = p.user_id where p.user_id = $1`, [e.user_id])) ?? null;
    }
    return { e, certs, skills, docs, transfers, attendance, account, warnDays: warn!.v };
  });
}
