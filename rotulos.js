// Em telas pequenas as tabelas viram cartões: cada célula mostra o título da coluna (data-l).
new MutationObserver(() => {
  document.querySelectorAll("table.stack").forEach((t) => {
    const h = [...t.querySelectorAll("thead th")].map((th) => th.textContent);
    t.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.dataset.l && h[i] && td.colSpan === 1) td.dataset.l = h[i]; }));
  });
}).observe(document.getElementById("app"), { childList: true, subtree: true });
