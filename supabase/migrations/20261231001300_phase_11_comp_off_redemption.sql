begin;

alter table public.staff_leave_requests drop constraint staff_leave_requests_code_check;
alter table public.staff_leave_requests add constraint staff_leave_requests_code_check
  check (code in ('CL','SL','EL','CO') and (code<>'CO' or from_date=to_date));

-- Retain the credit-to-request link even when an approved request is cancelled.
-- Only allocations belonging to approved requests consume a credit.
create table public.staff_comp_off_allocations (
  request_id uuid not null references public.staff_leave_requests(id),
  credit_id bigint not null references public.staff_comp_off(sequence_id),
  primary key (request_id,credit_id)
);
create index staff_comp_off_allocations_credit on public.staff_comp_off_allocations(credit_id);
alter table public.staff_comp_off_allocations enable row level security;
revoke all on public.staff_comp_off_allocations from public,anon,authenticated,service_role;

create function public.staff_comp_off_credit_booked(p_credit bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.staff_comp_off_allocations a
    join public.staff_leave_requests r on r.id=a.request_id
    where a.credit_id=p_credit and r.status='Approved');
$$;

alter function public.read_staff_leave(uuid,uuid,integer) rename to read_staff_leave_phase4;
alter function public.save_staff_leave(uuid,uuid,text,jsonb) rename to save_staff_leave_phase4;
revoke all on function public.read_staff_leave_phase4(uuid,uuid,integer),public.save_staff_leave_phase4(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;

create function public.read_staff_leave(p_actor uuid,p_employee uuid,p_year integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare snapshot jsonb; totals jsonb;
begin
  snapshot := public.read_staff_leave_phase4(p_actor,p_employee,p_year);
  select jsonb_build_object('earned_half_units',coalesce(sum(c.half_units),0),
    'booked_half_units',coalesce(sum(c.half_units) filter (where public.staff_comp_off_credit_booked(c.sequence_id)),0))
    into totals from public.staff_comp_off c where c.employee_id=p_employee and c.reversed_at is null;
  return snapshot || jsonb_build_object('comp_off',totals);
end $$;

create function public.save_staff_leave(p_actor uuid,p_employee uuid,p_action text,p_input jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  emp public.employees;
  req public.staff_leave_requests;
  item_id uuid;
  day date;
  note text;
  expected text;
  target text;
  credits bigint[];
  label text;
begin
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  -- Shared with leave approvals, credit grants/reversals, and attendance saves.
  select * into emp from public.employees where id=p_employee for update;
  if not found or emp.status='Draft' then raise exception 'Employee unavailable' using errcode='22023'; end if;
  item_id := (p_input->>'id')::uuid;
  if item_id is null then raise exception 'Missing record identifier' using errcode='22023'; end if;
  if p_action='decision' then
    select * into req from public.staff_leave_requests where id=item_id and employee_id=p_employee;
  end if;
  if not coalesce((p_action='request' and p_input->>'code'='CO') or (p_action='decision' and req.code='CO'),false) then
    perform public.save_staff_leave_phase4(p_actor,p_employee,p_action,p_input);
    return;
  end if;

  if p_action='request' then
    day := (p_input->>'from')::date;
    note := btrim(p_input->>'reason');
    if not coalesce(day between '2000-01-01' and '2199-12-31' and day=(p_input->>'to')::date
      and length(note) between 1 and 500,false) then
      raise exception 'Comp-off requests must cover one whole day' using errcode='PB001';
    end if;
    select * into req from public.staff_leave_requests where id=item_id;
    if found then
      if (req.employee_id,req.code,req.from_date,req.to_date,req.reason)=(p_employee,'CO',day,day,note) then return; end if;
      raise exception 'Different entry already recorded' using errcode='40001';
    end if;
    if emp.status<>'Active' or day<emp.date_of_joining then
      raise exception 'Employee unavailable' using errcode='22023';
    end if;
    if public.staff_leave_has_legacy(p_employee,extract(year from day)::integer) then
      raise exception 'Legacy leave requires review' using errcode='P4003';
    end if;
    if exists (select 1 from public.staff_leave_requests where employee_id=p_employee
      and status in ('Pending','Approved') and day between from_date and to_date) then
      raise exception 'Overlapping leave' using errcode='P4001';
    end if;
    insert into public.staff_leave_requests(id,employee_id,code,from_date,to_date,reason)
      values (item_id,p_employee,'CO',day,day,note);
    label := 'leave_request_created';
  else
    expected := p_input->>'expected'; target := p_input->>'status';
    if not coalesce((expected='Pending' and target in ('Approved','Rejected','Cancelled'))
      or (expected='Approved' and target='Cancelled'),false) then
      raise exception 'Invalid decision' using errcode='22023';
    end if;
    if req.status=target then return; end if;
    if req.status<>expected then raise exception 'Request already changed' using errcode='40001'; end if;
    day := req.from_date;
    if target='Approved' then
      if emp.status<>'Active' or day<emp.date_of_joining then
        raise exception 'Employee unavailable' using errcode='22023';
      end if;
      if public.staff_leave_has_legacy(p_employee,extract(year from day)::integer) then
        raise exception 'Legacy leave requires review' using errcode='P4003';
      end if;
      if exists (select 1 from public.staff_leave_requests where employee_id=p_employee and status='Approved'
        and day between from_date and to_date) then
        raise exception 'Overlapping leave' using errcode='P4001';
      end if;
      -- Prefer one whole-day credit. If unavailable, use the two oldest half-day credits.
      -- Neither a later credit nor a credit from the leave date funds this booking.
      with available as (
        select c.sequence_id,c.work_date,c.half_units from public.staff_comp_off c
        where c.employee_id=p_employee and c.work_date<day and c.reversed_at is null
          and not public.staff_comp_off_credit_booked(c.sequence_id)
      )
      select case when exists (select 1 from available where half_units=2)
        then array(select sequence_id from available where half_units=2 order by work_date,sequence_id limit 1)
        else array(select sequence_id from available where half_units=1 order by work_date,sequence_id limit 2) end
        into credits;
      if cardinality(credits)=0 or (cardinality(credits)=1 and exists (
        select 1 from public.staff_comp_off where sequence_id=credits[1] and half_units=1)) then
        raise exception 'Insufficient comp-off before leave date' using errcode='P4002';
      end if;
      insert into public.staff_comp_off_allocations(request_id,credit_id) select item_id,unnest(credits);
    end if;
    -- Existing triggers enforce monthly closeout, overtime and worked-off conflicts.
    update public.staff_leave_requests set status=target where id=item_id;
    insert into public.staff_leave_decisions(request_id,status) values (item_id,target);
    label := 'leave_request_decided';
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,gen_random_uuid()::text,'leave',label,label);
end $$;

create function public.guard_staff_comp_off_redemption() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name='staff_comp_off' then
    if public.staff_comp_off_credit_booked(old.sequence_id) then
      raise exception 'Credit is booked as leave' using errcode='PB002';
    end if;
  elsif tg_table_name='staff_leave_requests' then
    -- Runs after the existing BEFORE month guard acquires the month lock.
    if exists (select 1 from public.staff_attendance_entries a where a.employee_id=new.employee_id
      and a.work_date=new.from_date and a.status in ('Present','Half day'))
      or exists (select 1 from public.attendance a where a.employee_id=new.employee_id and a.work_date=new.from_date) then
      raise exception 'Recorded attendance conflicts with comp-off leave' using errcode='PB003';
    end if;
  elsif tg_table_name='staff_attendance_days' then
    -- Also covers undo, which restores prior entries directly.
    if exists (select 1 from public.staff_attendance_entries a join public.staff_leave_requests r
      on r.employee_id=a.employee_id and r.from_date=a.work_date
      where a.work_date=new.work_date and a.status in ('Present','Half day') and r.code='CO' and r.status='Approved') then
      raise exception 'Attendance conflicts with approved comp-off leave' using errcode='PB003';
    end if;
  end if;
  return new;
end $$;
create trigger staff_comp_off_credit_reversal before update of reversed_at on public.staff_comp_off
  for each row when (old.reversed_at is null and new.reversed_at is not null) execute function public.guard_staff_comp_off_redemption();
create trigger staff_leave_redemption after update of status on public.staff_leave_requests
  for each row when (new.code='CO' and new.status='Approved') execute function public.guard_staff_comp_off_redemption();
create trigger staff_attendance_day_redemption before update of revision on public.staff_attendance_days
  for each row when (old.revision is distinct from new.revision) execute function public.guard_staff_comp_off_redemption();

revoke all on function public.staff_comp_off_credit_booked(bigint),public.guard_staff_comp_off_redemption(),
  public.read_staff_leave(uuid,uuid,integer),public.save_staff_leave(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.read_staff_leave(uuid,uuid,integer),public.save_staff_leave(uuid,uuid,text,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
