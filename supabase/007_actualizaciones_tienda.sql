-- Para una tienda existente. Solo actualiza la definición de alheir_rpc.
-- Conserva los permisos, las políticas y el control de revisiones.
begin;
set local search_path = pg_catalog, alheir;

do $patch$
declare
  original text := pg_get_functiondef('public.alheir_rpc(text,jsonb)'::regprocedure);
  fixed text;
begin
  -- Solo se reconocen las cuatro operaciones de las versiones 001 y 002.
  fixed := regexp_replace(original,
    $old$(update shop set (products=p->'products'|products=products_new|config=cfg),revision=revision\+1);$old$,
    $new$\1 where id=sh.id;$new$, 'g');
  fixed := replace(fixed, 'return to_jsonb(sh);',
    $marker$return to_jsonb(sh) || '{"scopedUpdates":true}'::jsonb;$marker$);

  if cardinality(string_to_array(fixed, 'update shop set ')) <> 5
     or cardinality(string_to_array(fixed, 'revision=revision+1 where id=sh.id;')) <> 5
     or position('"scopedUpdates":true' in fixed) = 0 then
    raise exception 'Versión de alheir_rpc no reconocida. No se aplicaron cambios.';
  end if;
  if fixed <> original then
    execute fixed;
  end if;
end $patch$;
commit;

select public.alheir_rpc('pricing','{}')->'scopedUpdates' as actualizaciones_seguras,
       public.alheir_yappy_button('button_ready','{}') as boton_disponible;
