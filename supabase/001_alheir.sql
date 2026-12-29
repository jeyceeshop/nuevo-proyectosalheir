-- Ejecutar en una base nueva de Supabase como postgres. No contiene credenciales.
begin;
create schema if not exists alheir;
revoke all on schema alheir from public, anon, authenticated, service_role;
set local search_path = alheir, pg_catalog;

create table staff (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 2 and 100),
 department text not null check(length(trim(department)) between 2 and 80),
 owner boolean not null default false, active boolean not null default true,
 permissions text[] not null default '{}',
 lookup text not null unique check(lookup ~ '^[0-9a-f]{64}$'),
 credential text not null check(credential ~ '^[0-9a-f]{32}:[0-9a-f]{128}$'),
 version int not null default 1, created timestamptz not null default now(),
 check (not owner or active),
 check(permissions <@ array['products','inventory','orders','payments','customers','quotes','inbox','marketing','finance','settings']),
 check(not ('payments'=any(permissions)) or 'orders'=any(permissions))
);
create unique index single_owner on staff(owner) where owner;
create table activation (purpose text primary key check(purpose in ('activate','recover')), fingerprint text not null, expires timestamptz not null);
create table customers(id uuid primary key default gen_random_uuid(),email text unique not null,profile jsonb not null,credential text not null);
create table sessions (
 hash text primary key check(hash ~ '^[a-f0-9]{64}$'), employee uuid references staff(id), customer uuid references customers(id),
 expires timestamptz not null default now()+ interval '8 hours', guest uuid default gen_random_uuid() not null,
 check(employee is null or customer is null)
);
create index on sessions(employee);
create index on sessions(expires);
create table limits(bucket text primary key, attempts int not null, expires timestamptz not null);
create table events(
 id bigint generated always as identity primary key, employee uuid references staff(id), actor text not null, created timestamptz not null default now(),
 action text not null, module text not null, record text not null
);
create table shop(id boolean primary key default true check(id), config jsonb not null, products jsonb not null, revision bigint not null default 1);
create table tickets(id text primary key, owner uuid not null, nonce uuid unique not null, document jsonb not null, created timestamptz not null default now());
create index on tickets(owner,created desc);
create table inquiries(id uuid primary key default gen_random_uuid(),owner uuid,topic text not null,email text not null,body text not null,closed boolean not null default false,created timestamptz default now());
create index on inquiries(owner);

-- Sin acceso directo a tablas. Solo el propietario de las funciones opera sobre ellas.
do $$
declare t text;
begin
 foreach t in array array['staff','activation','customers','sessions','limits','events','shop','tickets','inquiries'] loop
  execute format('alter table alheir.%I enable row level security',t);
  execute format('create policy deny_clients on alheir.%I for all to anon, authenticated using (false) with check (false)',t);
 end loop;
end $$;
revoke all on all tables in schema alheir from public,anon,authenticated,service_role;
revoke all on all sequences in schema alheir from public,anon,authenticated,service_role;

-- Solo desde SQL Editor. Una nueva emisión sustituye la anterior.
create function alheir.issue_key(purpose_in text) returns text
language plpgsql set search_path=pg_catalog,alheir as $$
declare k text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 if (purpose_in='activate') = exists(select from staff where owner) then raise exception 'Procedimiento incompatible con el estado del propietario'; end if;
 insert into activation values(purpose_in,encode(sha256(convert_to(k,'UTF8')),'hex'),clock_timestamp()+interval '1 hour')
 on conflict(purpose) do update set fingerprint=excluded.fingerprint,expires=excluded.expires;
 return k;
end $$;

create function alheir.can_access(person staff, capability text) returns boolean
language sql stable set search_path=pg_catalog,alheir as $$
 select coalesce(person.active and (person.owner or capability=any(person.permissions)),false)
$$;
create function alheir.summary(person staff) returns jsonb
language sql stable set search_path=pg_catalog,alheir as $$
 select jsonb_build_object('id',person.id,'name',person.name,'department',person.department,'owner',person.owner,'active',person.active,'permissions',person.permissions,'version',person.version)
