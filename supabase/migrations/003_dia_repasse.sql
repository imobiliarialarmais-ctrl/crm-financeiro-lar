-- Financeiro define o dia de repasse próprio de uma locação (único campo da carteira editado na CRM).
create or replace function public.definir_dia_repasse(p_id text, p_dia int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.pode(array['admin','financeiro']) then raise exception 'sem permissão'; end if;
  if p_dia is not null and (p_dia < 1 or p_dia > 31) then raise exception 'dia inválido'; end if;
  update public.locacoes set dia_repasse = p_dia where id = p_id;
end $$;
revoke execute on function public.definir_dia_repasse(text, int) from public, anon;
grant execute on function public.definir_dia_repasse(text, int) to authenticated;
