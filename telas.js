// CRM Financeiro Lar+ · telas de Conquistados, Contas, Redução de custos, Manutenção, Carteira e Regras.
(function () {
  const { $, esc, tag, kpi, vazio, soma, loc, form, baixarCSV, copiar, toast, tentar, render, st, V, A, pode, hoje, rotulo } = CRM;
  const { brl, br, brAno } = R;
  const CATS = ["Aluguel do escritório", "Folha e pró-labore", "Impostos", "Sistemas e software", "Marketing e portais", "Energia, água e internet", "Telefonia", "Contabilidade", "Manutenção do escritório", "Taxas bancárias", "Outros"];
  const CAPT = { imobiliaria: "Imobiliária (sem comissão)", corretor: "Corretor", atendente: "Atendente" };
  let contatosAchados = [], contasFinAchadas = [];
  const escolha = { conta: null, contato: "" }; // escolhas ainda não salvas sobrevivem ao redesenho da tela
  document.addEventListener("change", (e) => { if (e.target.id === "r_conta_fin") escolha.conta = e.target.value; if (e.target.id === "r_contato") escolha.contato = e.target.value; });
  const TIPO = { locacao: "Locação", administracao: "Administração", venda: "Venda" };

  // ---------- Contratos conquistados e comissões ----------
  V.conquistados = () => {
    const C = D.S.conquistados.filter((c) => c.data && c.data.slice(0, 7) === st.ym).sort((a, b) => a.data.localeCompare(b.data));
    const ja = new Set(D.S.conquistados.map((c) => c.locacao_id).filter(Boolean));
    const novos = D.S.locacoes.filter((l) => l.inicio && l.inicio.slice(0, 7) === st.ym && !ja.has(l.id));
    const com = C.map((c) => ({ c, k: R.comissao(c, D.cfg) }));
    const metas = R.metas(C, D.cfg);
    const porPessoa = {}; com.forEach(({ c, k }) => { if (k.valor) porPessoa[c.captado_por || "—"] = (porPessoa[c.captado_por || "—"] || 0) + k.valor; });
    metas.forEach((m) => { if (m.bonus) porPessoa[m.pessoa + " (bônus meta)"] = m.bonus; });
    const total = soma(Object.values(porPessoa), (v) => v), mx = Math.max(1, ...Object.values(porPessoa));
    return `<h2>Contratos conquistados · ${esc(R.ymNome(st.ym))}</h2><p class="sub">As locações novas vêm do Imobzi pela data de início. Informe quem captou e quem fechou: o Imobzi não traz esse dado. Comissão em branco segue a regra (atendente ${esc(brl(D.cfg.comissao?.atendente_valor))} fixo, corretor ${esc(D.cfg.comissao?.corretor_pct)}% do aluguel).</p>
    <div class="kpis">${kpi("Contratos conquistados", String(C.length), R.ymNome(st.ym), "hot")}${kpi("Locações", String(C.filter((c) => c.tipo === "locacao").length), brl(soma(C.filter((c) => c.tipo === "locacao"), (c) => c.valor)) + " em aluguéis")}${kpi("Administração / venda", C.filter((c) => c.tipo === "administracao").length + " / " + C.filter((c) => c.tipo === "venda").length, "captações sem locação e vendas")}${kpi("Comissões do mês", brl(total), C.filter((c) => c.comissao_paga).length + " de " + C.length + " pagas")}</div>
    ${novos.length ? `<div class="sec card"><h3>Novas locações do Imobzi para completar (${novos.length})</h3><ul class="lista">${novos.map((l) => `<li><div>Cód. ${esc(l.codigo)} · ${esc(l.imovel)}<small>${esc(l.inquilino)} · ${esc(brl(l.aluguel))} · início ${esc(brAno(l.inicio))}</small></div><button class="sm pri" data-novoconq="${esc(l.id)}">Informar captação</button></li>`).join("")}</ul></div>` : ""}
    <div class="sec"><div class="sec-h"><h3>Contratos do mês</h3><div class="bar" style="margin:0"><button data-a="novoConq">Adicionar contrato</button><button data-a="csvConq">Baixar Excel</button></div></div>
    <div class="tw"><table class="stack"><thead><tr><th>Data</th><th>Tipo</th><th>Cód.</th><th>Imóvel</th><th>Cliente</th><th class="n">Valor</th><th>Captação</th><th>Fechado por</th><th class="n">Comissão</th><th>Paga?</th></tr></thead><tbody>
    ${com.map(({ c, k }) => `<tr class="click" data-conq="${esc(c.id)}"><td>${esc(brAno(c.data))}</td><td>${esc(TIPO[c.tipo])}</td><td>${esc(c.codigo || "")}</td><td>${esc(c.imovel)}</td><td>${esc(c.cliente)}</td><td class="n">${esc(brl(c.valor))}</td><td>${tag(CAPT[c.captacao].split(" ")[0], c.captacao === "imobiliaria" ? "" : "info")} ${esc(c.captacao === "imobiliaria" ? "" : c.captado_por || "")}</td><td>${esc(c.fechado_por || "—")}</td><td class="n">${esc(brl(k.valor))}<small>${esc(k.regra)}</small></td><td>${k.valor ? (c.comissao_paga ? tag("Sim", "ok") : tag("Não", "warn")) : "—"}</td></tr>`).join("") || `<tr><td colspan="10">${vazio("Nenhum contrato neste mês.")}</td></tr>`}</tbody></table></div></div>
    <div class="sec grid2"><div class="card"><h3>Comissões por pessoa</h3>${Object.entries(porPessoa).sort((a, b) => b[1] - a[1]).map(([p, v]) => `<div class="hbar"><span>${esc(p)}</span><div><i style="width:${(v / mx) * 100}%"></i></div><b>${esc(brl(v))}</b></div>`).join("") || vazio("Sem comissões neste mês.")}</div>
    <div class="card"><h3>Meta de locações (${esc(D.cfg.comissao?.meta_locacoes)} por pessoa)</h3>${metas.length ? `<ul class="lista">${metas.map((m) => `<li><div>${esc(m.pessoa)}<small>${m.locacoes} de ${m.meta} locações</small></div>${m.bateu ? tag("Bateu a meta · bônus " + brl(m.bonus), "ok") : tag("faltam " + (m.meta - m.locacoes))}</li>`).join("")}</ul>` : vazio("Informe quem fechou cada locação.")}</div></div>
    <div class="sec card"><h3>Histórico de comissões · últimos 12 meses</h3><p class="sub" style="margin:0 0 8px">Clique num mês para abrir os contratos e as comissões dele.</p><div class="tw"><table class="stack"><thead><tr><th>Mês</th><th class="n">Contratos</th><th class="n">Aluguéis</th><th class="n">Comissões</th><th class="n">Pagas</th><th class="n">A pagar</th></tr></thead><tbody>${historico().map((h) => `<tr class="click${h.ym === st.ym ? " on" : ""}" data-ym="${h.ym}"><td>${esc(R.ymNome(h.ym))}</td><td class="n">${h.n}</td><td class="n">${esc(brl(h.alug))}</td><td class="n"><b>${esc(brl(h.com))}</b></td><td class="n">${esc(brl(h.pagas))}</td><td class="n">${h.com - h.pagas > 0 ? tag(brl(h.com - h.pagas), "warn") : "—"}</td></tr>`).join("")}</tbody></table></div></div>`;
  };
  function historico() {
    return Array.from({ length: 12 }, (_, i) => R.ymAdd(st.ym, -i)).map((ym) => {
      const C = D.S.conquistados.filter((c) => c.data && c.data.slice(0, 7) === ym);
      const ks = C.map((c) => ({ c, v: R.comissao(c, D.cfg).valor }));
      const bonus = soma(R.metas(C, D.cfg), (m) => m.bonus);
      return { ym, n: C.length, alug: soma(C.filter((c) => c.tipo === "locacao"), (c) => c.valor), com: R.r2(soma(ks, (k) => k.v) + bonus), pagas: soma(ks.filter((k) => k.c.comissao_paga), (k) => k.v) };
    });
  }
  function editarConq(c) {
    form(c.id ? "Contrato conquistado · cód. " + (c.codigo || "") : "Novo contrato conquistado", [
      { k: "tipo", l: "Tipo", type: "select", opts: Object.entries(TIPO), v: c.tipo || "locacao" }, { k: "data", l: "Data do fechamento", type: "date", v: c.data || hoje(), req: 1 },
      { k: "codigo", l: "Código no Imobzi", v: c.codigo }, { k: "valor", l: "Valor (aluguel ou venda, R$)", type: "number", v: c.valor },
      { k: "imovel", l: "Imóvel", v: c.imovel, wide: 1, req: 1 }, { k: "cliente", l: "Cliente (inquilino, proprietário ou comprador)", v: c.cliente, wide: 1 },
      { k: "captacao", l: "Quem captou o imóvel", type: "select", opts: Object.entries(CAPT), v: c.captacao || "imobiliaria" }, { k: "captado_por", l: "Nome de quem captou", v: c.captado_por },
      { k: "fechado_por", l: "Quem fechou (conta para a meta)", v: c.fechado_por }, { k: "comissao_manual", l: "Comissão manual: R$ (ex.: 300) ou % (ex.: 5%)", v: c.comissao_manual, ph: "em branco = regra" },
      { k: "comissao_paga", l: "Comissão já paga", type: "check", v: c.comissao_paga }, { k: "obs", l: "Observação", type: "area", v: c.obs },
    ], async (o) => { await D.salvar("conquistados", { ...c, ...o, comissao_paga_em: o.comissao_paga ? c.comissao_paga_em || hoje() : null }); }, { excluir: c.id ? () => D.excluir("conquistados", c.id) : null });
    const prev = () => { const k = R.comissao({ captacao: $("#f_captacao").value, valor: +$("#f_valor").value, comissao_manual: $("#f_comissao_manual").value }, D.cfg); $("#f_msg").style.color = "var(--mut)"; $("#f_msg").textContent = "Comissão: " + brl(k.valor) + " (" + k.regra + ")"; };
    ["#f_captacao", "#f_valor", "#f_comissao_manual"].forEach((s) => $(s).addEventListener("input", prev)); prev();
  }
  A.novoConq = () => editarConq({});
  A.csvConq = () => baixarCSV("conquistados-" + st.ym, D.S.conquistados.filter((c) => c.data?.slice(0, 7) === st.ym).map((c) => { const k = R.comissao(c, D.cfg); return { Data: brAno(c.data), Tipo: TIPO[c.tipo], "Cód.": c.codigo, Imóvel: c.imovel, Cliente: c.cliente, Proprietário: c.proprietario, Valor: +c.valor, Captação: CAPT[c.captacao], "Captado por": c.captado_por, "Fechado por": c.fechado_por, Comissão: k.valor, Regra: k.regra, "Comissão paga": c.comissao_paga ? "Sim" : "Não", Observação: c.obs }; }));

  // ---------- Contas e despesas ----------
  V.contas = () => {
    const L = D.S.contas.filter((c) => c.vencimento.slice(0, 7) === st.ym || (c.status !== "paga" && c.status !== "cancelada" && c.vencimento < st.ym + "-01")).filter((c) => !st.busca || [c.descricao, c.fornecedor, c.categoria].join(" ").toLowerCase().includes(st.busca.toLowerCase())).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const mes = L.filter((c) => c.status !== "cancelada"), pagas = mes.filter((c) => c.status === "paga"), abertas = mes.filter((c) => c.status !== "paga");
    const cat = {}; mes.forEach((c) => (cat[c.categoria || "Outros"] = (cat[c.categoria || "Outros"] || 0) + +c.valor));
    const maior = Object.entries(cat).sort((a, b) => b[1] - a[1])[0];
    const fixasFaltando = fixasParaGerar();
    const h = hoje();
    return `<h2>Contas e despesas da Lar+ · ${esc(R.ymNome(st.ym))}</h2><p class="sub">Cadastre a conta ou cole a linha digitável do boleto: valor e vencimento são lidos sozinhos. Com "Lançar no Imobzi", a despesa vai para Finanças › Lançamentos do Imobzi na data do vencimento, com o código de barras.</p>
    <div class="kpis">${kpi("Total de contas do mês", brl(soma(mes, (c) => c.valor)), mes.length + " lançamentos", "hot")}${kpi("Pago", brl(soma(pagas, (c) => c.valor)), pagas.length + " contas")}${kpi("Em aberto", brl(soma(abertas, (c) => c.valor)), abertas.filter((c) => c.vencimento < h).length + " vencida(s)", abertas.some((c) => c.vencimento < h) ? "bad" : "")}${kpi("Maior categoria", maior ? maior[0] : "—", maior ? brl(maior[1]) : "")}</div>
    <div class="bar sec"><input type="search" id="busca" placeholder="Buscar conta, fornecedor ou categoria" value="${esc(st.busca)}">${pode("admin", "financeiro") ? `<button class="pri" data-a="novaConta">Nova conta / boleto</button>${fixasFaltando.length ? `<button data-a="gerarFixas">Gerar ${fixasFaltando.length} contas fixas de ${esc(R.ymNome(st.ym))}</button>` : ""}<button data-a="lancarTodas">Lançar pendentes no Imobzi</button>` : ""}<button data-a="csvContas">Baixar Excel</button></div>
    <div class="tw"><table class="stack"><thead><tr><th>Vencimento</th><th>Conta</th><th>Categoria</th><th class="n">Valor</th><th>Situação</th><th>Imobzi</th><th></th></tr></thead><tbody>
    ${L.map((c) => { const atr = c.status !== "paga" && c.status !== "cancelada" && c.vencimento < h; return `<tr><td>${tag(brAno(c.vencimento), atr ? "bad" : R.dias(h, c.vencimento) <= 3 && c.status !== "paga" ? "warn" : "")}</td><td>${esc(c.descricao)}<small>${esc([c.fornecedor, c.recorrente ? "fixa mensal" : "", c.linha_digitavel ? "com boleto" : ""].filter(Boolean).join(" · "))}</small></td><td>${esc(c.categoria)}</td><td class="n"><b>${esc(brl(c.valor))}</b></td>
      <td>${tag(rotulo.conta[c.status], c.status === "paga" ? "ok" : c.status === "a_lancar" ? "warn" : c.status === "cancelada" ? "" : "info")}</td>
      <td>${c.imobzi_transacao_id ? tag("Lançada", "ok") : c.imobzi_erro ? `${tag("Falhou", "bad")}<small>${esc(c.imobzi_erro.slice(0, 90))}</small>` : "—"}</td>
      <td>${pode("admin", "financeiro") ? `${!c.imobzi_transacao_id && c.status === "a_lancar" ? `<button class="sm pri" data-lancar="${esc(c.id)}">Lançar no Imobzi</button> ` : ""}${c.status !== "paga" && c.status !== "cancelada" ? `<button class="sm" data-pagar="${esc(c.id)}">Marcar paga</button> ` : ""}${c.linha_digitavel ? `<button class="sm" data-copiar="${esc(c.id)}">Copiar código</button> ` : ""}<button class="sm" data-conta="${esc(c.id)}">Editar</button>` : ""}</td></tr>`; }).join("") || `<tr><td colspan="7">${vazio('Nenhuma conta neste mês. Use "Nova conta" ou "Gerar contas fixas".')}</td></tr>`}</tbody></table></div>`;
  };
  function fixasParaGerar() {
    const ant = R.ymAdd(st.ym, -1);
    const doMes = new Set(D.S.contas.filter((c) => c.vencimento.slice(0, 7) === st.ym).map((c) => c.descricao.toLowerCase()));
    return D.S.contas.filter((c) => c.recorrente && c.vencimento.slice(0, 7) === ant && c.status !== "cancelada" && !doMes.has(c.descricao.toLowerCase()));
  }
  function editarConta(c) {
    form(c.id ? "Editar conta" : "Nova conta / boleto", [
      { k: "linha_digitavel", l: "Linha digitável ou código de barras do boleto", v: c.linha_digitavel, wide: 1, ph: "Cole aqui: valor e vencimento são preenchidos" },
      { k: "descricao", l: "Descrição", v: c.descricao, req: 1 }, { k: "fornecedor", l: "Fornecedor", v: c.fornecedor },
      { k: "categoria", l: "Categoria", type: "select", opts: CATS, v: c.categoria || "Outros" }, { k: "valor", l: "Valor (R$)", type: "number", v: c.valor, req: 1 },
      { k: "vencimento", l: "Vencimento", type: "date", v: c.vencimento, req: 1 }, { k: "status", l: "Situação", type: "select", opts: Object.entries(rotulo.conta), v: c.status || "a_lancar" },
      { k: "recorrente", l: "Conta fixa (repete todo mês)", type: "check", v: c.recorrente },
      { k: "lancar", l: "Lançar no Imobzi ao salvar", type: "check", v: !c.id && D.cfg.imobzi?.lancar_despesas },
      { k: "arquivo", l: "Anexar boleto ou comprovante (PDF ou imagem)", type: "file", accept: "application/pdf,image/*", wide: 1 },
      { k: "alternativa", l: "Alternativa mais barata (plano, fornecedor)", v: c.alternativa, wide: 1, ph: "Ex.: plano anual, pacote menor, outro fornecedor" },
      { k: "valor_alternativa", l: "Valor mensal da alternativa (R$)", type: "number", v: c.valor_alternativa },
    ], async (o) => {
      const { lancar, arquivo, ...dados } = o;
      if (arquivo) dados[dados.status === "paga" ? "comprovante_path" : "boleto_path"] = await D.anexar(arquivo, "contas");
      if (dados.status === "paga" && !c.pago_em) dados.pago_em = hoje();
      const salvo = await D.salvar("contas", { ...c, ...dados });
      if (lancar && !salvo.imobzi_transacao_id) { try { await D.funcao("imobzi-despesa", { acao: "lancar", conta_id: salvo.id }); await D.carregar(); toast("Conta salva e lançada no Imobzi"); } catch (e) { await D.carregar(); toast("Conta salva, mas o Imobzi recusou: " + e.message); } }
      else toast("Conta salva");
    }, { excluir: c.id ? () => D.excluir("contas", c.id) : null });
    const l = $("#f_linha_digitavel");
    l.addEventListener("input", () => { const r = R.lerBoleto(l.value); if (r) { if (r.valor) $("#f_valor").value = r.valor; if (r.venc) $("#f_vencimento").value = r.venc; $("#f_msg").style.color = "var(--ok)"; $("#f_msg").textContent = `Boleto de ${r.tipo} lido: ${brl(r.valor)}${r.venc ? " · vence " + brAno(r.venc) : " · confira o vencimento"}`; } });
  }
  A.novaConta = () => editarConta({});
  A.gerarFixas = () => tentar(async () => { const fx = fixasParaGerar(); for (const c of fx) { const { id, imobzi_transacao_id, imobzi_erro, pago_em, comprovante_path, boleto_path, linha_digitavel, criado_em, criado_por, ...base } = c; await D.salvar("contas", { ...base, origem_id: c.id, status: "a_lancar", vencimento: R.diaNoMes(st.ym, +c.vencimento.slice(8, 10)) }); } }, "Contas fixas do mês geradas. Confira valores e cole os boletos.");
  A.lancarTodas = () => tentar(async () => {
    const pend = D.S.contas.filter((c) => c.vencimento.slice(0, 7) === st.ym && !c.imobzi_transacao_id && c.status !== "cancelada");
    if (!pend.length) return toast("Nenhuma conta pendente de lançamento.");
    let ok = 0, falhas = 0; for (const c of pend) { try { await D.funcao("imobzi-despesa", { acao: "lancar", conta_id: c.id }); ok++; } catch (e) { falhas++; } }
    await D.carregar(); toast(`${ok} lançadas no Imobzi${falhas ? `, ${falhas} com falha (veja a coluna Imobzi)` : ""}`);
  });
  A.csvContas = () => baixarCSV("contas-" + st.ym, D.S.contas.filter((c) => c.vencimento.slice(0, 7) === st.ym).map((c) => ({ Vencimento: brAno(c.vencimento), Descrição: c.descricao, Fornecedor: c.fornecedor, Categoria: c.categoria, Valor: +c.valor, Situação: rotulo.conta[c.status], "Pago em": brAno(c.pago_em), Fixa: c.recorrente ? "Sim" : "Não", "Lançada no Imobzi": c.imobzi_transacao_id ? "Sim" : "Não", "Linha digitável": c.linha_digitavel })));

  // ---------- Redução de custos ----------
  V.custos = () => {
    const ult = {}; D.S.contas.filter((c) => c.recorrente && c.status !== "cancelada").sort((a, b) => a.vencimento.localeCompare(b.vencimento)).forEach((c) => (ult[c.descricao.toLowerCase()] = c));
    const L = Object.values(ult), tot = soma(L, (c) => c.valor);
    const cat = {}; L.forEach((c) => (cat[c.categoria || "Outros"] = (cat[c.categoria || "Outros"] || 0) + +c.valor));
    const mx = Math.max(1, ...Object.values(cat));
    const op = L.filter((c) => c.valor_alternativa != null && +c.valor_alternativa < +c.valor).map((c) => ({ c, eco: R.r2(c.valor - c.valor_alternativa) })).sort((a, b) => b.eco - a.eco);
    const eco = soma(op, (o) => o.eco);
    // despesas que subiram mais de 10% em relação ao mês anterior
    const ant = {}; D.S.contas.filter((c) => c.vencimento.slice(0, 7) === R.ymAdd(st.ym, -1)).forEach((c) => (ant[c.descricao.toLowerCase()] = +c.valor));
    const subiu = D.S.contas.filter((c) => c.vencimento.slice(0, 7) === st.ym && ant[c.descricao.toLowerCase()] && +c.valor > ant[c.descricao.toLowerCase()] * 1.1);
    const semAlt = L.filter((c) => c.valor_alternativa == null).sort((a, b) => b.valor - a.valor).slice(0, 6);
    return `<h2>${eco ? `Dá para economizar ${esc(brl(eco))} por mês` : `${esc(brl(tot))} por mês em despesas fixas`}</h2><p class="sub">${eco ? `São ${esc(brl(eco * 12))} por ano, ${Math.round((eco / (tot || 1)) * 100)}% das despesas fixas (${esc(brl(tot))}/mês). ` : ""}Toda conta marcada como fixa entra aqui. Em cada conta, registre uma alternativa (plano menor, plano anual, outro fornecedor) e a CRM mostra a economia.</p>
    <div class="grid2"><div class="card"><h3>Despesa fixa por categoria</h3>${Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="hbar"><span>${esc(c)}</span><div><i style="width:${(v / mx) * 100}%"></i></div><b>${esc(brl(v))}</b></div>`).join("") || vazio("Nenhuma conta fixa cadastrada.")}</div>
    <div class="card"><h3>Oportunidades registradas</h3>${op.length ? `<ul class="lista">${op.map((o) => `<li><div>${esc(o.c.descricao)}<small>${esc(brl(o.c.valor))} → ${esc(brl(o.c.valor_alternativa))} · ${esc(o.c.alternativa || "alternativa")}</small></div><b style="color:var(--ok)">−${esc(brl(o.eco))}/mês</b></li>`).join("")}</ul>` : vazio("Nenhuma alternativa registrada ainda.")}</div></div>
    <div class="sec grid2"><div class="card"><h3>Maiores despesas sem alternativa avaliada</h3>${semAlt.length ? `<ul class="lista">${semAlt.map((c) => `<li><div>${esc(c.descricao)}<small>${esc(c.categoria)} · ${esc(c.fornecedor || "")}</small></div><span><b>${esc(brl(c.valor))}</b> <button class="sm" data-conta="${esc(c.id)}">Avaliar</button></span></li>`).join("")}</ul>` : vazio("Todas as despesas fixas já têm alternativa avaliada.")}</div>
    <div class="card"><h3>Subiram mais de 10% neste mês</h3>${subiu.length ? `<ul class="lista">${subiu.map((c) => `<li><div>${esc(c.descricao)}<small>${esc(brl(ant[c.descricao.toLowerCase()]))} → ${esc(brl(c.valor))}</small></div>${tag("+" + Math.round((c.valor / ant[c.descricao.toLowerCase()] - 1) * 100) + "%", "bad")}</li>`).join("")}</ul>` : vazio("Nenhum aumento acima de 10% em relação ao mês anterior.")}</div></div>`;
  };

  // ---------- Manutenção ----------
  const MST = { solicitada: "Solicitada", visita: "Visita / orçamento", aprovada: "Aprovada", em_execucao: "Em execução", concluida: "Concluída", cancelada: "Cancelada" };
  const PAG = { lar: "Lar+", proprietario: "Proprietário (desconta no repasse)", inquilino: "Inquilino", a_definir: "A definir" };
  V.manutencao = () => {
    const L = D.S.manutencoes.filter((m) => (m.data || "").slice(0, 7) === st.ym || !["concluida", "cancelada"].includes(m.status)).sort((a, b) => (b.data || "").localeCompare(a.data || ""));
    return `<h2>Manutenção · ${esc(R.ymNome(st.ym))}</h2><p class="sub">Quem paga define o efeito: "Lar+" entra como custo da empresa; "Proprietário" é descontado no repasse do mês escolhido.</p>
    <div class="kpis">${kpi("Pago pela Lar+", brl(soma(L.filter((m) => m.pagador === "lar"), (m) => m.valor)), L.filter((m) => m.pagador === "lar").length + " serviço(s)", "hot")}${kpi("Descontado de proprietários", brl(soma(L.filter((m) => m.descontar_repasse), (m) => m.valor)), "nos repasses")}${kpi("Em aberto", String(L.filter((m) => !["concluida", "cancelada"].includes(m.status)).length), "solicitadas, em orçamento ou execução")}${kpi("Pagador a definir", String(L.filter((m) => m.pagador === "a_definir").length), "decidir com proprietário")}</div>
    <div class="bar sec"><button class="pri" data-a="novaManut">Nova manutenção</button></div>
    <div class="tw"><table class="stack"><thead><tr><th>Data</th><th>Imóvel</th><th>Serviço</th><th>Situação</th><th>Quem paga</th><th>Prestador</th><th class="n">Valor</th><th>Trello</th></tr></thead><tbody>
    ${L.map((m) => { const l = loc(m.locacao_id); return `<tr class="click" data-manut="${esc(m.id)}"><td>${esc(brAno(m.data))}</td><td>${esc(l?.imovel || m.imovel || "—")}<small>${l ? "Locação " + esc(l.codigo) + " · " + esc(l.proprietario) : ""}</small></td><td>${esc(m.titulo)}<small>${esc(m.descricao || "")}</small></td><td>${tag(MST[m.status], m.status === "concluida" ? "ok" : m.status === "cancelada" ? "" : "warn")}</td><td>${tag(PAG[m.pagador].split(" ")[0], m.pagador === "lar" ? "bad" : m.pagador === "a_definir" ? "warn" : "info")}</td><td>${esc(m.prestador || "—")}</td><td class="n">${m.valor ? esc(brl(m.valor)) : "—"}</td><td>${m.trello_url && /^https:\/\//.test(m.trello_url) ? `<a href="${esc(m.trello_url)}" target="_blank" rel="noopener">cartão</a>` : "—"}</td></tr>`; }).join("") || `<tr><td colspan="8">${vazio("Nenhuma manutenção.")}</td></tr>`}</tbody></table></div>`;
  };
  function editarManut(m) {
    const ops = [["", "Sem vínculo"], ...D.S.locacoes.slice().sort((a, b) => String(a.imovel).localeCompare(b.imovel)).map((l) => [l.id, `${l.codigo} · ${l.imovel}`])];
    form(m.id ? "Manutenção" : "Nova manutenção", [
      { k: "locacao_id", l: "Locação", type: "select", opts: ops, v: m.locacao_id || "", wide: 1 }, { k: "titulo", l: "Serviço", v: m.titulo, req: 1, wide: 1 },
      { k: "descricao", l: "Detalhes", type: "area", v: m.descricao }, { k: "data", l: "Data", type: "date", v: m.data || hoje() },
      { k: "status", l: "Situação", type: "select", opts: Object.entries(MST), v: m.status || "solicitada" }, { k: "pagador", l: "Quem paga", type: "select", opts: Object.entries(PAG), v: m.pagador || "a_definir" },
      { k: "prestador", l: "Prestador", v: m.prestador }, { k: "valor", l: "Valor (R$)", type: "number", v: m.valor },
      { k: "competencia_desconto", l: "Mês do desconto no repasse", type: "month", v: (m.competencia_desconto || st.ym).slice(0, 7) },
      { k: "trello_url", l: "Link do cartão no Trello", v: m.trello_url, wide: 1 },
    ], async (o) => { await D.salvar("manutencoes", { ...m, ...o, locacao_id: o.locacao_id || null, descontar_repasse: o.pagador === "proprietario", competencia_desconto: o.pagador === "proprietario" && o.competencia_desconto ? o.competencia_desconto + "-01" : null }); }, { excluir: m.id ? () => D.excluir("manutencoes", m.id) : null });
  }
  A.novaManut = () => editarManut({});

  // ---------- Carteira ----------
  V.carteira = () => {
    const q = st.busca.toLowerCase(), h = hoje();
    const L = D.S.locacoes.filter((l) => !q || [l.codigo, l.imovel, l.proprietario, l.inquilino, l.garantia].join(" ").toLowerCase().includes(q)).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), "pt", { numeric: true }));
    const ativos = D.S.locacoes.filter((l) => R.ativaEm(l, h.slice(0, 7)));
    const ticket = ativos.length ? soma(ativos, (l) => l.aluguel) / ativos.length : 0;
    return `<h2>Carteira de locações</h2><p class="sub">Vem do Imobzi. O dia de repasse próprio (ex.: dia 25) é a única informação editada aqui; o resto se corrige no Imobzi e chega na próxima atualização.</p>
    <div class="kpis">${kpi("Locações ativas", String(ativos.length), "de " + D.S.locacoes.length + " na carteira", "hot")}${kpi("Aluguéis por mês", brl(soma(ativos, (l) => l.aluguel)), "ticket médio " + brl(ticket))}${kpi("Taxa média", (soma(ativos, (l) => l.taxa_adm_pct) / (ativos.length || 1)).toFixed(1).replace(".", ",") + "%", "de administração")}${kpi("Terminam em 60 dias", String(ativos.filter((l) => l.fim && R.dias(h, l.fim) <= 60 && R.dias(h, l.fim) >= 0).length), "renovar ou preparar saída")}</div>
    <div class="bar sec"><input type="search" id="busca" placeholder="Buscar" value="${esc(st.busca)}"><button data-a="csvCarteira">Baixar Excel</button></div>
    <div class="tw"><table class="stack"><thead><tr><th>Cód.</th><th>Imóvel</th><th>Proprietário</th><th>Inquilino</th><th class="n">Aluguel</th><th class="n">Taxa</th><th>Venc. / repasse</th><th>Vigência</th><th>Garantia</th></tr></thead><tbody>
    ${L.map((l) => `<tr class="click" data-loc="${esc(l.id)}"><td>${esc(l.codigo)}</td><td>${esc(l.imovel)}<small>Imóvel ${esc(l.imovel_codigo)}</small></td><td>${esc(l.proprietario)}<small>${esc(l.proprietario_pix || "")}</small></td><td>${esc(l.inquilino)}<small>${l.inquilino_whatsapp ? esc(l.inquilino_whatsapp) : "sem WhatsApp"}</small></td><td class="n">${esc(brl(l.aluguel))}</td><td class="n">${esc(l.taxa_adm_pct)}%</td><td>dia ${esc(l.dia_vencimento)} / ${l.dia_repasse ? "dia " + esc(l.dia_repasse) : "+" + esc(D.cfg.repasse?.dias_apos_vencimento) + " dias"}</td><td>${esc(brAno(l.inicio))}${l.fim ? " a " + esc(brAno(l.fim)) : ""}</td><td>${esc(l.garantia || "—")}</td></tr>`).join("") || `<tr><td colspan="9">${vazio(D.S.locacoes.length ? "Nada encontrado." : 'Carteira vazia. Configure a chave do Imobzi e clique em "Atualizar agora".')}</td></tr>`}</tbody></table></div>`;
  };
  function editarLoc(l) {
    if (!pode("admin", "financeiro")) return;
    form("Locação · cód. " + l.codigo, [{ k: "dia_repasse", l: "Dia de repasse próprio (vazio = vencimento + " + (D.cfg.repasse?.dias_apos_vencimento || 10) + " dias)", type: "number", v: l.dia_repasse }], async (o) => {
      const { error } = D.demo ? {} : await D.sb.rpc("definir_dia_repasse", { p_id: l.id, p_dia: o.dia_repasse });
      if (error) throw error; l.dia_repasse = o.dia_repasse;
    }, { extra: `<p class="dica">${esc(l.imovel)} · ${esc(l.proprietario)} → ${esc(l.inquilino)}</p>` });
  }
  A.csvCarteira = () => baixarCSV("carteira-" + hoje(), D.S.locacoes.map((l) => ({ "Cód.": l.codigo, "Cód. imóvel": l.imovel_codigo, Imóvel: l.imovel, Proprietário: l.proprietario, "Conta/PIX": l.proprietario_pix, Inquilino: l.inquilino, WhatsApp: l.inquilino_whatsapp, Aluguel: +l.aluguel, "Taxa %": +l.taxa_adm_pct, "Dia venc.": l.dia_vencimento, "Dia repasse": l.dia_repasse, Início: brAno(l.inicio), Fim: brAno(l.fim), Garantia: l.garantia })));

  // ---------- Regras e usuários ----------
  V.regras = () => {
    const c = D.cfg, adm = pode("admin");
    const dis = adm ? "" : "disabled";
    const s = D.S.sync_log;
    const PAP = { admin: "Administrador", financeiro: "Financeiro", atendente: "Atendente", leitura: "Só leitura" };
    return `<h2>Regras e usuários</h2><p class="sub">Valem para todos os cálculos da CRM. Só administradores alteram.</p>
    <div class="grid2"><form class="card" id="fRegras"><h3>Comissões e metas</h3><div class="grid2" style="gap:10px">
      <label>Atendente: valor por imóvel captado e alugado (R$)<input type="number" step="any" id="r_atendente_valor" value="${esc(c.comissao?.atendente_valor)}" ${dis}></label>
      <label>Corretor: % do aluguel na captação<input type="number" step="any" id="r_corretor_pct" value="${esc(c.comissao?.corretor_pct)}" ${dis}></label>
      <label>Meta de locações no mês (por pessoa)<input type="number" id="r_meta_locacoes" value="${esc(c.comissao?.meta_locacoes)}" ${dis}></label>
      <label>Bônus por locação ao bater a meta (R$)<input type="number" step="any" id="r_bonus_meta" value="${esc(c.comissao?.bonus_meta)}" ${dis}></label></div>
      <h3 class="sec">Repasse</h3><div class="grid2" style="gap:10px">
      <label>Repasse quantos dias após o vencimento<input type="number" id="r_dias_apos_vencimento" value="${esc(c.repasse?.dias_apos_vencimento)}" ${dis}></label>
      <label>Taxa no aniversário do contrato (%)<input type="number" step="any" id="r_taxa_aniversario_pct" value="${esc(c.repasse?.taxa_aniversario_pct)}" ${dis}></label>
      <label class="ck"><input type="checkbox" id="r_cobrar_aniversario" ${c.repasse?.cobrar_aniversario ? "checked" : ""} ${dis}>Cobrar a taxa de aniversário a cada 12 meses</label></div>
      <h3 class="sec">Cobrança</h3><div class="grid2" style="gap:10px">
      <label>Multa por atraso (%)<input type="number" step="any" id="r_multa_pct" value="${esc(c.cobranca?.multa_pct)}" ${dis}></label>
      <label>Juros ao mês (%)<input type="number" step="any" id="r_juros_mes_pct" value="${esc(c.cobranca?.juros_mes_pct)}" ${dis}></label>
      <label>Aviso formal / garantia após (dias)<input type="number" id="r_aviso_formal_dias" value="${esc(c.cobranca?.aviso_formal_dias)}" ${dis}></label></div>
      ${adm ? '<div class="bar sec"><button class="pri">Salvar regras</button></div>' : ""}</form>
    <div class="card"><h3>Integração com o Imobzi</h3><p class="sub" style="margin:0 0 10px">Locações e faturas são atualizadas sozinhas a cada 3 horas pela API oficial do Imobzi, e também pelo botão "Atualizar agora". O que é lançado aqui (repasses, descontos, NF, cobranças, comissões, contas) nunca é apagado pela atualização.</p>
      <label>Conta financeira do Imobzi que recebe as despesas<select id="r_conta_fin" ${dis}>${contasFinAchadas.length ? '<option value="">Escolha…</option>' + contasFinAchadas.map((x) => `<option value="${esc(x.id)}"${String(escolha.conta ?? c.imobzi?.conta_financeira_id) === x.id ? " selected" : ""}>${esc(x.nome || x.id)}</option>`).join("") : `<option value="">${c.imobzi?.conta_financeira_id ? esc(c.imobzi.conta_financeira_nome || "Conta " + c.imobzi.conta_financeira_id) : "Escolha…"}</option>`}</select></label>
      ${adm ? '<div class="bar" style="margin-top:8px"><button data-a="buscarContasFin" type="button">Buscar contas no Imobzi</button></div>' : ""}
      <label style="margin-top:10px">Contato padrão no Imobzi (para quem a despesa é paga quando o fornecedor não for encontrado)<select id="r_contato" ${dis}>${contatosAchados.length ? '<option value="">Escolha…</option>' + contatosAchados.map((x, i) => `<option value="${i}"${escolha.contato === String(i) ? " selected" : ""}>${esc(x.name || x.db_id)}</option>`).join("") : `<option value="">${c.imobzi?.contato_padrao?.name ? esc(c.imobzi.contato_padrao.name) : "Nenhum"}</option>`}</select></label>
      ${adm ? '<div class="bar" style="margin-top:8px"><input type="search" id="r_contato_busca" placeholder="Nome do contato no Imobzi (ex.: Lar+ Imobiliária)"><button data-a="buscarContatoImobzi" type="button">Buscar</button></div>' : ""}
      <label class="ck"><input type="checkbox" id="r_lancar" ${c.imobzi?.lancar_despesas ? "checked" : ""} ${dis}>Ao cadastrar uma conta, já marcar "Lançar no Imobzi"</label>
      <h3 class="sec">Últimas atualizações</h3>${s.length ? `<ul class="lista">${s.map((x) => `<li><div>${esc(new Date(x.inicio).toLocaleString("pt-BR"))}<small>${x.ok ? esc(`${x.contagens?.locacoes ?? 0} locações · ${x.contagens?.faturas ?? 0} faturas`) : esc(x.mensagem || "em andamento")}</small></div>${x.ok ? tag("ok", "ok") : x.ok === false ? tag("falhou", "bad") : tag("rodando")}</li>`).join("")}</ul>` : vazio("Nenhuma atualização ainda.")}</div></div>
    ${adm ? `<div class="sec card"><h3>Usuários</h3><p class="sub">Quem cria acesso entra bloqueado até um administrador liberar. Financeiro altera repasses e contas; atendente registra cobranças, conquistados e manutenção; leitura só consulta.</p><div class="tw"><table class="stack"><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Acesso</th></tr></thead><tbody>${D.S.perfis.map((p) => `<tr><td>${esc(p.nome)}</td><td>${esc(p.email)}</td><td><select data-papel="${esc(p.id)}" ${p.id === D.perfil.id ? "disabled" : ""}>${Object.entries(PAP).map(([k, v]) => `<option value="${k}"${p.papel === k ? " selected" : ""}>${v}</option>`).join("")}</select></td><td>${p.id === D.perfil.id ? tag("você", "info") : `<button class="sm${p.ativo ? "" : " pri"}" data-ativo="${esc(p.id)}">${p.ativo ? "Bloquear" : "Liberar acesso"}</button>`}</td></tr>`).join("")}</tbody></table></div></div>` : ""}`;
  };
  A.buscarContatoImobzi = () => tentar(async () => {
    const r = await D.funcao("imobzi-despesa", { acao: "contatos", texto: $("#r_contato_busca").value });
    contatosAchados = r.contatos;
    toast(r.contatos.length ? r.contatos.length + " contato(s) encontrados. Escolha e salve as regras." : "Nenhum contato com esse nome no Imobzi.");
  });
  A.buscarContasFin = () => tentar(async () => {
    const r = await D.funcao("imobzi-despesa", { acao: "contas_financeiras" });
    contasFinAchadas = r.contas;
    toast(r.contas.length + " contas encontradas no Imobzi. Escolha e salve as regras.");
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "fRegras") return; e.preventDefault();
    const n = (id) => +$("#r_" + id).value;
    tentar(async () => {
      await D.salvar("config", { chave: "comissao", valor: { atendente_valor: n("atendente_valor"), corretor_pct: n("corretor_pct"), meta_locacoes: n("meta_locacoes"), bonus_meta: n("bonus_meta") } });
      await D.salvar("config", { chave: "repasse", valor: { dias_apos_vencimento: n("dias_apos_vencimento"), taxa_aniversario_pct: n("taxa_aniversario_pct"), cobrar_aniversario: $("#r_cobrar_aniversario").checked } });
      await D.salvar("config", { chave: "cobranca", valor: { multa_pct: n("multa_pct"), juros_mes_pct: n("juros_mes_pct"), aviso_formal_dias: n("aviso_formal_dias") } });
      const iCt = $("#r_contato").value;
      await D.salvar("config", { chave: "imobzi", valor: { ...(D.cfg.imobzi || {}), conta_financeira_id: $("#r_conta_fin").value || D.cfg.imobzi?.conta_financeira_id || null, conta_financeira_nome: (contasFinAchadas.find((x) => x.id === $("#r_conta_fin").value) || {}).nome || D.cfg.imobzi?.conta_financeira_nome || null, contato_padrao: iCt !== "" && contatosAchados[+iCt] ? contatosAchados[+iCt] : D.cfg.imobzi?.contato_padrao || null, lancar_despesas: $("#r_lancar").checked } });
    }, "Regras salvas");
  });
  document.addEventListener("change", (e) => {
    const id = e.target.dataset.papel; if (!id) return;
    const p = D.S.perfis.find((x) => x.id === id); tentar(() => D.salvar("perfis", { ...p, papel: e.target.value }), "Papel atualizado");
  });

  // ---------- cliques das telas ----------
  document.addEventListener("click", (e) => {
    const ym = e.target.closest("tr[data-ym]"); if (ym && !ym.closest("dialog")) { st.ym = ym.dataset.ym; $("#mes").value = st.ym; render(); window.scrollTo(0, 0); return; }
    const b = e.target.closest("[data-novoconq],[data-conq],[data-conta],[data-lancar],[data-pagar],[data-copiar],[data-manut],[data-loc],[data-ativo]");
    if (!b || b.closest("dialog")) return;
    const d = b.dataset;
    if (d.novoconq) { const l = loc(d.novoconq); editarConq({ locacao_id: l.id, tipo: "locacao", data: l.inicio, codigo: l.codigo, imovel: l.imovel, cliente: l.inquilino, proprietario: l.proprietario, valor: l.aluguel, captacao: "imobiliaria" }); }
    else if (d.conq) editarConq(D.S.conquistados.find((x) => x.id === d.conq));
    else if (d.conta) editarConta(D.S.contas.find((x) => x.id === d.conta));
    else if (d.lancar) tentar(async () => { b.disabled = true; await D.funcao("imobzi-despesa", { acao: "lancar", conta_id: d.lancar }); await D.carregar(); }, "Despesa lançada no Imobzi");
    else if (d.pagar) { const c = D.S.contas.find((x) => x.id === d.pagar); tentar(() => D.salvar("contas", { ...c, status: "paga", pago_em: hoje() }), "Conta marcada como paga"); }
    else if (d.copiar) copiar(D.S.contas.find((x) => x.id === d.copiar).linha_digitavel);
    else if (d.manut) editarManut(D.S.manutencoes.find((x) => x.id === d.manut));
    else if (d.loc) editarLoc(loc(d.loc));
    else if (d.ativo) { const p = D.S.perfis.find((x) => x.id === d.ativo); tentar(() => D.salvar("perfis", { ...p, ativo: !p.ativo }), p.ativo ? "Acesso bloqueado" : "Acesso liberado"); }
  });

  CRM.iniciar();
})();