$$;
create function alheir.audit(person staff,verb text,area text,target text) returns void
language sql set search_path=pg_catalog,alheir as $$
 insert into events(employee,actor,action,module,record) values(person.id,coalesce(person.name,'Tienda'),verb,area,target)
$$;
create function alheir.attempt(k text,maximum int) returns boolean
language plpgsql set search_path=pg_catalog,alheir as $$
declare n int;
begin
 insert into limits values(k,1,now()+interval '15 minutes')
 on conflict(bucket) do update set attempts=case when limits.expires<=now() then 1 else limits.attempts+1 end,
 expires=case when limits.expires<=now() then excluded.expires else limits.expires end returning attempts into n;
 return n<=maximum;
end $$;

create function alheir.office(a staff) returns jsonb language plpgsql set search_path=pg_catalog,alheir as $$
declare result jsonb; docs jsonb; customers_list jsonb;
begin
 if a.id is null or not a.active then raise insufficient_privilege; end if;
 select coalesce(jsonb_agg(document order by created desc),'[]') into docs from tickets
 where (id like 'PA-%' and can_access(a,'orders')) or (id like 'COT-%' and can_access(a,'quotes'));
 if can_access(a,'customers') then
  select coalesce(jsonb_agg(profile),'[]') into customers_list from customers;
 end if;
 result:=jsonb_build_object('staff',summary(a),'database','Supabase','documents',docs,'users',coalesce(customers_list,'[]'),
 'coupons',case when can_access(a,'marketing') then (select config->'coupons' from shop) else '{}'::jsonb end,
 'inbox',case when can_access(a,'inbox') then coalesce((select jsonb_agg(jsonb_build_object('id',id,'topic',topic,'email',email,'text',body,'closed',closed,'date',created) order by created desc) from inquiries),'[]') else '[]'::jsonb end,
 'moves',case when can_access(a,'inventory') then coalesce((select jsonb_agg(concat(created,' · ',actor,' · ',action,' · ',record) order by id desc) from (select * from events where module in ('Inventario','Productos') order by id desc limit 100) h),'[]') else '[]'::jsonb end);
 if can_access(a,'finance') then
  result:=result||jsonb_build_object('finance',(select jsonb_build_object('total',coalesce(sum((document#>>'{totals,total}')::numeric),0),'count',count(*)) from tickets where id like 'PA-%' and (document->>'stage')::int>0 and not coalesce((document->>'cancelled')::boolean,false)));
 end if;
 if a.owner then
  result:=result||jsonb_build_object('team',(select jsonb_agg(summary(s) order by owner desc,created) from staff s),
   'events',coalesce((select jsonb_agg(to_jsonb(e) order by id desc) from (select * from events order by id desc limit 100) e),'[]'));
 end if;
 return result;
end $$;

-- Un único punto de entrada, sin SQL proporcionado por el cliente.
create function public.alheir_rpc(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,alheir as $$
declare
 a staff; target staff; sess sessions; buyer customers; sh shop; doc jsonb; olddoc jsonb; cfg jsonb;
 uid uuid; ref text:=p->>'id'; tok text:=p->>'session'; next_hash text:=p->>'next';
 keyrow activation; ok boolean; new_stage int; prev int; names text[]; action_name text;
 allowed boolean; products_new jsonb; rec record; data jsonb; cart_item jsonb; stored jsonb;
begin
 if op='seed' then
  insert into shop(config,products) values(p->'config',p->'products') on conflict do nothing;
  return '{}'::jsonb;
 end if;
 if op='limit' then
  delete from limits where expires<=now();
  delete from sessions where expires<=now();
  ok:=attempt(p->>'bucket',(p->>'max')::int);
  if p->>'scope'='admin' then
   ok:=attempt('admin:global',80) and ok;
  end if;
  return to_jsonb(ok);
 end if;
 if op='activate' or op='recover' then
  delete from activation where purpose=op and fingerprint=p->>'fingerprint' and expires>clock_timestamp() returning * into keyrow;
  if not found then raise exception 'Invalid key' using errcode='P0401'; end if;
  if op='activate' then
   if exists(select from staff where owner) then raise insufficient_privilege; end if;
   insert into staff(name,department,owner,lookup,credential) values(p->>'name','Propietario',true,p->>'lookup',p->>'credential') returning * into a;
  else
   update staff set lookup=p->>'lookup',credential=p->>'credential',version=version+1 where owner and lookup<>p->>'lookup' returning * into a;
   if not found then raise exception 'Cannot recover' using errcode='P0409'; end if;
   delete from sessions where employee=a.id;
  end if;
  perform audit(a,case when op='activate' then 'Activación' else 'Recuperación' end,'Equipo',a.id::text);
  return '{}'::jsonb;
 end if;
 if op='pin_lookup' then
  return (select jsonb_build_object('id',id,'credential',credential,'version',version) from staff where lookup=p->>'lookup' and (active or (p->>'unique_check')::boolean));
 end if;
 if op='pin_session' then
  select * into a from staff where id=ref::uuid and active and lookup=p->>'lookup' and version=(p->>'version')::int for share;
  if not found then raise insufficient_privilege; end if;
  delete from sessions where hash=tok;
  delete from limits where bucket=p->>'bucket';
  insert into sessions(hash,employee) values(next_hash,a.id);
  perform audit(a,'Inicio de sesión','Acceso',a.id::text);
  return '{}'::jsonb;
 end if;
 if op='customer_lookup' then
  return (select jsonb_build_object('id',id,'credential',credential) from customers where email=p->>'email');
 end if;
 if op='register' or op='login' then
  if op='register' then
   insert into customers(email,profile,credential) values(p->>'email',p->'profile',p->>'credential') returning * into buyer;
  else
   select * into buyer from customers where id=ref::uuid and credential=p->>'credential';
   if not found then raise insufficient_privilege; end if;
  end if;
  delete from sessions where hash=tok;
  insert into sessions(hash,customer) values(next_hash,buyer.id);
  return '{}'::jsonb;
 end if;

 select * into sess from sessions where hash=tok and expires>clock_timestamp();
 if sess.employee is not null then
  select * into a from staff where id=sess.employee and active for share;
  if a.id is null or not exists(select from sessions where hash=tok and expires>clock_timestamp()) then raise insufficient_privilege; end if;
 end if;
 uid:=coalesce(sess.customer,sess.employee,sess.guest);
 if op='logout' then
  delete from sessions where hash=tok;
  if a.id is not null then perform audit(a,'Cierre de sesión','Acceso',a.id::text); end if;
  return '{}'::jsonb;
 end if;
 if op='who' then
  if a.id is null then raise insufficient_privilege; end if;
  return summary(a);
 end if;
 if op='profile' then
  update customers set profile=(p->'profile')||jsonb_build_object('Correo',email) where id=sess.customer;
  if not found then raise insufficient_privilege; end if;
  return '{}'::jsonb;
 end if;
 if op='message' then
  if p->>'topic' not in ('Boletín','Contacto') and sess.customer is null then raise insufficient_privilege; end if;
  insert into inquiries(owner,topic,email,body) values(uid,p->>'topic',coalesce(p->>'email',(select email from customers where id=sess.customer)),p->>'body');
  return '{}'::jsonb;
 end if;
 if op='track' then
  return (select jsonb_build_object('id',id,'stage',document->'stage','date',document->'date','cancelled',document->'cancelled') from tickets
    where id=ref and id like 'PA-%' and document#>>'{customer,Correo}'=p->>'email');
 end if;
 if op='snapshot' or op='pricing' then
  select * into sh from shop;
  if not found then return null; end if;
  if op='pricing' then return to_jsonb(sh) || '{"scopedUpdates":true}'::jsonb; end if;
  return jsonb_build_object('config',sh.config-'coupons','revision',sh.revision,'products',sh.products,
   'couponPercent',coalesce(sh.config->'coupons'->(p->>'coupon'),'0'),
   'user',(select profile from customers where id=sess.customer),
   'isAdmin',a.id is not null,'adminExpiresAt',case when a.id is not null then floor(extract(epoch from sess.expires)*1000) else 0 end,
   'documents',coalesce((select jsonb_agg(document order by created desc) from tickets where owner=uid),'[]'),
   'requests',coalesce((select jsonb_agg(topic||case when closed then ' · Resuelta' else ' · Recibida' end order by created desc) from inquiries where owner=uid),'[]'));
 end if;
 if op='place' then
  select * into sh from shop for update;
  select * into rec from tickets where nonce=(p->>'nonce')::uuid;
  if found then
   if uid is distinct from rec.owner then raise exception 'Duplicate' using errcode='P0409'; end if;
   return jsonb_build_object('id',rec.id);
  end if;
  if sh.revision is distinct from (p->>'revision')::bigint then raise exception 'Conflict' using errcode='P0409'; end if;
  if uid is null then
    insert into sessions(hash) values(next_hash) returning guest into uid;
  else next_hash:=null; end if;
  doc:=p->'document';
  insert into tickets(id,owner,nonce,document) values(doc->>'id',uid,(p->>'nonce')::uuid,doc);
  if doc->>'id' like 'PA-%' then
   update shop set products=p->'products',revision=revision+1 where id=sh.id;
   perform audit(a,'Reserva de unidades','Inventario',doc->>'id');
  end if;
  return jsonb_build_object('id',doc->>'id','guest',next_hash is not null);
 end if;

 if a.id is null then raise insufficient_privilege; end if;
 if op='office' then return office(a); end if;
 if op in ('staff_create','staff_edit','staff_pin','staff_status','events') then
  if not a.owner then raise insufficient_privilege; end if;
  if op='events' then
   return coalesce((select jsonb_agg(to_jsonb(e) order by id desc) from (select * from events where id<(p->>'before')::bigint order by id desc limit 100) e),'[]'::jsonb);
  end if;
  names:=array(select jsonb_array_elements_text(p->'permissions'));
  if op='staff_create' then
   insert into staff(name,department,permissions,lookup,credential) values(p->>'name',p->>'department',names,p->>'lookup',p->>'credential') returning * into target;
   action_name:='Alta de empleado';
  else
   select * into target from staff where id=ref::uuid and not owner for update;
   if not found then raise insufficient_privilege; end if;
   if target.version is distinct from (p->>'version')::int then raise exception 'Conflict' using errcode='P0409'; end if;
   if op='staff_pin' then
    if target.lookup=p->>'lookup' then raise exception 'Reused' using errcode='P0409'; end if;
    update staff set lookup=p->>'lookup',credential=p->>'credential' where id=target.id;
    action_name:='Renovación de PIN';
   elsif op='staff_edit' then
    update staff set name=p->>'name',department=p->>'department',permissions=names where id=target.id;
    action_name:='Edición de perfil y permisos';
   else
    update staff set active=(p->>'active')::boolean where id=target.id;
    action_name:=case when (p->>'active')::boolean then 'Activación' else 'Desactivación' end;
   end if;
   update staff set version=version+1 where id=target.id;
   delete from sessions where employee=target.id;
  end if;
  perform audit(a,action_name,'Equipo',target.id::text||' · '||target.name);
  return '{}'::jsonb;
 end if;
 if op='resolve' then
  if not can_access(a,'inbox') then raise insufficient_privilege; end if;
  update inquiries set closed=(p->>'closed')::boolean where id=ref::uuid;
  if not found then raise no_data_found; end if;
  perform audit(a,case when (p->>'closed')::boolean then 'Cierre' else 'Reapertura' end,'Consultas',ref);
  return '{}'::jsonb;
 end if;
 select * into sh from shop for update;
 if op in ('stage','cancel') then
  if not can_access(a,'orders') then raise insufficient_privilege; end if;
  select document into doc from tickets where id=ref and id like 'PA-%' for update;
  if not found then raise no_data_found; end if;
  prev:=(doc->>'stage')::int;
  if coalesce((doc->>'cancelled')::boolean,false) then raise exception 'Cancelled' using errcode='P0409'; end if;
  if op='stage' then
   new_stage:=(p->>'stage')::int;
   if prev is distinct from (p->>'before')::int then raise exception 'Conflict' using errcode='P0409'; end if;
   if new_stage not between 0 and least(4,prev+1) then raise check_violation; end if;
   if (prev=0 or new_stage=0) and not can_access(a,'payments') then raise insufficient_privilege; end if;
   doc:=jsonb_set(doc,'{stage}',to_jsonb(new_stage));
   perform audit(a,'Estado '||prev||' → '||new_stage,'Pedidos',ref);
  else
   if prev<>0 then raise exception 'Paid' using errcode='P0409'; end if;
   products_new:=sh.products;
   for cart_item in select value from jsonb_array_elements(doc->'items') loop
    select value,ordinality-1 as pos into rec from jsonb_array_elements(products_new) with ordinality where value->>'id'=cart_item->>'id';
    if not found then raise check_violation; end if;
    data:=rec.value;
    prev:=(data->>'stock')::int+(cart_item->>'qty')::int;
    data:=data||jsonb_build_object('stock',prev,'inventory',case when prev<=3 then 'Últimas unidades' when data->>'warehouse'='Externa' then 'Bodega externa' else 'Disponible' end);
    products_new:=jsonb_set(products_new,array[rec.pos::text],data);
   end loop;
   update shop set products=products_new,revision=revision+1 where id=sh.id;
   doc:=doc||'{"cancelled":true}'::jsonb;
   perform audit(a,'Cancelación y reposición','Inventario',ref);
  end if;
  update tickets set document=doc where id=ref;
  return '{}'::jsonb;
 end if;
 if sh.revision is distinct from (p->>'revision')::bigint then raise exception 'Conflict' using errcode='P0409'; end if;
 if op='catalog' then
  if not can_access(a,'products') then raise insufficient_privilege; end if;
  if exists(select from tickets t cross join lateral jsonb_array_elements(t.document->'items') item where t.id like 'PA-%' and t.document->>'stage'='0' and not coalesce((t.document->>'cancelled')::boolean,false) and not exists(select from jsonb_array_elements(p->'products') prod where prod->>'id'=item->>'id')) then raise check_violation; end if;
  insert into events(employee,actor,action,module,record)
  select a.id,a.name,case when x is null then 'Alta' when y is null then 'Baja' else 'Edición' end,'Productos',coalesce(y->>'id',x->>'id')
   from jsonb_array_elements(sh.products) x full join jsonb_array_elements(p->'products') y on x->>'id'=y->>'id' where x is distinct from y;
  update shop set products=p->'products',revision=revision+1 where id=sh.id;
 elsif op='config' then
  cfg:=p->'config';
  if p->>'area'='marketing' and can_access(a,'marketing') then
   cfg:=sh.config||jsonb_build_object('banners',cfg->'banners','coupons',cfg->'coupons','settings',(sh.config->'settings')||jsonb_build_object('Entrega',cfg#>'{settings,Entrega}','Pago',cfg#>'{settings,Pago}','Atención',cfg#>'{settings,Atención}','Garantía',cfg#>'{settings,Garantía}'));
  elsif p->>'area'='settings' and can_access(a,'settings') then
   cfg:=sh.config||jsonb_build_object('payments',cfg->'payments','delivery',cfg->'delivery','settings',(cfg->'settings')||jsonb_build_object('Entrega',sh.config#>'{settings,Entrega}','Pago',sh.config#>'{settings,Pago}','Atención',sh.config#>'{settings,Atención}','Garantía',sh.config#>'{settings,Garantía}'));
  else raise insufficient_privilege; end if;
  update shop set config=cfg,revision=revision+1 where id=sh.id;
  perform audit(a,'Actualización',case when p->>'area'='marketing' then 'Marketing' else 'Configuración' end,'Tienda · '||sh.revision);
 else raise insufficient_privilege; end if;
 return '{}'::jsonb;
end $$;
revoke all on all functions in schema alheir from public,anon,authenticated,service_role;
revoke all on function public.alheir_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function public.alheir_rpc(text,jsonb) to service_role;
commit;
