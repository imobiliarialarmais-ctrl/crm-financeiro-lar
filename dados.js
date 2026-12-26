// Camada de dados: Supabase (login, tabelas, funções do Imobzi) ou modo demonstração (?demo).
(function () {
  const TABELAS = ["config", "locacoes", "faturas", "repasses", "cobrancas", "conquistados", "contas", "manutencoes", "sync_log", "perfis"];
  const demo = new URLSearchParams(location.search).has("demo");
  const D = { demo, S: {}, eu: null, perfil: null, cfg: {} };
  TABELAS.forEach((t) => (D.S[t] = []));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
  const ordem = { sync_log: "inicio" };

  if (!demo) {
    D.sb = window.supabase.createClient(CRM_CONFIG.supabaseUrl, CRM_CONFIG.supabaseKey);
    D.sessao = async () => (await D.sb.auth.getSession()).data.session;
    D.entrar = async (email, senha) => { const { error } = await D.sb.auth.signInWithPassword({ email, password: senha }); if (error) throw error; };
    D.cadastrar = async (nome, email, senha) => { const { error } = await D.sb.auth.signUp({ email, password: senha, options: { data: { nome } } }); if (error) throw error; };
    D.esqueci = async (email) => { const { error } = await D.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw error; };
    D.novaSenha = async (senha) => { const { error } = await D.sb.auth.updateUser({ password: senha }); if (error) throw error; };
    D.sair = () => D.sb.auth.signOut();
    D.carregarPerfil = async () => {
      const s = await D.sessao(); if (!s) return null;
      D.eu = s.user;
      const { data } = await D.sb.from("perfis").select("*").eq("id", s.user.id).maybeSingle();
      D.perfil = data; return data;
    };
    D.carregar = async () => {
      await Promise.all(TABELAS.map(async (t) => {
        let q = D.sb.from(t).select("*");
        if (t === "sync_log") q = q.order("inicio", { ascending: false }).limit(5);
        if (t === "faturas") q = q.select("id,locacao_id,competencia,vencimento,valor,valor_pago,pago_em,status,boleto_url,pagador,pagador_whatsapp,imovel");
        if (t === "locacoes") q = q.select("id,codigo,imovel_codigo,imovel,proprietario,proprietario_pix,inquilino,inquilino_whatsapp,aluguel,taxa_adm_pct,taxa_1o_aluguel,dia_vencimento,dia_repasse,garantia,inicio,fim,status,sincronizado_em");
        const { data, error } = await q;
        if (error) throw new Error(t + ": " + error.message);
        D.S[t] = data || [];
      }));
      D.cfg = Object.fromEntries(D.S.config.map((c) => [c.chave, c.valor]));
    };
    D.salvar = async (t, row) => {
      const { data, error } = await D.sb.from(t).upsert(row).select().single();
      if (error) throw error;
      const i = D.S[t].findIndex((x) => x.id === data.id); i < 0 ? D.S[t].push(data) : (D.S[t][i] = data);
      if (t === "config") D.cfg[data.chave] = data.valor;
      return data;
    };
    D.excluir = async (t, id) => { const { error } = await D.sb.from(t).delete().eq("id", id); if (error) throw error; D.S[t] = D.S[t].filter((x) => x.id !== id); };
    D.funcao = async (nome, body) => {
      const { data, error } = await D.sb.functions.invoke(nome, { body });
      if (error) { let msg = error.message; try { msg = (await error.context.json()).erro || msg; } catch (e) {} throw new Error(msg); }
      if (data && data.ok === false) throw new Error(data.erro || "erro");
      return data;
    };
    D.anexar = async (arquivo, pasta) => {
      const path = `${pasta}/${Date.now()}-${arquivo.name.replace(/[^\w.-]+/g, "_")}`;
      const { error } = await D.sb.storage.from("anexos").upload(path, arquivo); if (error) throw error; return path;
    };
    D.linkAnexo = async (path) => (await D.sb.storage.from("anexos").createSignedUrl(path, 300)).data?.signedUrl;
    return (window.D = D);
  }

  // ---------------- modo demonstração (dados fictícios, só no navegador) ----------------
  D.sessao = async () => ({ user: { id: "demo", email: "demo@larmais" } });
  D.carregarPerfil = async () => (D.perfil = { id: "demo", nome: "Demonstração", papel: "admin", ativo: true });
  D.sair = async () => { location.search = ""; };
  D.salvar = async (t, row) => {
    row = { ...row, id: row.id || (t === "config" ? row.chave : uid()) };
    const k = t === "config" ? "chave" : "id";
    const i = D.S[t].findIndex((x) => x[k] === row[k]); i < 0 ? D.S[t].push(row) : (D.S[t][i] = { ...D.S[t][i], ...row });
    if (t === "config") D.cfg[row.chave] = row.valor;
    return row;
  };
  D.excluir = async (t, id) => { D.S[t] = D.S[t].filter((x) => x.id !== id); };
  D.funcao = async (nome, body) => {
    await new Promise((r) => setTimeout(r, 500));
    if (nome === "imobzi-sync") { D.S.sync_log.unshift({ id: uid(), inicio: new Date().toISOString(), fim: new Date().toISOString(), ok: true, contagens: { locacoes: D.S.locacoes.length, faturas: D.S.faturas.length } }); return { ok: true }; }
    if (body.acao === "contatos") return { ok: true, contatos: [{ db_id: "900", type: "organization", name: "Lar+ Imobiliária" }] };
    if (body.acao === "contas_financeiras") return { ok: true, contas: [{ id: "101", nome: "Conta corrente Lar+" }, { id: "102", nome: "Conta repasses" }] };
    if (body.acao === "lancar") { const c = D.S.contas.find((x) => x.id === body.conta_id); c.imobzi_transacao_id = "demo-" + Math.floor(Math.random() * 9e4); if (c.status === "a_lancar") c.status = "lancada"; return { ok: true }; }
  };
  D.anexar = async (f) => "demo/" + f.name;
  D.linkAnexo = async () => null;
  D.carregar = async () => {
    if (D.S.locacoes.length) return;
    const hoje = R.iso(new Date()), cur = hoje.slice(0, 7), prev = R.ymAdd(cur, -1);
    const P = [
      ["Rua das Palmeiras, 120 · ap 32", "Helena Martins", "Bruno Albuquerque", 2800, 10, 10, null, "Seguro fiança", -20],
      ["Av. Beira Mar, 1450 · sala 4", "Construtora Vale Sul", "Ótica Visão Clara", 6500, 8, 10, null, "Caução", -30],
      ["Rua Ipê Amarelo, 77", "Roberto Siqueira", "Juliana Prado", 1950, 10, 20, null, "Fiador", -14],
      ["Rua XV de Novembro, 300 · ap 81", "Sônia Takahashi", "Diego Ferraz", 3400, 10, 20, 25, "Seguro fiança", -12],
      ["Alameda dos Anjos, 15 · casa 2", "Paulo Henrique Dias", "Mariana Lopes", 2200, 10, 30, null, "Título de capitalização", -9],
      ["Rua do Comércio, 88 · loja", "Irmãos Teixeira Ltda", "Padaria Bom Grão", 4800, 8, 30, 20, "Caução", -26],
      ["Rua Aurora, 501 · ap 12", "Lúcia Ramos", "Felipe Monteiro", 1700, 10, 10, null, "Seguro fiança", -7],
      ["Av. Central, 2100 · ap 1503", "Eduardo Nogueira", "Patrícia e Leandro Costa", 5200, 10, 20, 25, "Seguro fiança", -40],
      ["Rua das Acácias, 42", "Marta Cordeiro", "Thiago Batista", 2450, 10, 10, null, "Fiador", 0],
      ["Rua Primavera, 9 · ap 203", "Gustavo Lima", "Aline Ribeiro", 1600, 10, 30, null, "Seguro fiança", -18],
      ["Av. das Indústrias, 980 · galpão", "Logística Horizonte", "Metalúrgica Forte", 12500, 6, 10, null, "Caução", -36],
      ["Rua Santa Rita, 61", "Cecília Antunes", "Renato Moura", 2100, 10, 20, null, "Fiador", 0],
    ];
    P.forEach((p, i) => {
      const inicio = R.diaNoMes(R.ymAdd(cur, p[8]), p[5]);
      D.S.locacoes.push({ id: String(100 + i), codigo: String(i + 2), imovel_codigo: String(400 + i * 17), imovel: p[0], proprietario: p[1], proprietario_pix: i % 3 ? "PIX" : "TED", inquilino: p[2], inquilino_whatsapp: i === 6 ? "" : "(79) 95555-0" + (100 + i), aluguel: p[3], taxa_adm_pct: p[4], taxa_1o_aluguel: p[8] === 0 ? p[3] * 0.5 : 0, dia_vencimento: p[5], dia_repasse: p[6], garantia: p[7], inicio, status: "active" });
    });
    const atrasados = ["106", "109"];
    D.S.locacoes.forEach((l) => [R.ymAdd(cur, -2), prev, cur, R.ymAdd(cur, 1)].forEach((ym) => {
      if (!R.ativaEm(l, ym)) return;
      const venc = R.diaNoMes(ym, l.dia_vencimento);
      const pago = venc < hoje && !(atrasados.includes(l.id) && ym >= prev);
      D.S.faturas.push({ id: l.id + ym, locacao_id: l.id, competencia: ym + "-01", vencimento: venc, valor: l.aluguel, pago_em: pago ? R.addD(venc, -1) : null, status: pago ? "paid" : venc < hoje ? "overdue" : "pending", boleto_url: "https://my.imobzi.com/" });
    }));
    D.S.locacoes.forEach((l, i) => {
      const r = R.repasse(l, prev, { cfg: {}, hoje, faturas: D.S.faturas });
      if (r.pagto === "pago" && r.dataRepasse < hoje && i !== 3) D.S.repasses.push({ id: uid(), locacao_id: l.id, competencia: prev + "-01", status: "repassado", repassado_em: r.dataRepasse, nf_status: "emitida", descontos: i === 2 ? 400 : 0, descricao_descontos: i === 2 ? "Parcela 2/3 do conserto do portão" : "", outros_creditos: 0 });
    });
    const C = [["Aluguel do escritório", "Imobiliária Centro", "Aluguel do escritório", 4200, 3, "lancada", 1], ["DAS Simples Nacional", "Receita Federal", "Impostos", 3870, -1, "lancada", 1], ["Sistema de gestão (Imobzi)", "Imobzi", "Sistemas e software", 890, 2, "a_lancar", 1, "Plano anual com desconto", 760], ["Anúncios em portais", "Portal de imóveis", "Marketing e portais", 1450, 9, "a_lancar", 1, "Pacote de 60 anúncios (52 ativos hoje)", 980], ["Energia elétrica", "Concessionária", "Energia, água e internet", 612.4, 6, "a_lancar", 1, "Mercado livre de energia", 520], ["Honorários contábeis", "Escritório contábil", "Contabilidade", 1100, -6, "paga", 1], ["Internet fibra 500 MB", "Operadora", "Energia, água e internet", 289.9, 12, "a_lancar", 1], ["Pró-labore sócios", "Sócios", "Folha e pró-labore", 9000, -16, "paga", 1]];
    C.forEach((c) => D.S.contas.push({ id: uid(), descricao: c[0], fornecedor: c[1], categoria: c[2], valor: c[3], vencimento: R.addD(hoje, c[4]), status: c[5], recorrente: !!c[6], alternativa: c[7] || null, valor_alternativa: c[8] || null, pago_em: c[5] === "paga" ? R.addD(hoje, c[4]) : null }));
    [["Troca de chuveiro e mangueira da máquina", "lar", "concluida", 273.27, "103"], ["Faxina de saída", "proprietario", "concluida", 150, "103"], ["Ventilador de teto com defeito", "a_definir", "solicitada", null, "104"], ["Orçamento máquina de lavar", "a_definir", "visita", null, "109"]].forEach((m, i) =>
      D.S.manutencoes.push({ id: uid(), locacao_id: m[4], data: R.addD(hoje, -10 - i * 4), titulo: m[0], pagador: m[1], status: m[2], valor: m[3], prestador: m[3] ? "Prestador parceiro" : "", descontar_repasse: m[1] === "proprietario", competencia_desconto: m[1] === "proprietario" ? cur + "-01" : null }));
    [["108", "corretor", "Wellison (corretor)", "Denison", ""], ["111", "atendente", "Fillipi (atendente)", "Joyce", ""]].forEach((c) => {
      const l = D.S.locacoes.find((x) => x.id === c[0]);
      D.S.conquistados.push({ id: uid(), locacao_id: l.id, tipo: "locacao", data: l.inicio, codigo: l.codigo, imovel: l.imovel, cliente: l.inquilino, proprietario: l.proprietario, valor: l.aluguel, captacao: c[1], captado_por: c[2], fechado_por: c[3], comissao_manual: c[4], comissao_paga: false });
    });
    D.S.sync_log = [{ id: 1, inicio: new Date(Date.now() - 36e5).toISOString(), fim: new Date(Date.now() - 36e5 + 9000).toISOString(), ok: true, contagens: { locacoes: 12, faturas: D.S.faturas.length } }];
    D.S.perfis = [{ id: "demo", nome: "Demonstração", email: "demo@larmais", papel: "admin", ativo: true }, { id: "u2", nome: "Joyce", email: "joyce@exemplo.com", papel: "atendente", ativo: false }];
    D.cfg = { comissao: { atendente_valor: 200, corretor_pct: 25, meta_locacoes: 5, bonus_meta: 50 }, repasse: { dias_apos_vencimento: 10, taxa_aniversario_pct: 50, cobrar_aniversario: true }, cobranca: { multa_pct: 10, juros_mes_pct: 1, aviso_formal_dias: 15 }, imobzi: { conta_financeira_id: null, lancar_despesas: false } };
    D.S.config = Object.entries(D.cfg).map(([chave, valor]) => ({ id: chave, chave, valor }));
  };
  window.D = D;
})();
