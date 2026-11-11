import "server-only";
import { withUser } from "@/lib/db";

export type CrewMember = {
  id: string; crew_id: string; employee_id: string; name: string; designation: string; project_role: string; responsibility: string | null;
  from: string; to: string; overridden: boolean; override_reason: string | null; released: boolean;
};
export type Crew = { id: string; name: string; notes: string | null; members: CrewMember[] };

export async function projectCrews(userId: string, projectId: string): Promise<Crew[]> {
  return withUser(userId, async (tx) => {
    const crews = await tx.rows<{ id: string; name: string; notes: string | null }>(`select id, name, notes from crews where project_id = $1 order by created_at`, [projectId]);
    const members = await tx.rows<CrewMember>(
      `select m.id, m.crew_id, m.employee_id, e.full_name as name, d.name as designation, m.project_role, m.responsibility,
              lower(m.period)::text as "from", (upper(m.period) - 1)::text as "to", m.override_reason is not null as overridden, m.override_reason, m.released_at is not null as released
         from crew_members m join employees e on e.id = m.employee_id join designations d on d.id = e.designation_id
        where m.project_id = $1 order by (m.project_role = 'Team leader') desc, lower(m.period), e.full_name`, [projectId]);
    return crews.map((c) => ({ ...c, members: members.filter((m) => m.crew_id === c.id) }));
  });
}

export type TaskRow = {
  id: string; title: string; instructions: string | null; status: string; due_on: string | null; line_no: number | null; service_code: string | null;
  assignee_id: string; assignee: string; project_id: string; project_code: string; project_title: string; region_code: string;
  completion_note: string | null; has_checklist: boolean; accepted_at: Date | null; started_at: Date | null; completed_at: Date | null; site_location: string | null;
};

const TASK_SQL = `
  select t.id, t.title, t.instructions, t.status, t.due_on::text, t.line_no, ps.service_code, t.assignee_id, e.full_name as assignee,
         t.project_id, p.project_code, p.title as project_title, rg.code as region_code, t.completion_note, exists (select 1 from checklist_instances ci where ci.task_id = t.id) as has_checklist, t.accepted_at, t.started_at, t.completed_at, p.site_location
    from tasks t join employees e on e.id = t.assignee_id join projects p on p.id = t.project_id join regions rg on rg.id = t.region_id
    left join project_services ps on ps.project_id = t.project_id and ps.line_no = t.line_no`;

export async function projectTasks(userId: string, projectId: string) {
  return withUser(userId, (tx) => tx.rows<TaskRow>(`${TASK_SQL} where t.project_id = $1 order by (t.status in ('completed','cancelled')), t.due_on nulls last, t.created_at`, [projectId]));
}

export async function regionTasks(userId: string, regionId: string, limit = 50) {
  return withUser(userId, (tx) => tx.rows<TaskRow>(
    `${TASK_SQL} where t.region_id = $1 and t.status not in ('completed','cancelled') order by t.due_on nulls last, t.created_at limit ${limit}`, [regionId]));
}

/** Everything a signed-in employee has been given: current assignments and their tasks. */
export async function myWork(userId: string) {
  return withUser(userId, async (tx) => {
    const emp = await tx.one<{ id: string }>(`select id from employees where user_id = $1`, [userId]);
    if (!emp) return { assignments: [], tasks: [] as TaskRow[], hasEmployee: false };
    const assignments = await tx.rows<{ id: string; project_id: string; project_code: string; title: string; site_location: string | null; client_name: string | null; crew: string; project_role: string; responsibility: string | null; from: string; to: string; leader: string | null; status: string }>(
      `select m.id, p.id as project_id, p.project_code, p.title, p.site_location, null::text as client_name, c.name as crew, m.project_role, m.responsibility,
              lower(m.period)::text as "from", (upper(m.period) - 1)::text as "to", p.status,
              (select e.full_name from crew_members l join employees e on e.id = l.employee_id where l.crew_id = m.crew_id and l.project_role = 'Team leader' and l.released_at is null limit 1) as leader
         from crew_members m join crews c on c.id = m.crew_id join projects p on p.id = m.project_id
        where m.employee_id = $1 and m.released_at is null and upper(m.period) > app.today_riyadh() order by lower(m.period)`, [emp.id]);
    const tasks = await tx.rows<TaskRow>(`${TASK_SQL} where t.assignee_id = $1 order by (t.status in ('completed','cancelled')), t.due_on nulls last, t.created_at limit 60`, [emp.id]);
    return { assignments, tasks, hasEmployee: true };
  });
}

export type Candidate = { id: string; name: string; designation: string; busy_code: string | null; busy_from: string | null; busy_to: string | null; cert_issue: string | null };

/** Active people of the region, each with whether they are free for the window and any certificate that lapses inside it. */
export async function candidates(userId: string, regionId: string, from: string, to: string): Promise<Candidate[]> {
  return withUser(userId, (tx) => tx.rows<Candidate>(
    `select e.id, e.full_name as name, d.name as designation,
            b.project_code as busy_code, b.f as busy_from, b.t as busy_to,
            (select string_agg(c.cert_type || case when c.expires_on < $2::date then ' expired ' else ' expires ' end || to_char(c.expires_on, 'DD Mon YYYY'), '; ' order by c.expires_on)
               from employee_certifications c where c.employee_id = e.id and c.expires_on is not null and c.expires_on <= $3::date) as cert_issue
       from employees e join designations d on d.id = e.designation_id
       left join lateral (select p.project_code, lower(m.period)::text as f, (upper(m.period) - 1)::text as t
                            from crew_members m join projects p on p.id = m.project_id
                           where m.employee_id = e.id and m.released_at is null and m.period && daterange($2::date, $3::date, '[]') order by lower(m.period) limit 1) b on true
      where e.region_id = $1 and e.status = 'active' order by (b.project_code is not null), d.name, e.full_name`, [regionId, from, to]));
}

export type BoardRow = { id: string; name: string; designation: string; status: string; cells: ({ code: string; project_id: string; role: string } | null)[] };

/** People x days for the region: who is on which project, who is free, who is away. */
export async function availabilityBoard(userId: string, regionId: string, start: string, days: number) {
  return withUser(userId, async (tx) => {
    const people = await tx.rows<{ id: string; name: string; designation: string; status: string }>(
      `select e.id, e.full_name as name, d.name as designation, e.status from employees e join designations d on d.id = e.designation_id
        where e.region_id = $1 and e.status in ('active','on_leave','suspended') order by d.name, e.full_name`, [regionId]);
    const rows = await tx.rows<{ employee_id: string; project_id: string; code: string; role: string; f: string; t: string }>(
      `select m.employee_id, m.project_id, p.project_code as code, m.project_role as role, lower(m.period)::text as f, (upper(m.period) - 1)::text as t
         from crew_members m join projects p on p.id = m.project_id
        where m.region_id = $1 and m.released_at is null and m.period && daterange($2::date, ($2::date + $3::int), '[)')`, [regionId, start, days]);
    const dates = Array.from({ length: days }, (_, i) => new Date(Date.parse(start + "T00:00:00Z") + i * 86_400_000).toISOString().slice(0, 10));
    const board: BoardRow[] = people.map((p) => ({
      ...p,
      cells: dates.map((d) => { const m = rows.find((r) => r.employee_id === p.id && r.f <= d && d <= r.t); return m ? { code: m.code, project_id: m.project_id, role: m.role } : null; }),
    }));
    return { dates, board };
  });
}
