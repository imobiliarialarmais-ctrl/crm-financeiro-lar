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
    else { const total = Number(r?.count ?? 0); if (!r?.next_page && !(total && out.length < total)) break; page++; }
  }
  return out;
}

const nome = (c: any) => c ? (c.fullname || c.name || [c.firstname, c.lastname].filter(Boolean).join(" ") || null) : null;
const fone = (c: any) => { const p = Array.isArray(c?.phone) ? c.phone[0] : c?.phone; return p ? (typeof p === "string" ? p : p.number || p.number_plain || null) : null; };
function endereco(p: any) {
  if (!p) return null;
  let a = String(p.address || "");
  if (p.city) { const i = a.indexOf(", " + p.city); if (i > 0) a = a.slice(0, i); }
  if (p.address_complement && !a.includes(p.address_complement)) a += " - " + p.address_complement;
  return [a, p.neighborhood].filter(Boolean).join(" · ") || null;
}

function mapLocacao(l: any) {
  const tenants = Array.isArray(l.tenants) ? l.tenants : [];
  const pagador = tenants.find((t: any) => t.payer) || tenants[0];
  const donos = (Array.isArray(l.owners) && l.owners.length ? l.owners : Array.isArray(l.property?.owners) && l.property.owners.length ? l.property.owners : l.beneficiaries || []);
  const id = String(pick(l, "db_id", "lease_id", "id"));
  const dv = num(pick(l, "due_day", "payment_day"));
  const inicio = dia(pick(l, "start_at", "start_date", "beginning_date"));
  return {
    id,
    codigo: String(pick(l, "code", "lease_code", "db_id") ?? ""),
    imovel_codigo: String(pick(l, "property.code", "property_code", "property.db_id") ?? ""),
    imovel: endereco(l.property) ?? pick(l, "property.address", "property.name"),
    proprietario: donos.map(nome).filter(Boolean).join(" e ") || null,
    proprietario_pix: pick(l, "beneficiaries.0.split_pix.pix_key", "beneficiaries.0.bank_data.pix_key", "owners.0.pix_key"),
    inquilino: tenants.map(nome).filter(Boolean).join(" e ") || null,
    inquilino_whatsapp: fone(pagador),
    aluguel: num(pick(l, "value", "rent_value", "lease_value", "rent_amount")) ?? 0,
    taxa_adm_pct: num(pick(l, "management_fee.percent", "administration_fee", "fee_percentage")) ?? 10,
    taxa_1o_aluguel: num(pick(l, "management_fee.first_rent_value", "first_rent_fee")) ?? 0,
    dia_vencimento: dv ?? (inicio ? Number(inicio.slice(8, 10)) : null),
    garantia: pick(l, "guarantee.guarantee_type", "guarantee_type", "guarantee.type"),
    inicio,
    fim: dia(pick(l, "termination_date")) || dia(pick(l, "end_at", "end_date", "finish_date")),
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
    locacao_codigo: pick(f, "lease.code", "contract.code") != null ? String(pick(f, "lease.code", "contract.code")) : null,
    pagador: nome(f.contact),
    pagador_whatsapp: fone(f.contact),
    imovel: endereco(f.property),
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
    // faturas trazem o código do contrato (lease.code); liga pelo id ou pelo código
    const ids = new Set(locacoes.map((l) => l.id));
    const porCodigo = new Map(locacoes.map((l) => [l.codigo, l.id]));
    const faturas = inv.map(mapFatura).filter((f) => f.id && f.id !== "null").map(({ locacao_codigo, ...f }) => ({ ...f, locacao_id: f.locacao_id && ids.has(f.locacao_id) ? f.locacao_id : (locacao_codigo && porCodigo.get(locacao_codigo)) || null }));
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
