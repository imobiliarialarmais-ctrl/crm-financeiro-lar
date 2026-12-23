// CRM Financeiro Lar+ · núcleo: login, navegação, utilitários e as telas de Visão geral, Repasse e Cobrança.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const { brl, br, brAno } = R;
  const hoje = () => R.iso(new Date());
  const st = { rota: "geral", ym: hoje().slice(0, 7), filtro: "todas", busca: "" };
  const V = {};
  const pode = (...p) => p.includes(D.perfil?.papel);

  // ---------- utilitários de tela ----------
  const toast = (t) => { const e = $("#toast"); e.textContent = t; e.style.display = "block"; clearTimeout(toast.h); toast.h = setTimeout(() => (e.style.display = "none"), 3200); };
  const tag = (t, k = "") => `<span class="tag ${k}">${esc(t)}</span>`;
  const kpi = (l, v, s, cls = "") => `<div class="kpi ${cls}"><span>${esc(l)}</span><b>${esc(v)}</b><small>${esc(s || "")}</small></div>`;
  const vazio = (t) => `<div class="vazio">${esc(t)}</div>`;
  const soma = (a, f) => R.r2(a.reduce((s, x) => s + (+f(x) || 0), 0));
  const loc = (id) => D.S.locacoes.find((l) => l.id === id);
  const fone = (t) => { const d = String(t || "").replace(/\D/g, ""); return d ? (d.length <= 11 ? "55" + d : d) : ""; };

  async function tentar(fn, ok) { try { await fn(); if (ok) toast(ok); render(); } catch (e) { console.error(e); toast("Erro: " + (e.message || e)); } }

  // Formulário em diálogo a partir de uma lista de campos.
  function form(titulo, campos, onOk, { extra = "", excluir = null, salvar = "Salvar" } = {}) {
    const f = $("#dlgf");
    f.innerHTML = `<h3>${esc(titulo)}</h3>${extra}<div class="row">${campos.map((c) => {
      const id = "f_" + c.k, w = c.wide ? ' class="wide"' : "";
      if (c.type === "select") return `<label${w}>${esc(c.l)}<select id="${id}">${c.opts.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(c.v ?? "") ? " selected" : ""}>${esc(t)}</option>`; }).join("")}</select></label>`;
      if (c.type === "check") return `<label class="ck${c.wide ? " wide" : ""}"><input type="checkbox" id="${id}"${c.v ? " checked" : ""}>${esc(c.l)}</label>`;
      if (c.type === "area") return `<label class="wide">${esc(c.l)}<textarea id="${id}" rows="${c.rows || 3}">${esc(c.v)}</textarea></label>`;
      if (c.type === "file") return `<label${w}>${esc(c.l)}<input type="file" id="${id}" accept="${c.accept || ""}"></label>`;
      return `<label${w}>${esc(c.l)}<input id="${id}" type="${c.type || "text"}" ${c.type === "number" ? 'step="any" inputmode="decimal"' : ""} value="${esc(c.v ?? "")}" ${c.req ? "required" : ""} placeholder="${esc(c.ph || "")}"></label>`;
    }).join("")}</div><p class="msg" id="f_msg"></p><div class="act">${excluir ? '<button type="button" class="esq" id="f_del">Excluir</button>' : ""}<button type="button" id="f_cancel">Cancelar</button><button class="pri">${esc(salvar)}</button></div>`;
    const d = $("#dlg"); d.showModal();
    $("#f_cancel").onclick = () => d.close();
    if (excluir) $("#f_del").onclick = async () => { if ($("#f_del").dataset.ok) { d.close(); await tentar(excluir, "Excluído"); } else { $("#f_del").dataset.ok = 1; $("#f_del").textContent = "Confirmar exclusão"; } };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const o = {};
      for (const c of campos) { const el = $("#f_" + c.k); o[c.k] = c.type === "check" ? el.checked : c.type === "file" ? el.files[0] || null : c.type === "number" ? (el.value === "" ? null : +el.value) : el.value.trim() || null; }
      const b = f.querySelector("button.pri"); b.disabled = true;
      try { await onOk(o); d.close(); render(); } catch (err) { $("#f_msg").textContent = err.message || String(err); b.disabled = false; }
    };
    return f;
  }

  // Exporta qualquer tabela para Excel (CSV com ; e acentos).
  function baixarCSV(nome, linhas) {
    if (!linhas.length) return toast("Nada para exportar");
    const cols = Object.keys(linhas[0]);
    const cel = (v) => { v = v ?? ""; if (typeof v === "number") return String(v).replace(".", ","); v = String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const csv = "\ufeff" + [cols.join(";"), ...linhas.map((r) => cols.map((c) => cel(r[c])).join(";"))].join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = nome + ".csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function copiar(txt) { try { await navigator.clipboard.writeText(txt); toast("Copiado. É só colar no e-mail ou no WhatsApp."); } catch (e) { form("Copie o texto", [{ k: "t", l: "Texto", type: "area", rows: 12, v: txt }], async () => {}); } }

  // ---------- cálculos do mês ----------
  const ctx = () => ({ cfg: D.cfg, hoje: hoje(), faturas: D.S.faturas, repasses: D.S.repasses, manutencoes: D.S.manutencoes });
  const repassesDoMes = (ym = st.ym) => { const c = ctx(); return D.S.locacoes.filter((l) => R.ativaEm(l, ym)).map((l) => R.repasse(l, ym, c)).sort((a, b) => a.dataRepasse.localeCompare(b.dataRepasse) || String(a.l.codigo).localeCompare(String(b.l.codigo), "pt", { numeric: true })); };
  const emAtraso = () => {
    const h = hoje();
    return D.S.faturas.filter((f) => !R.paga(f) && !R.cancelada(f) && f.vencimento && f.vencimento < h)
      .map((f) => ({ f, l: loc(f.locacao_id), c: R.cobranca(f, D.cfg, h), ult: D.S.cobrancas.filter((x) => x.fatura_id === f.id).sort((a, b) => (a.em < b.em ? 1 : -1))[0] }))
      .sort((a, b) => b.c.dias - a.c.dias);
  };

  // ---------- Visão geral ----------
  V.geral = () => {
    const rs = repassesDoMes();
    const alugueis = soma(rs, (r) => r.aluguel), receita = soma(rs, (r) => r.taxa), aRep = soma(rs, (r) => r.aRepassar);
    const feitos = rs.filter((r) => r.status === "repassado");
    const atr = emAtraso(), atrV = soma(atr, (a) => a.c.total);
    const manutLar = D.S.manutencoes.filter((m) => m.pagador === "lar" && m.data && m.data.slice(0, 7) === st.ym);
    const contasMes = D.S.contas.filter((c) => c.vencimento.slice(0, 7) === st.ym && c.status !== "cancelada");
    const abertas = contasMes.filter((c) => c.status !== "paga");
    const conq = D.S.conquistados.filter((c) => c.data && c.data.slice(0, 7) === st.ym);
    const comiss = soma(conq, (c) => R.comissao(c, D.cfg).valor) + soma(R.metas(conq, D.cfg), (m) => m.bonus);
    const saldo = R.r2(receita - comiss - soma(contasMes, (c) => c.valor) - soma(manutLar, (m) => m.valor));
    const grupos = {}; rs.forEach((r) => { const g = (grupos[r.grupo] ||= { n: 0, feitos: 0, v: 0, data: r.dataRepasse }); g.n++; g.v += r.aRepassar; if (r.status === "repassado") g.feitos++; });

    // fluxo de caixa dos próximos 30 dias
    const h = hoje(), fim = R.addD(h, 29), ev = [];
    [R.ymAdd(st.ym, -1), h.slice(0, 7), R.ymAdd(h.slice(0, 7), 1)].forEach((ym) => repassesDoMes(ym).forEach((r) => {
      if (r.pagto !== "pago" && r.venc >= h && r.venc <= fim) ev.push({ d: r.venc, t: "in", v: r.aluguel, txt: "Aluguel · " + r.l.inquilino });
      if (r.status === "pendente" && r.dataRepasse >= h && r.dataRepasse <= fim) ev.push({ d: r.dataRepasse, t: "out", v: r.aRepassar, txt: "Repasse · " + r.l.proprietario });
    }));
    D.S.contas.filter((c) => c.status !== "paga" && c.status !== "cancelada" && c.vencimento >= h && c.vencimento <= fim).forEach((c) => ev.push({ d: c.vencimento, t: "out", v: +c.valor, txt: "Conta · " + c.descricao }));
    const dias = [...Array(30)].map((_, i) => { const d = R.addD(h, i); return { d, in: soma(ev.filter((e) => e.d === d && e.t === "in"), (e) => e.v), out: soma(ev.filter((e) => e.d === d && e.t === "out"), (e) => e.v) }; });
    const mx = Math.max(1, ...dias.map((x) => Math.max(x.in, x.out)));
    const tin = soma(ev.filter((e) => e.t === "in"), (e) => e.v), tout = soma(ev.filter((e) => e.t === "out"), (e) => e.v);

    const al = alertas();
    const prox = D.S.contas.filter((c) => c.status !== "paga" && c.status !== "cancelada" && c.vencimento <= fim).sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 8);
    return `<h2>Visão geral · ${esc(R.ymNome(st.ym))}</h2><p class="sub">Resultado previsto do mês: <b>${esc(brl(saldo))}</b> (taxas da Lar+ menos comissões, contas e manutenções pagas pela Lar+).</p>
    <div class="kpis">
      ${kpi("Aluguéis do mês", brl(alugueis), rs.length + " locações ativas", "hot")}
      ${kpi("Receita da Lar+ (taxas)", brl(receita), "administração, 1º aluguel e aniversário")}
      ${kpi("Total a repassar", brl(aRep), feitos.length + " de " + rs.length + " já repassados")}
      ${kpi("Aluguéis em atraso", brl(atrV), atr.length + " fatura(s) para cobrar", atr.length ? "bad" : "")}
      ${kpi("NF pendentes", String(rs.filter((r) => r.pagto === "pago" && r.nf === "pendente").length), "de aluguéis já pagos")}
      ${kpi("Contas da Lar+ em aberto", brl(soma(abertas, (c) => c.valor)), abertas.filter((c) => c.status === "a_lancar").length + " ainda não lançadas no Imobzi")}
      ${kpi("Manutenção paga pela Lar+", brl(soma(manutLar, (m) => m.valor)), manutLar.length + " no mês")}
      ${kpi("Contratos conquistados", String(conq.length), "comissões " + brl(comiss))}
    </div>
    <div class="sec"><div class="sec-h"><h3>Repasses por grupo</h3><a href="#repasses">Abrir repasses</a></div><div class="grupos">${Object.entries(grupos).sort((a, b) => a[1].data.localeCompare(b[1].data)).map(([g, x]) =>
      `<button class="grupo" data-grupo="${esc(g)}"><small>${esc(g)} · repasse em ${esc(brAno(x.data))}</small><b>${esc(brl(x.v))}</b><small>${x.n} contratos · ${x.feitos} repassados</small><div class="prog"><i style="width:${(x.feitos / x.n) * 100}%"></i></div></button>`).join("") || vazio("Nenhuma locação ativa neste mês.")}</div></div>
    <div class="sec card"><div class="sec-h"><h3>Próximos 30 dias: entram ${esc(brl(tin))}, saem ${esc(brl(tout))}</h3><span class="tag ${tin - tout >= 0 ? "ok" : "bad"}">saldo ${esc(brl(tin - tout))}</span></div>
      <div class="flow">${dias.map((x) => `<div class="d" title="${esc(br(x.d) + " · entra " + brl(x.in) + " · sai " + brl(x.out))}"><div class="u"><i style="height:${(x.in / mx) * 100}%"></i></div><hr><div class="w"><i style="height:${(x.out / mx) * 100}%"></i></div></div>`).join("")}</div>
      <div class="eixo">${dias.map((x, i) => `<span>${i % 7 === 0 ? esc(br(x.d)) : ""}</span>`).join("")}</div>
      <div class="legenda"><span><i style="background:var(--navy2)"></i>Aluguéis a receber</span><span><i style="background:var(--laranja)"></i>Repasses e contas a pagar</span></div></div>
    <div class="sec grid2"><div class="card"><h3>Atenção (${al.length})</h3>${al.length ? `<ul class="lista">${al.slice(0, 12).map((a) => `<li><div>${tag(a.nivel, a.k)} ${esc(a.t)}<small>${esc(a.s)}</small></div><a href="${a.a}">Abrir</a></li>`).join("")}</ul>` : vazio("Nada pendente.")}</div>
      <div class="card"><div class="sec-h"><h3>Próximos vencimentos de contas</h3><a href="#contas">Ver contas</a></div>${prox.length ? `<ul class="lista">${prox.map((c) => `<li><div>${tag(br(c.vencimento), c.vencimento < h ? "bad" : "")} ${esc(c.descricao)}<small>${esc(rotulo.conta[c.status])}${c.imobzi_transacao_id ? " · no Imobzi" : ""}</small></div><b>${esc(brl(c.valor))}</b></li>`).join("")}</ul>` : vazio("Nenhuma conta nos próximos 30 dias.")}</div></div>`;
  };

  function alertas() {
    const h = hoje(), al = [];
    const add = (nivel, k, t, s, a) => al.push({ nivel, k, t, s, a });
    [R.ymAdd(h.slice(0, 7), -1), h.slice(0, 7)].forEach((ym) => repassesDoMes(ym).forEach((r) => {
      if (r.atrasado) add("urgente", "bad", "Repasse atrasado: " + r.l.proprietario, brl(r.aRepassar) + " · previsto " + br(r.dataRepasse), "#repasses");
      else if (r.status === "pendente" && r.pagto === "pago" && R.dias(h, r.dataRepasse) <= 2) add("hoje/amanhã", "warn", "Repassar: " + r.l.proprietario, brl(r.aRepassar) + " em " + br(r.dataRepasse), "#repasses");
      if (r.pagto === "pago" && r.nf === "pendente") add("NF", "info", "Emitir NF: " + r.l.imovel, "Taxa " + brl(r.taxa) + " · " + R.ymNome(ym), "#repasses");
    }));
    D.S.contas.filter((c) => c.status !== "paga" && c.status !== "cancelada").forEach((c) => {
      const d = R.dias(h, c.vencimento);
      if (d < 0) add("urgente", "bad", "Conta vencida: " + c.descricao, brl(c.valor) + " · venceu " + br(c.vencimento), "#contas");
      else if (c.status === "a_lancar" && d <= 5) add("lançar", "warn", "Lançar no Imobzi: " + c.descricao, brl(c.valor) + " · vence " + br(c.vencimento), "#contas");
      if (c.imobzi_erro) add("Imobzi", "bad", "Falha ao lançar: " + c.descricao, c.imobzi_erro, "#contas");
    });
    emAtraso().filter((a) => a.c.dias > (+D.cfg.cobranca?.aviso_formal_dias || 15)).forEach((a) => add("cobrança", "bad", `${a.c.dias} dias em atraso: ${a.l?.inquilino || "inquilino"}`, "Aviso formal / acionar garantia " + (a.l?.garantia || ""), "#cobranca"));
    D.S.locacoes.forEach((l) => {
      if (!l.inicio) return; const idade = R.meses(l.inicio.slice(0, 7) + "-01", R.ymAdd(h.slice(0, 7), 1) + "-01");
      if (idade > 0 && idade % 12 === 0) add("aniversário", "info", "Aniversário de contrato no próximo mês: " + l.imovel, "Taxa de aniversário e reajuste anual", "#carteira");
      if (l.fim && R.dias(h, l.fim) >= 0 && R.dias(h, l.fim) <= 60) add("vencimento", "warn", "Contrato termina em " + brAno(l.fim) + ": " + l.imovel, "Renovar ou preparar a saída", "#carteira");
      if (!l.inquilino_whatsapp) add("cadastro", "", "Sem WhatsApp do inquilino: " + l.imovel, "Cadastre no Imobzi para a cobrança automática", "#carteira");
    });
    const sync = D.S.sync_log[0];
    if (!sync || (Date.now() - new Date(sync.inicio)) / 36e5 > 12) add("Imobzi", "warn", "Dados do Imobzi desatualizados", sync ? "Última atualização " + new Date(sync.inicio).toLocaleString("pt-BR") : "Nenhuma sincronização ainda", "#regras");
    const ordem = { urgente: 0, cobrança: 1, Imobzi: 2, "hoje/amanhã": 3, lançar: 4, NF: 5, vencimento: 6, aniversário: 7, cadastro: 8 };
    return al.sort((a, b) => (ordem[a.nivel] ?? 9) - (ordem[b.nivel] ?? 9));
  }

  // ---------- Repasse e NF ----------
  const rotulo = {
    repasse: { pendente: "Repasse pendente", repassado: "Repassado", nao_repassado: "Não repassado", cancelado: "Cancelado" },
    nf: { pendente: "NF pendente", emitida: "NF emitida", nao_se_aplica: "NF não se aplica" },
    conta: { a_lancar: "A lançar no Imobzi", lancada: "Lançada no Imobzi", paga: "Paga", cancelada: "Cancelada" },
  };
  V.repasses = () => {
    const rs = repassesDoMes();
    const gs = [...new Set(rs.map((r) => r.grupo))];
    const q = st.busca.toLowerCase();
    const filtros = { todas: () => 1, aguardando: (r) => r.pagto !== "pago", prontos: (r) => r.pagto === "pago" && r.status === "pendente", repassados: (r) => r.status === "repassado", semnf: (r) => r.pagto === "pago" && r.nf === "pendente" };
    const vis = rs.filter((r) => (gs.includes(st.filtro) ? r.grupo === st.filtro : (filtros[st.filtro] || filtros.todas)(r))).filter((r) => !q || [r.l.codigo, r.l.imovel, r.l.proprietario, r.l.inquilino].join(" ").toLowerCase().includes(q));
    const chips = [["todas", "Todas"], ...gs.map((g) => [g, g]), ["aguardando", "Aguardando inquilino"], ["prontos", "Prontos para repassar"], ["repassados", "Repassados"], ["semnf", "Sem NF"]];
    return `<h2>Repasse de locação · ${esc(R.ymNome(st.ym))}</h2><p class="sub">Repasse = aluguel + outros créditos − taxa − descontos − manutenções descontadas. Clique numa linha para lançar descontos, créditos, NF e status.</p>
    <div class="bar"><input type="search" id="busca" placeholder="Buscar código, imóvel, proprietário ou inquilino" value="${esc(st.busca)}"><div class="chips">${chips.map(([k, l]) => `<button class="chip${st.filtro === k ? " on" : ""}" data-filtro="${esc(k)}">${esc(l)}</button>`).join("")}</div></div>
    <div class="bar"><button class="pri" data-a="relRepasse">Copiar relatório para o financeiro</button><button data-a="csvRepasse">Baixar Excel</button>${pode("admin", "financeiro") ? '<button data-a="marcarProntos">Marcar prontos como repassados hoje</button>' : ""}</div>
    <div class="tw"><table class="stack"><thead><tr><th>Cód.</th><th>Vig.</th><th>Imóvel</th><th>Proprietário</th><th>Inquilino</th><th class="n">Aluguel</th><th>Taxa</th><th class="n">Valor taxa</th><th class="n">Desc./acrés.</th><th class="n">A repassar</th><th>Data repasse</th><th>Pagamento do inquilino</th><th>Repasse</th><th>NF</th></tr></thead><tbody>
    ${vis.map((r) => { const ajuste = R.r2(r.creditos - r.descontos - r.manutV); return `<tr class="click" data-rep="${esc(r.l.id)}"><td>${esc(r.l.codigo)}</td><td>${esc(r.l.dia_vencimento)}</td><td>${esc(r.l.imovel)}<small>Imóvel ${esc(r.l.imovel_codigo)}</small></td><td>${esc(r.l.proprietario)}<small>${esc(r.l.proprietario_pix || "")}</small></td><td>${esc(r.l.inquilino)}</td><td class="n">${esc(brl(r.aluguel))}</td><td>${esc(r.taxaTipo)}</td><td class="n">${esc(brl(r.taxa))}</td><td class="n">${ajuste ? esc(brl(ajuste)) : "—"}${r.rep?.descricao_descontos ? `<small>${esc(r.rep.descricao_descontos)}</small>` : ""}${r.manutV ? `<small>manutenção ${esc(brl(r.manutV))}</small>` : ""}</td><td class="n"><b>${esc(brl(r.aRepassar))}</b></td><td>${esc(brAno(r.dataRepasse))}</td>
      <td>${r.pagto === "pago" ? tag("Pago " + br(r.pagoEm), "ok") : r.pagto === "atrasado" ? tag("Atrasado", "bad") : r.pagto === "sem_fatura" ? tag("Sem fatura no Imobzi", "warn") : tag("Vence " + br(r.venc))}</td>
      <td>${r.status === "repassado" ? tag("Repassado " + br(r.rep.repassado_em), "ok") : r.atrasado ? tag("Repasse atrasado", "bad") : tag(rotulo.repasse[r.status], r.status === "pendente" ? "warn" : "")}</td>
      <td>${r.nf === "emitida" ? tag("Emitida" + (r.rep?.nf_numero ? " nº " + r.rep.nf_numero : ""), "ok") : r.nf === "nao_se_aplica" ? tag("Não se aplica") : tag("Pendente", r.pagto === "pago" ? "warn" : "")}</td></tr>`; }).join("") || `<tr><td colspan="14">${vazio("Nenhum contrato neste filtro.")}</td></tr>`}
    </tbody><tfoot><tr><td colspan="5">${vis.length} contratos</td><td class="n">${esc(brl(soma(vis, (r) => r.aluguel)))}</td><td></td><td class="n">${esc(brl(soma(vis, (r) => r.taxa)))}</td><td class="n">${esc(brl(soma(vis, (r) => r.creditos - r.descontos - r.manutV)))}</td><td class="n">${esc(brl(soma(vis, (r) => r.aRepassar)))}</td><td colspan="4">${vis.filter((r) => r.pagto === "pago").length} pagos · ${vis.filter((r) => r.status === "repassado").length} repassados</td></tr></tfoot></table></div>`;
  };

  function editarRepasse(id) {
    const r = R.repasse(loc(id), st.ym, ctx()); const x = r.rep || {};
    if (!pode("admin", "financeiro")) return toast("Só o financeiro altera repasses.");
    form(`Repasse · cód. ${r.l.codigo} · ${R.ymNome(st.ym)}`, [
      { k: "outros_creditos", l: "Outros créditos ao proprietário (R$)", type: "number", v: x.outros_creditos || "" },
      { k: "descontos", l: "Descontos do proprietário (R$)", type: "number", v: x.descontos || "" },
      { k: "descricao_descontos", l: "Descrição dos descontos e créditos", v: x.descricao_descontos, wide: 1 },
      { k: "status", l: "Status do repasse", type: "select", opts: Object.entries(rotulo.repasse), v: x.status || "pendente" },
      { k: "repassado_em", l: "Repassado em", type: "date", v: x.repassado_em || (r.pagto === "pago" ? hoje() : "") },
      { k: "nf_status", l: "Nota fiscal", type: "select", opts: Object.entries(rotulo.nf), v: x.nf_status || "pendente" },
      { k: "nf_numero", l: "Número da NF", v: x.nf_numero },
      { k: "obs", l: "Observação", type: "area", v: x.obs },
    ], async (o) => {
      if (o.status === "repassado" && r.pagto !== "pago" && !o.obs) throw new Error("O inquilino ainda não pagou. Para repassar mesmo assim, explique na observação.");
      if (o.status !== "repassado") o.repassado_em = null;
      await D.salvar("repasses", { ...(x.id ? { id: x.id } : {}), locacao_id: r.l.id, competencia: st.ym + "-01", ...o, outros_creditos: o.outros_creditos || 0, descontos: o.descontos || 0, atualizado_em: new Date().toISOString() });
      toast("Repasse atualizado");
    }, { extra: `<p class="dica">${esc(r.l.imovel)} · ${esc(r.l.proprietario)} · aluguel ${esc(brl(r.aluguel))} · taxa ${esc(brl(r.taxa))} (${esc(r.taxaTipo)})${r.manutV ? " · manutenção descontada " + esc(brl(r.manutV)) : ""} · inquilino ${r.pagto === "pago" ? "pagou em " + esc(br(r.pagoEm)) : esc(r.pagto)}</p>` });
  }

  const relRepasse = () => {
    const rs = repassesDoMes(); const linhas = {};
    rs.forEach((r) => (linhas[r.grupo] ||= []).push(r));
    return `REPASSES · ${R.ymNome(st.ym).toUpperCase()}\nGerado em ${brAno(hoje())}\n\n` + Object.entries(linhas).map(([g, l]) => `${g} · repasse em ${brAno(l[0].dataRepasse)}\n` + l.map((r) => `• Cód. ${r.l.codigo} · ${r.l.proprietario} · ${r.l.imovel}\n  aluguel ${brl(r.aluguel)} − taxa ${brl(r.taxa)}${r.descontos ? " − desc. " + brl(r.descontos) : ""}${r.manutV ? " − manut. " + brl(r.manutV) : ""}${r.creditos ? " + créd. " + brl(r.creditos) : ""} = ${brl(r.aRepassar)} · ${r.pagto === "pago" ? "inquilino pagou" : "INQUILINO NÃO PAGOU"} · ${rotulo.repasse[r.status]} · ${rotulo.nf[r.nf]}`).join("\n") + `\n  Subtotal: ${brl(soma(l, (r) => r.aRepassar))}\n`).join("\n") + `\nTOTAL A REPASSAR: ${brl(soma(rs.filter((r) => r.status === "pendente"), (r) => r.aRepassar))}\nProntos (inquilino pagou): ${brl(soma(rs.filter((r) => r.status === "pendente" && r.pagto === "pago"), (r) => r.aRepassar))}\nNF pendentes: ${rs.filter((r) => r.pagto === "pago" && r.nf === "pendente").length}`;
  };
  const csvRepasse = () => baixarCSV("repasse-" + st.ym, repassesDoMes().map((r) => ({ "Mês ref.": st.ym, "Cód. locação": r.l.codigo, "Cód. imóvel": r.l.imovel_codigo, Imóvel: r.l.imovel, Proprietário: r.l.proprietario, "Conta/PIX": r.l.proprietario_pix, Inquilino: r.l.inquilino, Grupo: r.grupo, Aluguel: r.aluguel, "Tipo de taxa": r.taxaTipo, "Taxa adm. (R$)": r.taxa, "Outros créditos": r.creditos, Descontos: r.descontos, "Descrição dos descontos": r.rep?.descricao_descontos || "", Manutenção: r.manutV, "A repassar": r.aRepassar, "Data repasse": brAno(r.dataRepasse), "Pagamento do inquilino": r.pagto === "pago" ? "Pago " + brAno(r.pagoEm) : r.pagto, "Status repasse": rotulo.repasse[r.status], NF: rotulo.nf[r.nf], "Nº NF": r.rep?.nf_numero || "" })));
  async function marcarProntos() {
    const prontos = repassesDoMes().filter((r) => r.status === "pendente" && r.pagto === "pago" && r.dataRepasse <= hoje());
    if (!prontos.length) return toast("Nenhum repasse pronto com data até hoje.");
    for (const r of prontos) await D.salvar("repasses", { ...(r.rep?.id ? { id: r.rep.id } : {}), locacao_id: r.l.id, competencia: st.ym + "-01", status: "repassado", repassado_em: hoje(), nf_status: r.rep?.nf_status || "pendente", outros_creditos: r.creditos, descontos: r.descontos, descricao_descontos: r.rep?.descricao_descontos || null });
    toast(prontos.length + " repasses marcados como feitos hoje"); render();
  }

  // ---------- Cobrança ----------
  V.cobranca = () => {
    const a = emAtraso(), formal = +D.cfg.cobranca?.aviso_formal_dias || 15;
    const todas = st.filtro === "todas_cob";
    const lista = todas ? D.S.faturas.filter((f) => f.vencimento && f.vencimento.slice(0, 7) === st.ym).map((f) => ({ f, l: loc(f.locacao_id), c: R.cobranca(f, D.cfg, hoje()), ult: D.S.cobrancas.filter((x) => x.fatura_id === f.id)[0] })) : a;
    return `<h2>Cobrança de aluguéis</h2><p class="sub">Valor atualizado com multa de ${esc(D.cfg.cobranca?.multa_pct)}% e juros de ${esc(D.cfg.cobranca?.juros_mes_pct)}% ao mês (ajuste em Regras). "Cobrar" abre o WhatsApp com a mensagem pronta e o link do boleto, e registra o contato.</p>
    <div class="kpis">${kpi("Em atraso", brl(soma(a, (x) => x.c.total)), a.length + " fatura(s) · com multa e juros", "hot")}${kpi("Mais de " + formal + " dias", String(a.filter((x) => x.c.dias > formal).length), "aviso formal / acionar garantia")}${kpi("Contatos registrados", String(D.S.cobrancas.filter((c) => a.some((x) => x.f.id === c.fatura_id)).length), "nas cobranças em aberto")}${kpi("Sem WhatsApp", String(a.filter((x) => !x.l?.inquilino_whatsapp).length), "cadastre no Imobzi")}</div>
    <div class="bar sec"><div class="chips"><button class="chip${!todas ? " on" : ""}" data-filtro="todas">Em atraso</button><button class="chip${todas ? " on" : ""}" data-filtro="todas_cob">Todas do mês</button></div><button data-a="csvCobranca">Baixar Excel</button></div>
    <div class="tw"><table class="stack"><thead><tr><th>Cód.</th><th>Inquilino</th><th>Vencimento</th><th class="n">Dias</th><th class="n">Valor atualizado</th><th>Etapa</th><th>Último contato</th><th></th></tr></thead><tbody>
    ${lista.map((x) => `<tr><td>${esc(x.l?.codigo || "—")}</td><td>${esc(x.l?.inquilino || x.f.pagador || "Fatura sem locação")}<small>${esc(x.l?.imovel || x.f.imovel || "")}${x.l?.garantia ? " · " + esc(x.l.garantia) : ""} · ${x.l?.inquilino_whatsapp || x.f.pagador_whatsapp ? "WhatsApp " + esc(x.l?.inquilino_whatsapp || x.f.pagador_whatsapp) : "sem WhatsApp"}</small></td><td>${esc(brAno(x.f.vencimento))}</td><td class="n">${R.paga(x.f) ? "—" : x.c.dias}</td><td class="n"><b>${esc(brl(R.paga(x.f) ? x.f.valor : x.c.total))}</b>${!R.paga(x.f) && x.c.dias ? `<small>${esc(brl(x.c.base))} + ${esc(brl(x.c.multa + x.c.juros))}</small>` : ""}</td>
      <td>${R.paga(x.f) ? tag("Pago " + br(x.f.pago_em), "ok") : tag(x.c.etapa, x.c.dias > formal ? "bad" : x.c.dias ? "warn" : "")}</td><td>${x.ult ? esc(new Date(x.ult.em).toLocaleDateString("pt-BR")) + `<small>${esc(x.ult.etapa)}</small>` : "nenhum"}</td>
      <td>${R.paga(x.f) ? "" : `<button class="sm pri" data-cobrar="${esc(x.f.id)}">Cobrar</button> `}${x.f.boleto_url && /^https:\/\//.test(x.f.boleto_url) ? `<a href="${esc(x.f.boleto_url)}" target="_blank" rel="noopener">boleto</a>` : ""}</td></tr>`).join("") || `<tr><td colspan="8">${vazio("Nenhum aluguel em atraso.")}</td></tr>`}</tbody></table></div>`;
  };
  function cobrar(fid) {
    const f = D.S.faturas.find((x) => x.id === fid), c = R.cobranca(f, D.cfg, hoje());
    const lc = loc(f.locacao_id), l = { ...(lc || {}), inquilino: lc?.inquilino || f.pagador || "", imovel: lc?.imovel || f.imovel || "", inquilino_whatsapp: lc?.inquilino_whatsapp || f.pagador_whatsapp || "" };
    const nome = (l.inquilino || "").split(" ")[0];
    const msgs = {
      "1º aviso": `Olá, ${nome}! Tudo bem? Aqui é da Lar+ Imobiliária. Notamos que o aluguel de ${l?.imovel} com vencimento em ${brAno(f.vencimento)} ainda está em aberto. Valor atualizado: ${brl(c.total)}. Segue o boleto: ${f.boleto_url || ""}. Se já pagou, desconsidere. Obrigado!`,
      "2º aviso": `Olá, ${nome}. Aqui é da Lar+ Imobiliária. O aluguel de ${l?.imovel} está em atraso há ${c.dias} dias (vencimento ${brAno(f.vencimento)}). Valor atualizado com multa e juros: ${brl(c.total)}. Boleto: ${f.boleto_url || ""}. Pedimos a regularização o quanto antes. Podemos ajudar com alguma dúvida?`,
      "aviso formal / garantia": `Prezado(a) ${l?.inquilino}, a Lar+ Imobiliária informa que o aluguel do imóvel ${l?.imovel}, vencido em ${brAno(f.vencimento)}, está em atraso há ${c.dias} dias, no valor atualizado de ${brl(c.total)}. Caso não seja regularizado em 48 horas, acionaremos a garantia do contrato (${l?.garantia || "garantia"}). Boleto: ${f.boleto_url || ""}`,
    };
    form("Cobrar · " + (l?.inquilino || ""), [{ k: "etapa", l: "Etapa", type: "select", opts: Object.keys(msgs), v: c.etapa === "a vencer" ? "1º aviso" : c.etapa }, { k: "mensagem", l: "Mensagem", type: "area", rows: 7, v: msgs[c.etapa] || msgs["1º aviso"] }, { k: "obs", l: "Observação interna", wide: 1 }], async (o) => {
      await D.salvar("cobrancas", { locacao_id: lc?.id || null, fatura_id: f.id, etapa: o.etapa, canal: "whatsapp", mensagem: o.mensagem, obs: o.obs, em: new Date().toISOString() });
      const n = fone(l?.inquilino_whatsapp);
      if (n) window.open(`https://wa.me/${n}?text=${encodeURIComponent(o.mensagem)}`, "_blank", "noopener");
      else toast("Contato registrado. Inquilino sem WhatsApp: copie a mensagem.");
    }, { salvar: "Registrar e abrir WhatsApp" });
    $("#f_etapa").onchange = (e) => ($("#f_mensagem").value = msgs[e.target.value]);
  }

  // ---------- navegação, login e eventos ----------
  function render() {
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.hash === "#" + st.rota));
    const s = D.S.sync_log[0];
    $("#syncBar").innerHTML = `<span>${D.S.locacoes.length} locações na carteira</span><span>Última atualização com o Imobzi: <b>${s ? esc(new Date(s.inicio).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })) : "nunca"}</b>${s && s.ok === false ? " · " + tag("falhou", "bad") : ""}</span>${pode("admin", "financeiro") ? '<button class="sm" data-a="sincronizar">Atualizar agora</button>' : ""}${D.demo ? tag("Modo demonstração · dados fictícios", "warn") : ""}`;
    try { $("#app").innerHTML = (V[st.rota] || V.geral)(); } catch (e) { console.error(e); $("#app").innerHTML = `<div class="erro">Erro ao montar a tela: ${esc(e.message)}</div>`; }
  }
  const A = {
    relRepasse: () => copiar(relRepasse()), csvRepasse, marcarProntos,
    csvCobranca: () => baixarCSV("cobranca-" + hoje(), emAtraso().map((x) => ({ "Cód.": x.l?.codigo, Inquilino: x.l?.inquilino, WhatsApp: x.l?.inquilino_whatsapp, Imóvel: x.l?.imovel, Vencimento: brAno(x.f.vencimento), Dias: x.c.dias, Valor: x.c.base, Multa: x.c.multa, Juros: x.c.juros, "Valor atualizado": x.c.total, Etapa: x.c.etapa, Garantia: x.l?.garantia, Boleto: x.f.boleto_url }))),
    sincronizar: () => tentar(async () => { toast("Atualizando com o Imobzi…"); const r = await D.funcao("imobzi-sync", {}); await D.carregar(); toast(`Imobzi atualizado: ${r.locacoes ?? ""} locações, ${r.faturas ?? ""} faturas`); }),
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a],[data-filtro],[data-grupo],[data-rep],[data-cobrar]");
    if (!b || b.closest("dialog")) return;
    const d = b.dataset;
    if (d.a && (A[d.a] || CRM.A[d.a])) (A[d.a] || CRM.A[d.a])(b);
    else if (d.filtro) { st.filtro = d.filtro; render(); }
    else if (d.grupo) { st.filtro = d.grupo; location.hash = "repasses"; }
    else if (d.rep) editarRepasse(d.rep);
    else if (d.cobrar) cobrar(d.cobrar);
  });
  document.addEventListener("input", (e) => { if (e.target.id === "busca") { st.busca = e.target.value; const p = e.target.selectionStart; render(); const n = $("#busca"); if (n) { n.focus(); n.setSelectionRange(p, p); } } });
  function rota() { const h = location.hash.slice(1); const nova = V[h] ? h : "geral"; if (nova !== st.rota) { st.rota = nova; st.busca = ""; if (!st.filtro.includes(" ") || nova !== "repasses") st.filtro = "todas"; } render(); }

  // login
  let modo = "entrar";
  function telaLogin(m) {
    modo = m; $("#lNome").hidden = m !== "cadastro"; $("#lSenha").hidden = m === "esqueci";
    $("#loginTitulo").textContent = { entrar: "Entrar", cadastro: "Criar acesso", esqueci: "Recuperar senha", nova: "Nova senha" }[m];
    $("#btnEntrar").textContent = { entrar: "Entrar", cadastro: "Criar acesso", esqueci: "Enviar link por e-mail", nova: "Salvar nova senha" }[m];
    $("#email").closest("label").hidden = m === "nova"; $("#email").required = m !== "nova";
    $("#toCadastro").textContent = m === "entrar" ? "Criar acesso" : "Voltar para entrar";
    $("#loginMsg").textContent = "";
  }
  $("#toCadastro").onclick = () => telaLogin(modo === "entrar" ? "cadastro" : "entrar");
  $("#toEsqueci").onclick = () => telaLogin("esqueci");
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault(); const msg = $("#loginMsg"); msg.style.color = ""; msg.textContent = "Aguarde…";
    try {
      const email = $("#email").value.trim(), senha = $("#senha").value;
      if (modo === "esqueci") { await D.esqueci(email); msg.style.color = "var(--ok)"; msg.textContent = "Enviamos um link para o seu e-mail."; return; }
      if (modo !== "esqueci" && senha.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
      if (modo === "nova") { await D.novaSenha(senha); history.replaceState(null, "", location.pathname); }
      else if (modo === "cadastro") { await D.cadastrar($("#nome").value.trim(), email, senha); if (!(await D.sessao())) { msg.style.color = "var(--ok)"; msg.textContent = "Confirme o cadastro pelo link enviado ao seu e-mail e depois entre."; return; } }
      else await D.entrar(email, senha);
      await iniciar();
    } catch (err) { msg.style.color = ""; msg.textContent = traduz(err.message || String(err)); }
  };
  const traduz = (m) => (/Invalid login/i.test(m) ? "E-mail ou senha incorretos." : /already registered/i.test(m) ? "Este e-mail já tem acesso. Use Entrar." : /Email not confirmed/i.test(m) ? "Confirme seu e-mail pelo link que enviamos." : m);
  const sair = async () => { await D.sair(); location.reload(); };
  $("#sair").onclick = sair; $("#sairEspera").onclick = sair;

  async function iniciar() {
    $("#login").hidden = $("#espera").hidden = $("#shell").hidden = true;
    if (!D.demo && /type=recovery/.test(location.hash)) { $("#login").hidden = false; return telaLogin("nova"); }
    const s = await D.sessao();
    if (!s) { $("#login").hidden = false; return telaLogin("entrar"); }
    const p = await D.carregarPerfil();
    if (!p || !p.ativo) { $("#espera").hidden = false; return; }
    $("#userNome").textContent = p.nome + " · " + p.papel;
    $("#shell").hidden = false;
    $("#app").innerHTML = '<p class="sub">Carregando dados…</p>';
    await D.carregar();
    const mes = $("#mes"); mes.value = st.ym; mes.onchange = () => { if (mes.value) { st.ym = mes.value; render(); } };
    const irMes = (ym) => { st.ym = ym; mes.value = ym; render(); };
    $("#mesAnt").onclick = () => irMes(R.ymAdd(st.ym, -1)); $("#mesProx").onclick = () => irMes(R.ymAdd(st.ym, 1)); $("#mesHoje").onclick = () => irMes(hoje().slice(0, 7));
    rota();
  }
  addEventListener("hashchange", rota);

  window.CRM = { $, esc, tag, kpi, vazio, soma, loc, form, baixarCSV, copiar, toast, tentar, render, st, V, A: {}, pode, hoje, rotulo, repassesDoMes, emAtraso, fone, iniciar };
})();
