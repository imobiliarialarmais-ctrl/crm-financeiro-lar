// Lança uma conta do CRM como despesa no Imobzi (Finanças > Lançamentos), na data de vencimento.
// Também lista contas financeiras, categorias de despesa e contatos do Imobzi, para configurar em Regras.
// Corpo: { acao: "lancar", conta_id } | { acao: "contas_financeiras" } | { acao: "categorias" } | { acao: "contatos", texto }
import { admin, autorizar, cors, imobzi, json, pick } from "./imobzi.ts";

const contato = (c: any) => ({ db_id: String(pick(c, "db_id", "contact_id")), type: pick(c, "contact_type", "type") || "person", name: pick(c, "fullname", "name") });

async function buscarContatos(texto: string) {
  const r = await imobzi("/v1/contacts/search", { qs: { search_text: texto, contact_type: "all" } });
  return (r?.contacts || []).map(contato).filter((c: any) => c.db_id && c.db_id !== "null");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const neg = await autorizar(req, ["admin", "financeiro"]);
  if (neg) return json({ erro: neg }, 401);
  const sb = admin();
  const body = await req.json().catch(() => ({}));
  try {
    if (body.acao === "contas_financeiras") {
      const r = await imobzi("/v1/financial/accounts", { qs: { all_financial_accounts: true } });
      const lista = (Array.isArray(r) ? r : r?.accounts || []).map((a: any) => ({ id: String(pick(a, "db_id", "id")), nome: pick(a, "name", "description", "bank_name") }));
      return json({ ok: true, contas: lista });
    }
    if (body.acao === "categorias") {
      const r = await imobzi("/v1/financial/categories", { qs: { category_type: "expense" } });
      const lista = (Array.isArray(r) ? r : r?.categories || []).map((c: any) => ({ categoria: c.name, subcategoria: c.subcategory || null }));
      return json({ ok: true, categorias: lista });
    }
    if (body.acao === "contatos") {
      if (!String(body.texto || "").trim()) return json({ ok: true, contatos: [] });
      return json({ ok: true, contatos: (await buscarContatos(String(body.texto).trim())).slice(0, 20) });
    }
    if (body.acao !== "lancar" || !body.conta_id) return json({ erro: "ação inválida" }, 400);

    const { data: conta, error } = await sb.from("contas").select("*").eq("id", body.conta_id).single();
    if (error || !conta) return json({ erro: "conta não encontrada" }, 404);
    if (conta.imobzi_transacao_id) return json({ ok: true, ja_lancada: true, id: conta.imobzi_transacao_id });
    const { data: cfg } = await sb.from("config").select("valor").eq("chave", "imobzi").single();
    const ci = cfg?.valor || {};
    if (!ci.conta_financeira_id) throw new Error("Escolha em Regras qual conta financeira do Imobzi recebe as despesas.");

    // Contato (obrigatório no Imobzi): o fornecedor, se existir um único contato com esse nome; senão o contato padrão.
    let ct: any = null;
    if (conta.fornecedor) { const achados = await buscarContatos(conta.fornecedor); if (achados.length === 1) ct = achados[0]; }
    if (!ct && ci.contato_padrao?.db_id) ct = ci.contato_padrao;
    if (!ct) throw new Error(`Não achei "${conta.fornecedor || "o fornecedor"}" nos contatos do Imobzi. Escolha um contato padrão em Regras ou cadastre o fornecedor no Imobzi.`);
    const cat = ci.categorias?.[conta.categoria || "Outros"];

    const payload: Record<string, unknown> = {
      transaction_type: "expense",
      repeat_type: "unique",
      value: Number(conta.valor),
      due_date: conta.vencimento,
      description: [conta.descricao, conta.fornecedor].filter(Boolean).join(" · "),
      observation: "Lançado pelo CRM financeiro Lar+",
      account: { db_id: String(ci.conta_financeira_id) },
      contact: { db_id: ct.db_id, type: ct.type, name: ct.name },
      paid: conta.status === "paga",
      ...(cat?.categoria ? { category: cat.categoria, ...(cat.subcategoria ? { subcategory: cat.subcategoria } : {}) } : {}),
      ...(conta.linha_digitavel ? { bar_code: String(conta.linha_digitavel).replace(/\D/g, "") } : {}),
      ...(conta.status === "paga" ? { payment_method: "boleto", paid_at: conta.pago_em || conta.vencimento } : {}),
    };
    const r = await imobzi("/v1/financial/transactions", { method: "POST", body: payload });
    const id = String(pick(r, "transaction_id", "db_id", "id") ?? "");
    await sb.from("contas").update({ imobzi_transacao_id: id || "lançada", imobzi_erro: null, status: conta.status === "a_lancar" ? "lancada" : conta.status }).eq("id", conta.id);
    return json({ ok: true, id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (body.conta_id) await sb.from("contas").update({ imobzi_erro: msg.slice(0, 500) }).eq("id", body.conta_id);
    return json({ ok: false, erro: msg }, 500);
  }
});
