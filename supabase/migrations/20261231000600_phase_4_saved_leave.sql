begin;

create table public.staff_leave_credits (
  id uuid primary key,
  employee_id uuid not null references public.employees(id),
  code text not null check (code in ('CL','SL','EL')),
  effective_on date not null check (effective_on between '2000-01-01' and '2199-12-31'),
  days numeric not null check (days > 0 and days <= 366 and mod(days*2,1)=0),
  reason text not null check (length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index staff_leave_credits_employee_date on public.staff_leave_credits(employee_id,effective_on);
create table public.staff_leave_requests (
  id uuid primary key,
  employee_id uuid not null references public.employees(id),
  code text not null check (code in ('CL','SL','EL')),
  from_date date not null check (from_date between '2000-01-01' and '2199-12-31'),
  to_date date not null check (to_date >= from_date and to_date < make_date(extract(year from from_date)::int+1,1,1)),
  reason text not null check (length(trim(reason)) between 1 and 500),
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected','Cancelled')),
  created_at timestamptz not null default now()
);
create index staff_leave_requests_employee_date on public.staff_leave_requests(employee_id,from_date);
create table public.staff_leave_decisions (
  request_id uuid not null references public.staff_leave_requests(id),
  status text not null check (status in ('Approved','Rejected','Cancelled')),
  decided_at timestamptz not null default now(),
  primary key (request_id,status)
);
alter table public.staff_leave_credits enable row level security;
alter table public.staff_leave_requests enable row level security;
alter table public.staff_leave_decisions enable row level security;
revoke all on public.staff_leave_credits,public.staff_leave_requests,public.staff_leave_decisions
  from public,anon,authenticated,service_role;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed','leave_credit_added','leave_request_created','leave_request_decided'
));

-- Leave from the original schema is not silently ignored or converted.
create function public.staff_leave_has_legacy(p_employee uuid,p_year integer) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.leave_balances where employee_id=p_employee and year=p_year)
    or exists (select 1 from public.leave_records where employee_id=p_employee
      and from_date < make_date(p_year+1,1,1) and to_date >= make_date(p_year,1,1));
$$;
revoke all on function public.staff_leave_has_legacy(uuid,integer) from public,anon,authenticated,service_role;

create function public.read_staff_leave(p_actor uuid,p_employee uuid,p_year integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare first_day date; next_year date;
begin
  if not exists (select 1 from public.app_users where id=p_actor and role='hr' and is_active) then
    raise exception 'HR membership required' using errcode='42501';
  end if;
  if p_year is null or p_year not between 2000 and 2199 then
    raise exception 'Invalid leave year' using errcode='22023';
  end if;
  first_day := make_date(p_year,1,1); next_year := make_date(p_year+1,1,1);
  return jsonb_build_object(
    'employees', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.full_name,'code',e.employee_code,'status',e.status)
      order by e.full_name,e.employee_code,e.id) from public.employees e where e.status in ('Active','Left')), '[]'),
    'legacy', public.staff_leave_has_legacy(p_employee,p_year),
    'credits', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'code',c.code,'effective_on',c.effective_on,'days',c.days,'reason',c.reason)
      order by c.effective_on desc,c.created_at desc,c.id) from public.staff_leave_credits c
      where c.employee_id=p_employee and c.effective_on>=first_day and c.effective_on<next_year), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'from_date',r.from_date,
      'to_date',r.to_date,'days',r.to_date-r.from_date+1,'reason',r.reason,'status',r.status,
      'decisions',coalesce((select jsonb_agg(jsonb_build_object('status',d.status,'at',d.decided_at)
        order by d.decided_at, d.status) from public.staff_leave_decisions d where d.request_id=r.id),'[]'))
      order by r.from_date desc,r.created_at desc,r.id) from public.staff_leave_requests r
      where r.employee_id=p_employee and r.from_date>=first_day and r.from_date<next_year), '[]')
  );
end $$;

