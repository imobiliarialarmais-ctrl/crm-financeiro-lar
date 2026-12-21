revoke execute on function public.novo_usuario() from public, anon, authenticated;
revoke execute on function public.auditar() from public, anon, authenticated;
revoke execute on function public.meu_papel() from public, anon;
revoke execute on function public.pode(text[]) from public, anon;
grant execute on function public.meu_papel() to authenticated;
grant execute on function public.pode(text[]) to authenticated;
drop extension if exists pg_net;
create extension if not exists pg_net with schema extensions;
