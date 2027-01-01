begin;

create table public.staff_attendance_grid_imports (
  id uuid primary key,
  month date not null references public.staff_attendance_months(month),
  reviewed_revision uuid not null,
  requested_cells jsonb not null check (jsonb_typeof(requested_cells)='array'),
  cell_count integer not null check (cell_count between 0 and 1000),
  day_count integer not null check (day_count between 0 and 31),
  saved_at timestamptz not null default now()
);
alter table public.staff_attendance_grid_imports enable row level security;
revoke all on public.staff_attendance_grid_imports from public,anon,authenticated,service_role;

create function public.read_staff_attendance_grid(p_actor uuid,p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  thru date;
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_month is null or p_month not between '2000-01-01' and '2199-12-01'
    or extract(day from p_month)<>1 or p_month>today then
    raise exception 'Invalid grid month' using errcode='22023';
  end if;
  thru := least(today,(p_month+interval '1 month')::date-1);
  return jsonb_build_object('through',thru,
    'revision',coalesce((select revision from public.staff_attendance_months where month=p_month),'00000000-0000-0000-0000-000000000000'::uuid),
    'status',coalesce((select status from public.staff_attendance_months where month=p_month),'Open'),
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.full_name,'code',e.employee_code)
      order by e.employee_code,e.id) from public.employees e
      where e.status='Active' and (e.date_of_joining is null or e.date_of_joining<=thru)),'[]'),
    'latest',(select jsonb_build_object('cells',g.cell_count,'days',g.day_count,'at',g.saved_at)
      from public.staff_attendance_grid_imports g where g.month=p_month and g.cell_count>0
      order by g.saved_at desc,g.id limit 1)
  );
end $$;

create function public.staff_grid_input(p_month date,p_cells jsonb)
returns table(work_date date,employee_id uuid,status text)
language plpgsql stable set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_month is null or p_month not between '2000-01-01' and '2199-12-01' or
    extract(day from p_month)<>1 or p_month>today or jsonb_typeof(p_cells) is distinct from 'array' then
    raise exception 'Invalid grid month or cells' using errcode='22023';
  end if;
  if jsonb_array_length(p_cells) not between 1 and 1000 then
    raise exception 'Invalid number of cells' using errcode='22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_cells) x(work_date date,employee_id uuid,status text)
    where x.work_date is null or x.work_date<p_month or x.work_date>=p_month+interval '1 month' or x.work_date>today
      or x.employee_id is null or not coalesce(x.status in ('Present','Absent','Half day','Weekly off','Holiday'),false))
    or exists (select 1 from jsonb_to_recordset(p_cells) x(work_date date,employee_id uuid)
      group by x.work_date having count(*)>500 or count(*)<>count(distinct x.employee_id)) then
    raise exception 'Invalid or duplicate attendance cells' using errcode='22023';
  end if;
  return query select x.work_date,x.employee_id,x.status from jsonb_to_recordset(p_cells) x(work_date date,employee_id uuid,status text);
end $$;

create function public.staff_grid_rows(p_month date,p_cells jsonb)
returns table(work_date date,employee_id uuid,status text,previous text,problem text,clock_in text,clock_out text,remarks text)
language sql stable set search_path = '' as $$
  select x.work_date,x.employee_id,x.status,s.status,
    case
      when e.id is null or e.status<>'Active' or e.date_of_joining>x.work_date then 'employee'
      when exists (select 1 from public.attendance a where a.employee_id=x.employee_id and a.work_date=x.work_date)
        or exists (select 1 from public.leave_records r where r.employee_id=x.employee_id and r.status='Approved'
          and x.work_date between r.from_date and r.to_date) then 'legacy'
      when exists (select 1 from public.staff_leave_requests r where r.employee_id=x.employee_id and r.status='Approved'
        and x.work_date between r.from_date and r.to_date) then 'leave'
      when s.clock_in<>'' and x.status not in ('Present','Half day') then 'clocks'
    end,
    coalesce(s.clock_in,''),coalesce(s.clock_out,''),coalesce(s.remarks,'')
  from public.staff_grid_input(p_month,p_cells) x
  left join public.employees e on e.id=x.employee_id
  left join public.staff_attendance_entries s on s.work_date=x.work_date and s.employee_id=x.employee_id;
