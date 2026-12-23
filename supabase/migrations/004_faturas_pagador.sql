-- Faturas guardam o pagador e o imóvel vindos do Imobzi (para faturas sem contrato ativo).
alter table public.faturas add column if not exists pagador text, add column if not exists pagador_whatsapp text, add column if not exists imovel text;