create function public.save_staff_leave(p_actor uuid,p_employee uuid,p_action text,p_input jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  emp_status text; emp_joined date;
  item_id uuid;
  a date; b date; yr integer;
  c text; note text; amount numeric;
  target text; expected text; event text;
  req public.staff_leave_requests; credit public.staff_leave_credits;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  -- Every leave write for an employee takes the same row lock, including approvals
  -- of different requests or types, so checks and decisions cannot race.
  select status,date_of_joining into emp_status,emp_joined from public.employees where id=p_employee for update;
  if not found or emp_status='Draft' then raise exception 'Employee unavailable' using errcode='22023'; end if;
  item_id := (p_input->>'id')::uuid;
  if item_id is null then raise exception 'Missing record identifier' using errcode='22023'; end if;
  if p_action in ('request','credit') then
    c := p_input->>'code'; note := trim(p_input->>'reason');
    a := (p_input->>'from')::date;
    b := case when p_action='request' then (p_input->>'to')::date else a end;
    if c is null or c not in ('CL','SL','EL') or note is null or length(note) not between 1 and 500
      or a is null or b is null or a not between '2000-01-01' and '2199-12-31' or b<a
      or extract(year from a)<>extract(year from b) then
      raise exception 'Invalid leave entry' using errcode='22023';
    end if;
    yr := extract(year from a);
    if p_action='request' then
      select * into req from public.staff_leave_requests where id=item_id;
      if found then
        if (req.employee_id,req.code,req.from_date,req.to_date,req.reason) = (p_employee,c,a,b,note) then return; end if;
        raise exception 'Different entry already recorded' using errcode='40001';
      end if;
    else
      amount := (p_input->>'days')::numeric;
      if amount is null or amount<=0 or amount>366 or mod(amount*2,1)<>0 then
        raise exception 'Invalid credit amount' using errcode='22023';
      end if;
      select * into credit from public.staff_leave_credits where id=item_id;
      if found then
        if (credit.employee_id,credit.code,credit.effective_on,credit.days,credit.reason) = (p_employee,c,a,amount,note) then return; end if;
        raise exception 'Different entry already recorded' using errcode='40001';
      end if;
    end if;
    if emp_status<>'Active' or (p_action='request' and a<emp_joined) then
      raise exception 'Entry not allowed for this employee/date' using errcode='22023';
    end if;
    if public.staff_leave_has_legacy(p_employee,yr) then raise exception 'Legacy leave requires review' using errcode='P4003'; end if;
    if p_action='credit' then
      insert into public.staff_leave_credits(id,employee_id,code,effective_on,days,reason) values (item_id,p_employee,c,a,amount,note);
      event := 'leave_credit_added';
    else
      if exists (select 1 from public.staff_leave_requests where employee_id=p_employee
        and status in ('Pending','Approved') and from_date<=b and to_date>=a) then
        raise exception 'Overlapping leave' using errcode='P4001';
      end if;
      insert into public.staff_leave_requests(id,employee_id,code,from_date,to_date,reason) values (item_id,p_employee,c,a,b,note);
      event := 'leave_request_created';
    end if;
  elsif p_action='decision' then
    select * into req from public.staff_leave_requests where id=item_id and employee_id=p_employee;
    if not found then raise exception 'Request unavailable' using errcode='22023'; end if;
    expected := p_input->>'expected'; target := p_input->>'status';
    if not coalesce((expected='Pending' and target in ('Approved','Rejected','Cancelled'))
      or (expected='Approved' and target='Cancelled'),false) then
      raise exception 'Invalid decision' using errcode='22023';
    end if;
    if req.status=target then return; end if;
    if req.status<>expected then raise exception 'Request already changed' using errcode='40001'; end if;
    yr := extract(year from req.from_date);
    if target='Approved' then
      if emp_status<>'Active' or req.from_date<emp_joined then
        raise exception 'Employee unavailable' using errcode='22023';
      end if;
      if public.staff_leave_has_legacy(p_employee,yr) then raise exception 'Legacy leave requires review' using errcode='P4003'; end if;
      if exists (select 1 from public.staff_leave_requests where employee_id=p_employee and status='Approved'
        and from_date<=req.to_date and to_date>=req.from_date) then
        raise exception 'Overlapping leave' using errcode='P4001';
      end if;
      -- Check the running balance on every selected day, including later approved
      -- bookings. Future credits cannot fund earlier days.
      if exists (
        with events as (
          select effective_on as day,days as delta from public.staff_leave_credits
          where employee_id=p_employee and code=req.code and effective_on>=make_date(yr,1,1) and effective_on<make_date(yr+1,1,1)
          union all
          select r.from_date+n,-1::numeric from public.staff_leave_requests r
          cross join lateral generate_series(0,r.to_date-r.from_date) n
          where r.employee_id=p_employee and r.code=req.code and r.from_date>=make_date(yr,1,1) and r.from_date<make_date(yr+1,1,1)
            and (r.status='Approved' or r.id=req.id)
        ), daily as (select day,sum(delta) as delta from events group by day)
        select 1 from (select sum(delta) over (order by day) as balance from daily) t where balance<0
      ) then raise exception 'Insufficient dated leave balance' using errcode='P4002'; end if;
    end if;
    update public.staff_leave_requests set status=target where id=item_id;
    insert into public.staff_leave_decisions(request_id,status) values (item_id,target);
    event := 'leave_request_decided';
  else
    raise exception 'Invalid leave action' using errcode='22023';
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'leave',event,event);
end $$;

revoke all on function public.read_staff_leave(uuid,uuid,integer),public.save_staff_leave(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.read_staff_leave(uuid,uuid,integer),public.save_staff_leave(uuid,uuid,text,jsonb) to service_role;
commit;
