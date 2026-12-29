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
