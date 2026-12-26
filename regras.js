// Regras de negócio do CRM (sem tela). Funciona no navegador e no Node (para testes).
(function (root) {
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parse = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dias = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const ymOf = (s) => String(s).slice(0, 7);
  const ymAdd = (ym, n) => { const d = parse(ym + "-01"); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
  const diaNoMes = (ym, dia) => { const d = parse(ym + "-01"); const ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return ym + "-" + pad(Math.min(+dia || 1, ult)); };
  const meses = (de, ate) => { const a = parse(de), b = parse(ate); return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); };
  const r2 = (v) => Math.round((+v || 0) * 100) / 100;
  const brl = (v) => (+v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const br = (s) => (s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "—");
  const brAno = (s) => (s ? br(s) + "/" + s.slice(0, 4) : "—");
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const ymNome = (ym) => MES[+ym.slice(5, 7) - 1] + " de " + ym.slice(0, 4);

  // locação ativa no mês de competência
  // contrato encerrado/cancelado no Imobzi não entra do mês atual em diante (o histórico continua pelas datas)
  const encerrada = (l) => /^(ended|canceled|cancelled|finished)$/.test(l.status || "");
  const ativaEm = (l, ym) => (!l.inicio || ymOf(l.inicio) <= ym) && (!l.fim || ymOf(l.fim) >= ym) && !(encerrada(l) && ym >= iso(new Date()).slice(0, 7));

  // Faturas pagas/abertas: status do Imobzi (paid, pending, overdue, partially_paid, canceled…)
  const paga = (f) => !!f && (f.status === "paid" || !!f.pago_em);
  const cancelada = (f) => !!f && /cancel|deleted|expired/.test(f.status || "");

  function faturaDoMes(faturas, locId, ym) {
    const fs = faturas.filter((f) => f.locacao_id === locId && !cancelada(f) && f.vencimento && ymOf(f.vencimento) === ym);
    return fs.sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))[0] || null;
  }

  // Repasse de uma locação num mês: taxa normal, taxa do 1º aluguel ou taxa de aniversário.
  function repasse(l, ym, ctx) {
    const cfg = ctx.cfg || {};
    const rc = cfg.repasse || { dias_apos_vencimento: 10, taxa_aniversario_pct: 50, cobrar_aniversario: true };
    const venc = diaNoMes(ym, l.dia_vencimento || (l.inicio ? +l.inicio.slice(8, 10) : 10));
    const dataRepasse = l.dia_repasse ? (+l.dia_repasse > +l.dia_vencimento ? diaNoMes(ym, l.dia_repasse) : diaNoMes(ymAdd(ym, 1), l.dia_repasse)) : addD(venc, +rc.dias_apos_vencimento || 10);
    const grupo = l.dia_repasse ? `Repasse dia ${l.dia_repasse} (venc. ${l.dia_vencimento})` : `Vencimento dia ${l.dia_vencimento}`;
    const aluguel = +l.aluguel || 0;
    let taxa = r2((aluguel * (+l.taxa_adm_pct || 0)) / 100), taxaTipo = `Adm. ${+l.taxa_adm_pct || 0}%`;
    const idade = l.inicio ? meses(l.inicio.slice(0, 7) + "-01", ym + "-01") : -1;
    if (idade === 0 && +l.taxa_1o_aluguel > 0) { taxa = r2(l.taxa_1o_aluguel); taxaTipo = "1º aluguel"; }
    else if (rc.cobrar_aniversario && idade > 0 && idade % 12 === 0) { taxa = r2((aluguel * (+rc.taxa_aniversario_pct || 0)) / 100); taxaTipo = `Aniversário ${rc.taxa_aniversario_pct}%`; }
    const rep = (ctx.repasses || []).find((r) => r.locacao_id === l.id && ymOf(r.competencia) === ym) || null;
    const manut = (ctx.manutencoes || []).filter((m) => m.locacao_id === l.id && m.descontar_repasse && m.competencia_desconto && ymOf(m.competencia_desconto) === ym && m.status !== "cancelada");
    const manutV = r2(manut.reduce((s, m) => s + (+m.valor || 0), 0));
    const creditos = r2(rep?.outros_creditos || 0), descontos = r2(rep?.descontos || 0);
    const fat = faturaDoMes(ctx.faturas || [], l.id, ym);
    const hoje = ctx.hoje;
    let pagto = "aberto";
    if (paga(fat)) pagto = "pago"; else if (!fat && venc < hoje) pagto = "sem_fatura"; else if ((fat?.vencimento || venc) < hoje) pagto = "atrasado";
    const status = rep?.status || "pendente";
    return {
      l, ym, venc, dataRepasse, grupo, aluguel, taxa, taxaTipo, creditos, descontos, manutV, manut,
      aRepassar: r2(aluguel + creditos - taxa - descontos - manutV),
      fat, pagto, pagoEm: fat?.pago_em || null, rep, status,
      nf: rep?.nf_status || "pendente",
      atrasado: status === "pendente" && pagto === "pago" && dataRepasse < hoje,
    };
  }

  // Cobrança: valor atualizado com multa e juros pró-rata, etapa pela quantidade de dias.
  function cobranca(f, cfg, hoje) {
    const c = cfg.cobranca || { multa_pct: 10, juros_mes_pct: 1, aviso_formal_dias: 15 };
    const d = Math.max(0, dias(f.vencimento, hoje));
    const base = +f.valor || 0;
    const multa = d > 0 ? r2((base * (+c.multa_pct || 0)) / 100) : 0;
    const juros = r2(((base * (+c.juros_mes_pct || 0)) / 100) * (d / 30));
    const etapa = d === 0 ? "a vencer" : d <= 5 ? "1º aviso" : d <= (+c.aviso_formal_dias || 15) ? "2º aviso" : "aviso formal / garantia";
    return { dias: d, base, multa, juros, total: r2(base + multa + juros), etapa };
  }

  // Comissão de captação: manual ("300" ou "5%") ou pela regra (atendente valor fixo, corretor % do aluguel).
  function comissao(c, cfg) {
    const k = cfg.comissao || { atendente_valor: 200, corretor_pct: 25 };
    const m = String(c.comissao_manual || "").trim().replace(",", ".");
    if (m) return m.endsWith("%") ? { valor: r2(((+c.valor || 0) * parseFloat(m)) / 100), regra: `${parseFloat(m)}% do valor` } : { valor: r2(parseFloat(m) || 0), regra: "valor manual" };
    if (c.captacao === "atendente") return { valor: r2(k.atendente_valor), regra: "regra do atendente" };
    if (c.captacao === "corretor") return { valor: r2(((+c.valor || 0) * (+k.corretor_pct || 0)) / 100), regra: `${k.corretor_pct}% do valor` };
    return { valor: 0, regra: "imobiliária" };
  }

  // Bônus de meta por pessoa que fechou locações no mês.
  function metas(conquistados, cfg) {
    const k = cfg.comissao || { meta_locacoes: 5, bonus_meta: 50 };
    const por = {};
    conquistados.filter((c) => c.tipo === "locacao" && c.fechado_por).forEach((c) => (por[c.fechado_por] = (por[c.fechado_por] || 0) + 1));
    return Object.entries(por).map(([p, n]) => ({ pessoa: p, locacoes: n, meta: +k.meta_locacoes, bateu: n >= +k.meta_locacoes, bonus: n >= +k.meta_locacoes ? r2(n * +k.bonus_meta) : 0 }));
  }

  // Linha digitável ou código de barras → valor e vencimento.
  function lerBoleto(txt) {
    const d = String(txt || "").replace(/\D/g, "");
    const venc = (f) => (f ? addD("2025-02-22", f - 1000) : ""); // fator de vencimento (nova base desde 22/02/2025)
    if (d.length === 47) return { valor: +d.slice(37, 47) / 100 || "", venc: venc(+d.slice(33, 37)), tipo: "banco" };
    if (d.length === 44 && d[0] !== "8") return { valor: +d.slice(9, 19) / 100 || "", venc: venc(+d.slice(5, 9)), tipo: "banco" };
    if (d.length === 48 && d[0] === "8") { const bc = [0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join(""); return { valor: +bc.slice(4, 15) / 100 || "", venc: "", tipo: "concessionária" }; }
    if (d.length === 44 && d[0] === "8") return { valor: +d.slice(4, 15) / 100 || "", venc: "", tipo: "concessionária" };
    return null;
  }

  root.R = { pad, iso, parse, addD, dias, ymOf, ymAdd, diaNoMes, meses, r2, brl, br, brAno, ymNome, ativaEm, paga, cancelada, faturaDoMes, repasse, cobranca, comissao, metas, lerBoleto };
  if (typeof module !== "undefined") module.exports = root.R;
})(typeof window !== "undefined" ? window : globalThis);
