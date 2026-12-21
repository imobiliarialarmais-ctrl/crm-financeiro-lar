// Sincroniza locações e faturas do Imobzi para o CRM.
// Chamada pela rotina agendada (a cada 3 horas) ou pelo botão "Atualizar agora" (admin/financeiro).
// Nunca apaga o que foi lançado no CRM (repasses, descontos, cobranças, comissões).
import { admin, autorizar, cors, dia, imobzi, json, num, pick } from "./imobzi.ts";

async function todas(path: string, key: string, qs: Record<string, unknown>, paginacao: "cursor" | "next_page") {
  const out: any[] = [];
  let cursor: string | null = null, page = 1;
  for (let i = 0; i < 200; i++) {
    const q = { ...qs, limit: 50, ...(paginacao === "cursor" ? (cursor ? { cursor } : {}) : page > 1 ? { page } : {}) };
    const r = await imobzi(path, { qs: q });
    const lote = Array.isArray(r) ? r : r?.[key] || [];
    out.push(...lote);
    if (!lote.length) break;
    if (paginacao === "cursor") { cursor = r?.cursor || null; if (!cursor) break; }
    else { if (r?.next_page == null) break; page++; }
  }
  return out;
}

function mapLocacao(l: any) {
  const id = String(pick(l, "db_id", "lease_id", "id"));
  const dv = num(pick(l, "due_day", "payment_day"));
  const inicio = dia(pick(l, "start_at", "start_date", "beginning_date"));
  return {
    id,
    codigo: String(pick(l, "code", "lease_code", "db_id") ?? ""),
    imovel_codigo: String(pick(l, "property.code", "property_code", "property.db_id") ?? ""),
    imovel: pick(l, "property.address_complete", "property.address", "property.full_address", "property_address", "property.name", "property.title"),
    proprietario: pick(l, "owners.0.name", "beneficiaries.0.name", "beneficiaries.0.contact.name", "owners.0.contact.name", "landlords.0.name", "owner.name", "owner_name"),
    proprietario_pix: pick(l, "beneficiaries.0.split_pix.pix_key", "beneficiaries.0.bank_data.pix_key", "owners.0.pix_key"),
    inquilino: pick(l, "tenants.0.name", "tenants.0.contact.name", "tenant.name", "tenant_name"),
    inquilino_whatsapp: pick(l, "tenants.0.phone", "tenants.0.cellphone", "tenants.0.phones.0.number", "tenant.phone"),
    aluguel: num(pick(l, "value", "rent_value", "lease_value", "rent_amount")) ?? 0,
    taxa_adm_pct: num(pick(l, "management_fee.percent", "administration_fee", "fee_percentage")) ?? 10,
    taxa_1o_aluguel: num(pick(l, "management_fee.first_rent_value", "first_rent_fee")) ?? 0,
    dia_vencimento: dv ?? (inicio ? Number(inicio.slice(8, 10)) : null),
    garantia: pick(l, "guarantee.guarantee_type", "guarantee_type", "guarantee.type"),
    inicio,
    fim: dia(pick(l, "end_at", "end_date", "finish_date")),
    status: pick(l, "status", "situation"),
    raw: l,
    sincronizado_em: new Date().toISOString(),
  };
}

function mapFatura(f: any) {
  const venc = dia(pick(f, "due_date", "expiration_date", "due_at"));
  return {
    id: String(pick(f, "invoice_id", "db_id", "id")),
    locacao_id: pick(f, "contract.db_id", "lease_id", "lease.db_id") != null ? String(pick(f, "contract.db_id", "lease_id", "lease.db_id")) : null,
    competencia: dia(pick(f, "reference_date", "competence", "reference_month")) || (venc ? venc.slice(0, 8) + "01" : null),
    vencimento: venc,
    valor: num(pick(f, "total_value", "value", "amount")),
    valor_pago: num(pick(f, "paid_value", "total_paid")),
    pago_em: dia(pick(f, "paid_at", "payment_date", "paid_date")),
    status: pick(f, "status"),
    boleto_url: pick(f, "invoice_url", "bank_slip_url"),
    raw: f,
    sincronizado_em: new Date().toISOString(),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const neg = await autorizar(req, ["admin", "financeiro"]);
  if (neg) return json({ erro: neg }, 401);
  const sb = admin();
  const { data: log } = await sb.from("sync_log").insert({}).select("id").single();
  try {
    const leases = await todas("/v1/leases", "leases", { smart_list: "active" }, "cursor");
    const locacoes = leases.map(mapLocacao).filter((l) => l.id && l.id !== "null");
    for (let i = 0; i < locacoes.length; i += 200) {
      const { error } = await sb.from("locacoes").upsert(locacoes.slice(i, i + 200));
      if (error) throw error;
    }
    const hoje = new Date();
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 6, 1).toISOString().slice(0, 10);
    const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 3, 0).toISOString().slice(0, 10);
    const inv = await todas("/v1/invoices", "invoices", { start_at: ini, end_at: fim, status: "all" }, "next_page");
    const ids = new Set(locacoes.map((l) => l.id));
    const faturas = inv.map(mapFatura).filter((f) => f.id && f.id !== "null").map((f) => ({ ...f, locacao_id: f.locacao_id && ids.has(f.locacao_id) ? f.locacao_id : null }));
    for (let i = 0; i < faturas.length; i += 200) {
      const { error } = await sb.from("faturas").upsert(faturas.slice(i, i + 200));
      if (error) throw error;
    }
    const contagens = { locacoes: locacoes.length, faturas: faturas.length, faturas_sem_locacao: faturas.filter((f) => !f.locacao_id).length };
    await sb.from("sync_log").update({ fim: new Date().toISOString(), ok: true, contagens, mensagem: "ok" }).eq("id", log!.id);
    return json({ ok: true, ...contagens });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await sb.from("sync_log").update({ fim: new Date().toISOString(), ok: false, mensagem: msg }).eq("id", log!.id);
    return json({ ok: false, erro: msg }, 500);
  }
});
