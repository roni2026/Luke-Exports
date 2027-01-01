begin;

do $$ begin
  if (select count(*) from storage.buckets where id in ('photos','documents')) <> 2 then
    raise exception 'The photos and documents buckets from the baseline are required';
  end if;
end $$;
update storage.buckets set public=false where id in ('photos','documents');

alter table public.employees add column photo_revision uuid;
alter table public.employee_documents
  add column reference text,
  add column mime_type text,
  add column removed_at timestamptz,
  add column media_revision uuid not null default gen_random_uuid();

create table public.staff_media_cleanup (
  bucket text not null check (bucket in ('photos','documents')),
  path text not null check (path ~ '^managed/[0-9a-f-]{36}/[0-9a-f-]{36}(-thumb)?\.(jpg|png|webp|pdf)$'),
  due_at timestamptz not null,
  primary key (bucket,path)
);
alter table public.staff_media_cleanup enable row level security;
revoke all on public.staff_media_cleanup from public, anon, authenticated, service_role;
grant select, insert, delete on public.staff_media_cleanup to service_role;
create index staff_media_cleanup_due on public.staff_media_cleanup(due_at);
create index employee_documents_current_expiry on public.employee_documents(expiry_date)
  where removed_at is null and expiry_date is not null;

alter table public.logs drop constraint logs_event_code_check;
alter table public.logs add constraint logs_event_code_check check (event_code in (
  'login_hr','login_dev','login_denied','logout_hr','logout_dev','workspace_view',
  'console_view','console_read_failed','session_check_failed',
  'roster_view','roster_read_failed','roster_import','roster_mapping','roster_save_failed',
  'roster_private_view','roster_private_read_failed','roster_lifecycle','roster_registration',
  'roster_lifecycle_failed','roster_document_download','roster_document_changed',
  'roster_photo_changed','roster_media_failed'
));

