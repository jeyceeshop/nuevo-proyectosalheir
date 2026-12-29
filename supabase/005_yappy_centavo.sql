-- Cobro privado de un centavo. Requiere el portal 001 + 002.
-- Independiente de los pedidos y de las migraciones de venta pública.
begin;
set local search_path=pg_catalog,alheir;
create table if not exists alheir.yappy_centavo (
  order_id text primary key check(order_id ~ '^[A-Z0-9]{14}$'),
  owner_id uuid not null references alheir.staff(id),
  owner_version int not null,
  access_hash text unique check(access_hash ~ '^[a-f0-9]{64}$'),
  created timestamptz not null default clock_timestamp(),
  started timestamptz,
  finished timestamptz,
  transaction_id text unique,
  amount numeric(3,2) not null default 0.01 check(amount=0.01),
  status text not null default 'ready' check(status in ('ready','creating','pending','aborted','E','R','C','X'))
);
-- Como máximo un cobro confirmado, incluso entre pestañas o sesiones distintas.
create unique index if not exists yappy_centavo_unico on alheir.yappy_centavo((true))
 where status in ('ready','creating','pending','E');
alter table alheir.yappy_centavo enable row level security;
revoke all on alheir.yappy_centavo from public,anon,authenticated,service_role;

create or replace function public.alheir_centavo(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,alheir as $$
declare
 a staff; c yappy_centavo; tok text:=p->>'session'; oid text:=p->>'orderId';
 outcome text:=p->>'status'; tx text:=p->>'transactionId';
begin
 if op in ('cent_open','cent_owner') then
   select f.* into a from staff f join sessions s on f.id=s.employee
     where s.hash=tok and s.expires>clock_timestamp() and f.active and f.owner for update of f;
   if not found then raise insufficient_privilege; end if;
   -- Sin token entregado, una preparación interrumpida puede retirarse.
   update yappy_centavo set status='aborted',finished=clock_timestamp(),access_hash=null
     where (status='creating' and started<clock_timestamp()-interval '90 seconds')
        or (status='ready' and (created<clock_timestamp()-interval '15 minutes' or owner_version<>a.version));
   if op='cent_owner' then
     select * into c from yappy_centavo order by created desc limit 1;
     return jsonb_build_object('status',coalesce(c.status,'none'),'orderId',c.order_id);
   end if;
   if p->>'next' is null or p->>'next'=tok then raise insufficient_privilege; end if;
   update yappy_centavo set status='aborted',access_hash=null,finished=clock_timestamp() where status='ready';
   insert into yappy_centavo(order_id,owner_id,owner_version,access_hash)
     values(oid,a.id,a.version,p->>'next') on conflict do nothing;
   if not found then raise exception 'Already initiated' using errcode='P0409'; end if;
   -- El componente externo se carga después de revocar la sesión del panel.
   delete from sessions where hash=tok and employee=a.id and expires>clock_timestamp();
   if not found then raise insufficient_privilege; end if;
   perform audit(a,'Apertura de cobro privado de B/.0.01 y cierre de sesión','Pagos',oid);
   return 'true'::jsonb;
 elsif op='cent_ipn' then
   select * into c from yappy_centavo where order_id=oid for update;
   if not found or outcome is null or outcome not in ('E','R','C','X') then raise insufficient_privilege; end if;
   if c.status=outcome then return 'true'::jsonb; end if;
   if c.status<>'pending' then raise exception 'Invalid payment' using errcode='P0409'; end if;
   update yappy_centavo set status=outcome,finished=clock_timestamp() where order_id=oid;
   perform audit(null::staff,case outcome when 'E' then 'Yappy confirmó B/.0.01'
      when 'C' then 'Cobro privado cancelado' when 'R' then 'Cobro privado rechazado'
      else 'Cobro privado expirado' end,'Pagos',oid);
   return 'true'::jsonb;
 end if;
 select y.* into c from yappy_centavo y join staff f on f.id=y.owner_id
   where y.access_hash=tok and y.created>clock_timestamp()-interval '15 minutes'
     and f.active and f.owner and f.version=y.owner_version for update of y;
 if not found then raise insufficient_privilege; end if;
 if op='cent_status' then
   return jsonb_build_object('orderId',c.order_id,'status',c.status);
 elsif op='cent_begin' and c.status='ready' then
   update yappy_centavo set status='creating',started=clock_timestamp() where order_id=c.order_id;
   return jsonb_build_object('orderId',c.order_id);
 elsif op='cent_attach' and c.order_id=oid and c.status='creating'
      and c.started>clock_timestamp()-interval '90 seconds' and length(tx) between 1 and 128 then
   update yappy_centavo set status='pending',transaction_id=tx where order_id=oid;
 elsif op='cent_abort' and c.order_id=oid and c.status='creating' then
   update yappy_centavo set status='aborted',finished=clock_timestamp() where order_id=oid;
 else raise exception 'Invalid transition' using errcode='P0409';
 end if;
 return 'true'::jsonb;
end $$;
revoke all on function public.alheir_centavo(text,jsonb) from public,anon,authenticated;
grant execute on function public.alheir_centavo(text,jsonb) to service_role;
commit;
