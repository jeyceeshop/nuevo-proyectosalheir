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