-- Do not release raw storage paths from the listing or expiry views.
create function public.read_staff_media(p_actor uuid, p_employee uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare day_india date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not exists (select 1 from public.app_users where id = p_actor and role = 'hr' and is_active) then
    raise exception 'HR membership required' using errcode = '42501';
  end if;
  if p_employee is null then
    return jsonb_build_object(
      'photos', coalesce((select jsonb_object_agg(id,photo_revision)
        from public.employees where photo_revision is not null), '{}'::jsonb),
      'alerts', coalesce((select jsonb_agg(to_jsonb(d)) from (
        select d.id, d.employee_id, d.doc_type, d.expiry_date,
          e.full_name as employee_name, e.employee_code,
          d.expiry_date - day_india as days
        from public.employee_documents d join public.employees e on e.id=d.employee_id
        where d.removed_at is null and e.status='Active' and d.expiry_date <= day_india+90
        order by d.expiry_date,d.id
      ) d), '[]'::jsonb)
    );
  end if;
  return jsonb_build_object('documents', coalesce((select jsonb_agg(to_jsonb(d)) from (
    select id, doc_type, reference, expiry_date, media_revision,
      coalesce(file_path like 'managed/' || p_employee::text || '/%', false) as downloadable,
      file_path is not null and file_path not like 'managed/' || p_employee::text || '/%' as legacy_file
    from public.employee_documents where employee_id=p_employee and removed_at is null
    order by expiry_date nulls last, uploaded_at desc,id
  ) d), '[]'::jsonb));
end $$;

create function public.resolve_staff_media(p_actor uuid, p_id uuid, p_variant text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_users where id = p_actor and role = 'hr' and is_active) then
    raise exception 'HR membership required' using errcode = '42501';
  end if;
  if p_variant = 'document' then
    return (select jsonb_build_object('path',file_path,'mime',mime_type)
      from public.employee_documents
      where id=p_id and removed_at is null and file_path like 'managed/' || employee_id::text || '/%');
  elsif p_variant in ('photo','thumb') then
    return (select jsonb_build_object('path',case when p_variant='photo' then photo_path else thumb_path end,'mime','image/jpeg')
      from public.employees where id=p_id and photo_revision is not null);
  end if;
  return null;
end $$;

create function public.save_staff_media(p_actor uuid, p_employee uuid, p_kind text, p_input jsonb, p_request text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  emp public.employees;
  doc public.employee_documents;
  doc_id uuid := nullif(p_input->>'id','')::uuid;
  full_path text := p_input->>'path';
  thumbnail text := p_input->>'thumb';
  mime text := p_input->>'mime';
  prefix text := 'managed/' || p_employee::text || '/';
  old_path text;
  bucket_name text;
  code text;
begin
  lock table public.employees in share row exclusive mode;
  perform 1 from public.app_users where id=p_actor and role='hr' and is_active for share;
  if not found then raise exception 'HR membership required' using errcode='42501'; end if;
  select * into strict emp from public.employees where id=p_employee for update;
  if p_kind in ('photo','remove_photo') then
    bucket_name := 'photos'; code := 'roster_photo_changed';
    if p_kind='photo' then
      if full_path is null or thumbnail is null or full_path=thumbnail
        or full_path not like prefix || '%.jpg' or thumbnail not like prefix || '%-thumb.jpg'
        or (select count(*) from public.staff_media_cleanup
            where bucket=bucket_name and path in (full_path,thumbnail) and due_at > now()) <> 2 then
        raise exception 'Invalid photo reservation' using errcode='22023';
      end if;
      delete from public.staff_media_cleanup where bucket=bucket_name and path in (full_path,thumbnail);
    else
      full_path := null; thumbnail := null;
      if emp.photo_revision is null then raise exception 'No managed photo' using errcode='22023'; end if;
    end if;
    update public.employees set photo_path=full_path, thumb_path=thumbnail,
      photo_revision=case when full_path is null then null else gen_random_uuid() end where id=p_employee;
    insert into public.staff_media_cleanup(bucket,path,due_at)
      select bucket_name, path, now() from unnest(array[emp.photo_path,emp.thumb_path]) as old(path)
      where path like prefix || '%' on conflict (bucket,path) do nothing;
  elsif p_kind in ('document','remove_document') then
    bucket_name := 'documents'; code := 'roster_document_changed';
    if doc_id is not null then
      select * into doc from public.employee_documents where id=doc_id and employee_id=p_employee and removed_at is null for update;
      if not found or (p_input->>'revision')::uuid is distinct from doc.media_revision then
        raise exception 'Document changed' using errcode='40001';
      end if;
    end if;
    if p_kind='document' then
      if not coalesce((p_input->>'kind') = any(array['PAN','Aadhaar','Employment contract','Passport',
        'Work visa','Work permit','Visa fee','Other']), false) or length(coalesce(p_input->>'reference','')) > 250 then
        raise exception 'Invalid document fields' using errcode='22023';
      end if;
      if full_path is not null then
        if full_path not like prefix || '%' or not coalesce(mime in ('application/pdf','image/jpeg','image/png','image/webp'), false)
          or not exists (select 1 from public.staff_media_cleanup where bucket=bucket_name and path=full_path and due_at > now()) then
          raise exception 'Invalid document reservation' using errcode='22023';
        end if;
        delete from public.staff_media_cleanup where bucket=bucket_name and path=full_path;
        old_path := doc.file_path;
      end if;
      if doc_id is null then
        insert into public.employee_documents(employee_id, doc_type, reference, expiry_date, file_path, mime_type)
          values (p_employee, p_input->>'kind', p_input->>'reference', (p_input->>'expiry')::date, full_path,mime);
      else
        update public.employee_documents set doc_type=p_input->>'kind', reference=p_input->>'reference',
          expiry_date=(p_input->>'expiry')::date, file_path=coalesce(full_path, file_path),
          mime_type=coalesce(mime,mime_type), media_revision=gen_random_uuid() where id=doc_id;
      end if;
    elsif doc_id is not null then
      old_path := doc.file_path;
      update public.employee_documents set removed_at=now(),file_path=null,mime_type=null,
        media_revision=gen_random_uuid() where id=doc_id;
    else
      raise exception 'Select a document' using errcode='22023';
    end if;
    if old_path like prefix || '%' then
      insert into public.staff_media_cleanup(bucket,path,due_at) values (bucket_name,old_path,now())
        on conflict (bucket,path) do nothing;
    end if;
  else
    raise exception 'Invalid media action' using errcode='22023';
  end if;
  insert into public.logs(type,user_id,request_id,module,message,event_code)
    values ('activity',p_actor,p_request,'roster',code,code);
end $$;

revoke all on function public.read_staff_media(uuid,uuid), public.resolve_staff_media(uuid,uuid,text),
 public.save_staff_media(uuid,uuid,text,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.read_staff_media(uuid,uuid), public.resolve_staff_media(uuid,uuid,text),
 public.save_staff_media(uuid,uuid,text,jsonb,text) to service_role;

commit;
