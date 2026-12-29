-- Alheir · conciliación de créditos de Yappy Comercial. Ejecutar después de 002.
begin;
set local search_path = pg_catalog, alheir;
create table if not exists alheir.yappy_receipts (
  transaction_id text primary key,
  ticket_id text not null unique references alheir.tickets(id),
  amount numeric(12,2) not null check (amount > 0),
  paid_at timestamptz not null,
  verified_at timestamptz not null default now()
);
alter table alheir.yappy_receipts enable row level security;
revoke all on alheir.yappy_receipts from public, anon, authenticated, service_role;
create unique index if not exists yappy_reference on alheir.tickets ((document#>>'{yappy,reference}'))
 where document ? 'yappy';

-- No admitir un cambio manual del estado financiero ni un retroceso tras el abono.
create or replace function alheir.protect_yappy() returns trigger
language plpgsql set search_path=pg_catalog,alheir as $$
begin
 if old.document ? 'yappy' then
   if old.document->'yappy' is distinct from new.document->'yappy'
      or old.document->'totals' is distinct from new.document->'totals'
      or ((new.document->>'stage')::int > 0) is distinct from
        (exists(select from yappy_receipts where ticket_id=old.id))
      or ((new.document->>'stage')::int > 0 and (new.document->>'cancelled')::boolean)
   then raise exception 'Yappy: protected payment' using errcode='P0421'; end if;
 end if;
 return new;
end $$;
revoke all on function alheir.protect_yappy() from public,anon,authenticated,service_role;
create or replace trigger yappy_payment_guard before update of document on alheir.tickets
 for each row execute function alheir.protect_yappy();

-- Solo el servidor consulta el movimiento en Yappy. Nunca se acepta un comprobante del navegador.
create or replace function public.alheir_yappy(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,alheir as $$
declare
 t tickets; s sessions; a staff; y jsonb; credit jsonb:=p->'credit';
 total numeric; paid timestamptz; reference text; tx text:=credit->>'id';
begin
 if op='yappy_ready' then return 'true'::jsonb; end if;
 if op not in ('yappy_order','yappy_settle') or op is null then raise insufficient_privilege; end if;
 select * into s from sessions where hash=p->>'session' and expires>clock_timestamp();
 if not found then raise insufficient_privilege; end if;
 if s.employee is not null then
   select * into a from staff where id=s.employee and active for share;
   if not can_access(a,'payments') or not can_access(a,'orders') then raise insufficient_privilege; end if;
 end if;
 select * into t from tickets where id=p->>'id' and id like 'PA-%' for update;
 if not found or (a.id is null and t.owner is distinct from coalesce(s.customer,s.guest))
     or not exists(select from sessions where hash=s.hash and expires>clock_timestamp())
 then raise insufficient_privilege; end if;
 y:=t.document->'yappy';
 reference:=y->>'reference';
 total:=(t.document#>>'{totals,total}')::numeric;
 if y is null or t.document#>>'{customer,Pago}' is distinct from 'Yappy' or
    coalesce((t.document->>'cancelled')::boolean,false) or reference is null or total is null
 then raise exception 'Invalid payment' using errcode='P0409'; end if;
 if (t.document->>'stage')::int>0 then
   return jsonb_build_object('paid',true);
 end if;
 if op='yappy_order' then
   return jsonb_build_object('paid',false,'staff',a.id is not null,'amount',total,'created',t.created,'reference',reference,'alias',y->>'alias');
 end if;
 paid:=(credit->>'paidAt')::timestamptz;
 if tx is null or length(tx) not between 1 and 128 or paid is null or paid<t.created or paid>clock_timestamp()+interval '5 minutes'
    or credit->>'status' is distinct from 'COMPLETED' or credit->>'role' is distinct from 'CREDIT'
    or credit->>'currency' is distinct from 'USD' or (credit->>'amount')::numeric is distinct from total
    or credit->>'reference' is distinct from reference or credit->>'alias' is distinct from y->>'alias'
 then raise exception 'Unmatched credit' using errcode='P0422'; end if;
 insert into yappy_receipts(transaction_id,ticket_id,amount,paid_at) values(tx,t.id,total,paid)
 on conflict do nothing;
 if not found then raise exception 'Credit already used' using errcode='P0422'; end if;
 update tickets set document=jsonb_set(document,'{stage}','1'::jsonb) where id=t.id;
 perform audit(a,'Pago verificado por Yappy','Pagos',t.id||' · '||reference);
 return jsonb_build_object('paid',true);
end $$;
revoke all on function public.alheir_yappy(text,jsonb) from public, anon, authenticated;
grant execute on function public.alheir_yappy(text,jsonb) to service_role;
commit;
-- Alheir · Botón de Pago Yappy V2. Requiere 003_yappy.sql.
begin;
set local search_path = pg_catalog, alheir;
create table if not exists alheir.yappy_attempts (
  order_id text primary key check (order_id ~ '^[A-Z0-9]{15}$'),
  ticket_id text not null references alheir.tickets(id),
  amount numeric(12,2) not null check (amount > 0),
  transaction_id text unique,
  status text not null check (status in ('creating','aborted','pending','E','R','C','X')),
  created timestamptz not null default clock_timestamp(),
  finished timestamptz
);
create unique index if not exists yappy_one_payment on alheir.yappy_attempts(ticket_id)
 where status in ('creating','pending','E');
alter table alheir.yappy_attempts enable row level security;
revoke all on alheir.yappy_attempts from public, anon, authenticated, service_role;

-- Complementa la protección de 003: ni los abonos del directorio ni el panel
-- pueden liquidar un pedido del botón. No reponer stock durante un cobro.
create or replace function alheir.guard_button() returns trigger
language plpgsql set search_path=pg_catalog,alheir as $$
begin
 if old.document#>>'{yappy,mode}'='button' and (
   ((new.document->>'stage')::int>0 and not exists(
      select from yappy_attempts where ticket_id=old.id and status='E'))
   or ((new.document->>'cancelled')::boolean and exists(
      select from yappy_attempts where ticket_id=old.id and
        (status='pending' or (status='creating' and created>clock_timestamp()-interval '90 seconds'))))
 ) then raise exception 'Protected button payment' using errcode='P0421'; end if;
 return new;
end $$;
revoke all on function alheir.guard_button() from public,anon,authenticated,service_role;
create or replace trigger yappy_button_guard before update of document on alheir.tickets
 for each row execute function alheir.guard_button();

create or replace function public.alheir_yappy_button(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,alheir as $$
declare
 t tickets; attempt yappy_attempts; ref text:=p->>'id'; oid text:=p->>'orderId';
 outcome text:=p->>'status'; tx text:=p->>'transactionId'; total numeric;
begin
 if op='button_ready' then return 'true'::jsonb; end if;
 if op in ('button_attach','button_abort','button_ipn') then
   select ticket_id into ref from yappy_attempts where order_id=oid;
 elsif op not in ('button_begin','button_status') or op is null then raise insufficient_privilege;
 end if;
 -- Orden de bloqueo uniforme para el panel, intentos simultáneos e IPN.
 select * into t from tickets where id=ref and id like 'PA-%' for update;
 if not found then raise insufficient_privilege; end if;
 if op in ('button_begin','button_status') and not exists (
   select from sessions s where s.hash=p->>'session' and s.expires>clock_timestamp()
     and t.owner=coalesce(s.customer,s.employee,s.guest)
 ) then raise insufficient_privilege; end if;
 total:=(t.document#>>'{totals,total}')::numeric;
 if t.document#>>'{yappy,mode}' is distinct from 'button'
    or t.document#>>'{customer,Pago}' is distinct from 'Yappy'
    or t.document#>>'{yappy,environment}' is distinct from p->>'environment'
    or coalesce(total,0)<=0 then raise exception 'Invalid order' using errcode='P0409'; end if;
 if op in ('button_begin','button_status') then
   -- Antes de attach el servidor aún no entregó un token al comprador.
   -- Un cobro ya entregado solo puede desbloquearse mediante IPN firmado.
   update yappy_attempts set status='aborted',finished=clock_timestamp()
     where ticket_id=ref and status='creating' and created<=clock_timestamp()-interval '90 seconds';
   if op='button_status' then
     return jsonb_build_object('status',case
       when (t.document->>'cancelled')::boolean then 'cancelled'
       when exists(select from yappy_attempts where ticket_id=ref and status='creating') then 'pending'
       else coalesce(t.document->>'yappyStatus','ready') end);
   end if;
 end if;
 if op<>'button_begin' then
   select * into attempt from yappy_attempts where order_id=oid and ticket_id=ref for update;
   if not found or attempt.amount<>total then raise insufficient_privilege; end if;
   if op='button_ipn' and attempt.status=outcome and outcome in ('E','R','C','X')
     then return 'true'::jsonb; end if;
 end if;
 if coalesce((t.document->>'cancelled')::boolean,false) or t.document->>'stage' is distinct from '0'
   then raise exception 'Closed order' using errcode='P0409'; end if;
 if op='button_begin' then
   insert into yappy_attempts(order_id,ticket_id,amount,status) values(oid,ref,total,'creating')
     on conflict do nothing;
   if not found then raise exception 'Already started' using errcode='P0409'; end if;
   return t.document->'totals';
 elsif op='button_abort' and attempt.status='creating' then
   update yappy_attempts set status='aborted',finished=clock_timestamp() where order_id=oid;
 elsif op='button_attach' and attempt.status='creating' and length(tx) between 1 and 128
       and attempt.created>clock_timestamp()-interval '90 seconds' then
   update yappy_attempts set transaction_id=tx,status='pending' where order_id=oid;
   update tickets set document=document||jsonb_build_object('yappyStatus','pending','yappyOrderId',oid) where id=ref;
 elsif op='button_ipn' and attempt.status='pending' and outcome in ('E','R','C','X')
       and t.document->>'yappyOrderId'=oid then
   update yappy_attempts set status=outcome,finished=clock_timestamp() where order_id=oid;
   if outcome='E' then
     insert into yappy_receipts(transaction_id,ticket_id,amount,paid_at)
       values(attempt.transaction_id,ref,total,clock_timestamp());
   end if;
   update tickets set document=document||jsonb_build_object('yappyStatus',outcome,
     'stage',case when outcome='E' then 1 else 0 end) where id=ref;
   perform audit(null::staff,case outcome when 'E' then 'Pago verificado por Yappy'
     when 'R' then 'Pago rechazado' when 'C' then 'Pago cancelado' else 'Pago expirado' end,
     'Pagos',ref||' · '||oid);
 else raise exception 'Invalid transition' using errcode='P0409';
 end if;
 return 'true'::jsonb;
end $$;
revoke all on function public.alheir_yappy_button(text,jsonb) from public, anon, authenticated;
grant execute on function public.alheir_yappy_button(text,jsonb) to service_role;
commit;
-- Ejecutar después de 003 y 004. No escribe en la tabla de cobros privados.
begin;
set local search_path=pg_catalog,alheir;
do $$
declare
  sku constant text := 'ALH-YAPPY-01';
  existing jsonb;
  catalog jsonb;
begin
  if to_regprocedure('public.alheir_yappy_button(text,jsonb)') is null
    or to_regclass('alheir.yappy_receipts') is null then
    raise exception 'Ejecuta primero las migraciones 003 y 004 de Yappy.';
  end if;
  select products into strict catalog from shop for update;
  select item into existing from jsonb_array_elements(catalog) item
    where item->>'id'=sku or item->>'sku'=sku;
  if existing is not null then
    if not (existing @> '{"id":"ALH-YAPPY-01","sku":"ALH-YAPPY-01","price":0.01,"name":"Producto de prueba"}') then
      raise exception 'El SKU ALH-YAPPY-01 ya está ocupado. No se realizaron cambios.';
    end if;
    return;
  end if;
  update shop set revision=revision+1,products=products || jsonb_build_array(
    jsonb_build_object(
      'id',sku,'sku',sku,'mpn',sku,'name','Producto de prueba',
      'brand','Alheir','category','Software','sub','Licencias',
      'price',0.01,'stock',10,'warehouse','Propia','inventory','Disponible',
      'short','Pago real de B/.0.01 con Yappy',
      'description','Producto de prueba para verificar el pago con Yappy Comercial. El cobro es real. No incluye entrega física ni licencia.',
      'specs','{"Pago":"Yappy","Cantidad":"Una unidad por pedido"}'::jsonb,
      'variants','[]'::jsonb,'images','["/img/centavo.svg"]'::jsonb,
      'warranty','Sin entrega física','related','[]'::jsonb,
      'tags','["prueba","yappy","centavo"]'::jsonb,'date',current_date,
      'featured',false
    )) where id=true;
end $$;
commit;
