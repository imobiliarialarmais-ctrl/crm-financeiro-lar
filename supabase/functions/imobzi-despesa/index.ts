// Lança uma conta do CRM como despesa no Imobzi (Finanças > Lançamentos), na data de vencimento.
// Também lista as contas financeiras do Imobzi, para escolher em qual conta as despesas entram.
// Corpo: { acao: "lancar", conta_id } | { acao: "contas_financeiras" }
import { admin, autorizar, cors, imobzi, json, pick } from "./imobzi.ts";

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
    if (body.acao !== "lancar" || !body.conta_id) return json({ erro: "ação inválida" }, 400);

    const { data: conta, error } = await sb.from("contas").select("*").eq("id", body.conta_id).single();
    if (error || !conta) return json({ erro: "conta não encontrada" }, 404);
    if (conta.imobzi_transacao_id) return json({ ok: true, ja_lancada: true, id: conta.imobzi_transacao_id });
    const { data: cfg } = await sb.from("config").select("valor").eq("chave", "imobzi").single();
    const contaFin = cfg?.valor?.conta_financeira_id;
    if (!contaFin) throw new Error("Escolha em Regras qual conta financeira do Imobzi recebe as despesas.");

    const desc = [conta.descricao, conta.fornecedor].filter(Boolean).join(" · ");
    const payload: Record<string, unknown> = {
      transaction_type: "expense",
      value: Number(conta.valor),
      due_date: conta.vencimento,
      description: desc,
      observation: "Lançado pelo CRM financeiro Lar+",
      account: { db_id: Number(contaFin) },
      paid: conta.status === "paga",
      ...(conta.linha_digitavel ? { bar_code: String(conta.linha_digitavel).replace(/\D/g, "") } : {}),
      ...(conta.status === "paga" ? { payment_method: "boleto", paid_at: conta.pago_em || conta.vencimento } : {}),
    };
    const r = await imobzi("/v1/financial/transactions", { method: "POST", body: payload });
    const id = String(pick(r, "db_id", "transaction_id", "id", "transactions.0.db_id") ?? "");
    await sb.from("contas").update({ imobzi_transacao_id: id || "lançada", imobzi_erro: null, status: conta.status === "a_lancar" ? "lancada" : conta.status }).eq("id", conta.id);
    return json({ ok: true, id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (body.conta_id) await sb.from("contas").update({ imobzi_erro: msg.slice(0, 500) }).eq("id", body.conta_id);
    return json({ ok: false, erro: msg }, 500);
  }
});
