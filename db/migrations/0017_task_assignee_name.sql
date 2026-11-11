-- QA/QC reads reports and task records but not the employee register, so a query that joins `employees` to show who did the
-- work silently drops their rows. The assignee's name is exposed through a narrow function instead (same pattern as task_assignee_user).
create function app.task_assignee_name(p_task uuid) returns text
  language sql stable security definer set search_path = public, pg_temp as $$
  select e.full_name from tasks t join employees e on e.id = t.assignee_id where t.id = p_task $$;
grant execute on function app.task_assignee_name(uuid) to app_user;
