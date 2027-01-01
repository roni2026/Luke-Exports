begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.app_users(id,full_name,role) values
  ('00000000-0000-4000-8000-000000000001','Fixture HR','hr'),
  ('00000000-0000-4000-8000-000000000002','Fixture Dev','dev');
insert into public.employees(id,employee_code,full_name) values
  ('00000000-0000-4000-8000-000000000003','MEDIA1','Fixture Staff');
set local role service_role;
do $$
declare
  hr uuid := '00000000-0000-4000-8000-000000000001';
  dev uuid := '00000000-0000-4000-8000-000000000002';
  emp uuid := '00000000-0000-4000-8000-000000000003';
  folder text := 'managed/' || emp::text || '/';
  doc_path text := folder || '00000000-0000-4000-8000-000000000004.pdf';
  photo text := folder || '00000000-0000-4000-8000-000000000005.jpg';
  thumb text := folder || '00000000-0000-4000-8000-000000000005-thumb.jpg';
  doc jsonb;
  due date := (now() at time zone 'Asia/Kolkata')::date+30;
begin
  insert into public.staff_media_cleanup(bucket,path,due_at) values
    ('documents',doc_path,now()+interval '15 minutes'),
    ('photos',photo,now()+interval '15 minutes'),('photos',thumb,now()+interval '15 minutes');
  perform public.save_staff_media(hr,emp,'document',jsonb_build_object(
    'kind','Work visa','reference','Fixture reference','expiry',due,'path',doc_path,'mime','application/pdf'),'fixture-add');
  doc := public.read_staff_media(hr,emp)->'documents'->0;
  if doc is null or doc ? 'file_path' or public.resolve_staff_media(hr,(doc->>'id')::uuid,'document')->>'path' is distinct from doc_path
     or (public.read_staff_media(hr)->'alerts'->0->>'days')::integer is distinct from 30 then
    raise exception 'Document metadata, expiry or private file lookup incorrect';
  end if;
  begin
    perform public.resolve_staff_media(dev,(doc->>'id')::uuid,'document');
    raise exception 'Dev file access granted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_staff_media(hr,emp,'remove_document',
      jsonb_build_object('id',doc->>'id','revision','00000000-0000-4000-8000-000000000000'),'fixture-stale');
    raise exception 'Stale document change accepted';
  exception when serialization_failure then null;
  end;
  perform public.save_staff_media(hr,emp,'photo',jsonb_build_object('path',photo,'thumb',thumb),'fixture-photo');
  if public.resolve_staff_media(hr,emp,'thumb')->>'path' is distinct from thumb
     or public.read_staff_media(hr)->'photos'->>emp::text is null
     or exists (select 1 from public.staff_media_cleanup) then
    raise exception 'Photo missing or live object still scheduled for cleanup';
  end if;
  perform public.save_staff_media(hr,emp,'remove_photo','{}','fixture-remove-photo');
  perform public.save_staff_media(hr,emp,'remove_document',
    jsonb_build_object('id',doc->>'id','revision',doc->>'media_revision'),'fixture-remove-doc');
  if public.resolve_staff_media(hr,emp,'thumb') is not null
     or public.resolve_staff_media(hr,(doc->>'id')::uuid,'document') is not null
     or (select count(*) from public.staff_media_cleanup where due_at <= now()) <> 3 then
    raise exception 'Removal did not revoke lookup and enqueue all old objects';
  end if;
end $$;
reset role;
do $$ begin
  if has_table_privilege('authenticated','public.staff_media_cleanup','SELECT')
     or has_function_privilege('authenticated','public.resolve_staff_media(uuid,uuid,text)','EXECUTE')
     or exists (select 1 from public.logs where message like '%Fixture reference%' or details is not null) then
    raise exception 'Internal media data exposed';
  end if;
end $$;
rollback;