$$;

create function public.review_staff_attendance_grid(p_actor uuid,p_month date,p_revision uuid,p_cells jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare state public.staff_attendance_months;
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  select * into state from public.staff_attendance_months where month=p_month;
  if state.status in ('Approved','Locked') then raise exception 'Attendance month is closed' using errcode='P6001'; end if;
  if p_revision is distinct from coalesce(state.revision,'00000000-0000-0000-0000-000000000000'::uuid) then
    raise exception 'Grid review is stale' using errcode='40001';
  end if;
  return (select jsonb_agg(to_jsonb(r)-array['clock_in','clock_out','remarks'] order by r.work_date,r.employee_id)
    from public.staff_grid_rows(p_month,p_cells) r);
end $$;

create function public.save_staff_attendance_grid(p_actor uuid,p_month date,p_revision uuid,p_batch uuid,p_cells jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  state public.staff_attendance_months;
  receipt public.staff_attendance_grid_imports;
  dates date[];
  ids uuid[];
  grouped record;
  prepared jsonb;
  changed integer := 0;
  days_changed integer := 0;
  saved_for_day integer;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  if p_batch is null or p_revision is null then raise exception 'Invalid grid operation' using errcode='22023'; end if;
  select array_agg(distinct work_date order by work_date),array_agg(distinct employee_id)
    into dates,ids from public.staff_grid_input(p_month,p_cells);
  -- Same order as daily writes: day rows first, then employees, then the
  -- month. Acquire all dates in ascending order before working on any.
  insert into public.staff_attendance_days(work_date)
    select d from unnest(dates) d order by d on conflict do nothing;
  perform 1 from public.staff_attendance_days where work_date=any(dates) order by work_date for update;
  perform 1 from public.employees where id=any(ids) order by id for update;
  insert into public.staff_attendance_months(month) values (p_month) on conflict do nothing;
  select * into state from public.staff_attendance_months where month=p_month for update;
  select * into receipt from public.staff_attendance_grid_imports where id=p_batch;
  if found then
    if receipt.month<>p_month or receipt.reviewed_revision<>p_revision or receipt.requested_cells<>p_cells then
      raise exception 'Batch identifier already used' using errcode='40001';
    end if;
    return jsonb_build_object('cells',receipt.cell_count,'days',receipt.day_count);
  end if;
  if state.status<>'Open' then raise exception 'Attendance month is closed' using errcode='P6001'; end if;
  if state.revision<>p_revision then raise exception 'Grid review is stale' using errcode='40001'; end if;
  select jsonb_agg(to_jsonb(r)) into prepared from public.staff_grid_rows(p_month,p_cells) r;
  if exists (select 1 from jsonb_array_elements(prepared) x where x->>'problem' is not null) then
    raise exception 'Grid has blocked cells' using errcode='P7001';
  end if;
  for grouped in
    select (x->>'work_date')::date as day,
      jsonb_agg(x-array['work_date','previous','problem'] order by x->>'employee_id') as entries
    from jsonb_array_elements(prepared) x where (x->>'status') is distinct from (x->>'previous')
    group by 1 order by 1
  loop
    saved_for_day := public.save_staff_attendance(p_actor,grouped.day,
      (select revision from public.staff_attendance_days where work_date=grouped.day),
      gen_random_uuid(),'workbook',grouped.entries);
    if saved_for_day>0 then changed := changed+saved_for_day; days_changed := days_changed+1; end if;
  end loop;
  insert into public.staff_attendance_grid_imports(id,month,reviewed_revision,requested_cells,cell_count,day_count)
    values (p_batch,p_month,p_revision,p_cells,changed,days_changed);
  return jsonb_build_object('cells',changed,'days',days_changed);
end $$;

revoke all on function public.staff_grid_input(date,jsonb),public.staff_grid_rows(date,jsonb),
  public.read_staff_attendance_grid(uuid,date),public.review_staff_attendance_grid(uuid,date,uuid,jsonb),
  public.save_staff_attendance_grid(uuid,date,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.read_staff_attendance_grid(uuid,date),public.review_staff_attendance_grid(uuid,date,uuid,jsonb),
  public.save_staff_attendance_grid(uuid,date,uuid,uuid,jsonb) to service_role;
commit;
