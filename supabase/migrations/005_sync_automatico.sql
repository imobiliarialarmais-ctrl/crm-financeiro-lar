-- Atualização automática com o Imobzi a cada 3 horas.
-- O token é gerado aqui mesmo e fica no cofre (vault); a função imobzi-sync confere pelo cron_token_valido().
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_token', 'Token da rotina automática do Imobzi')
where not exists (select 1 from vault.secrets where name = 'cron_token');

create or replace function public.cron_token_valido(t text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'cron_token' and decrypted_secret = t);
$$;
revoke execute on function public.cron_token_valido(text) from public, anon, authenticated;
grant execute on function public.cron_token_valido(text) to service_role;

select cron.unschedule('imobzi-sync') where exists (select 1 from cron.job where jobname = 'imobzi-sync');
select cron.schedule('imobzi-sync', '7 */3 * * *', $$
  select net.http_post(
    url := 'https://royorgvwjntbcmxduhrp.supabase.co/functions/v1/imobzi-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_token')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$$);
