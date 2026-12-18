// node scripts/loan-report.cjs
const fs = require('node:fs');
const runs = JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync('relatorios/loans-25x20.json.gz')).toString('utf8'));
const sum = (a) => a.reduce((s, n) => s + n, 0);
const mean = (a) => sum(a) / a.length;
const n = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const f = (x) => x.toFixed(2).replace('.', ',');
const pct = (x, y) => f((100 * x) / y) + '%';
const loans = runs.flatMap((r) => r.loans);
const trophies = runs.flatMap((r) => r.champions);
const sample = runs[0].data;
const initial = sample[0].rows.slice().sort((a, b) => b.ovr - a.ovr);
const names = Object.fromEntries(initial.map((q) => [q.id, q.name]));
const byTime = (filter, field = 'ovr') =>
  sample.map((d, i) => f(mean(runs.flatMap((r) => r.data[i].rows.filter(filter).map((q) => q[field])))));
const positions = initial.map((t) => t.id);
const groups = [
  ['Série A no período', (q) => q.a],
  ['Série B no período', (q) => !q.a],
  ['20 iniciais da A', (q) => names[q.id] && initial.find((t) => t.id === q.id).a],
  ['20 iniciais da B', (q) => !initial.find((t) => t.id === q.id).a],
  ['5 maiores OVR iniciais', (q) => positions.indexOf(q.id) < 5],
  ['5 menores OVR iniciais', (q) => positions.indexOf(q.id) >= 35],
].map(([title, filter]) => [title, ...byTime(filter)]);
const years = ['Início', '5 anos', '10 anos', '15 anos', '20 anos'];
const rows = initial.map((t) => {
  const result = byTime((q) => q.id === t.id);
  return [
    t.name,
    t.a ? 'A' : 'B',
    ...result,
    f(Number(result[4].replace(',', '.')) - Number(result[0].replace(',', '.'))),
    pct(runs.filter((r) => r.data[4].rows.some((q) => q.id === t.id && q.a)).length, runs.length),
    trophies.filter((id) => id === t.id).length,
  ];
});
const header = ['Clube', 'Div. inicial', ...years, 'Variação', 'Na A após 20', 'Títulos A'];
const kinds = ['simple', 'option', 'mandatory'];
const totals = kinds.map((k, i) => {
  const subset = loans.filter((q) => q[1] === k);
  return [
    ['Simples', 'Com opção', 'Com obrigação'][i],
    n(subset.length),
    pct(subset.length, loans.length),
    n(subset.filter((q) => ['Opção exercida', 'Obrigação cumprida'].includes(q[2])).length),
    f(mean(subset.map((q) => q[5]))) + '%',
    pct(subset.filter((q) => !q[11]).length, subset.length),
  ];
});
const young = loans.filter((q) => q[3] <= 23);
const youth = [
  ['Menos de 25%', (q) => q[5] < 25],
  ['25% a 59%', (q) => q[5] >= 25 && q[5] < 60],
  ['60% ou mais', (q) => q[5] >= 60],
].map(([title, filter]) => {
  const set = young.filter(filter);
  return [title, n(set.length), f(mean(set.map((q) => q[4]))), f(mean(set.map((q) => q[10])))];
});
const top = rows
  .slice()
  .sort((a, b) => b[9] - a[9])
  .filter((r) => r[9] > 0);
const stars = sample.map((_, i) => f(mean(runs.map((r) => sum(r.data[i].rows.map((q) => q.stars))))));
const totalActive = sum(runs.map((q) => q.active));
const zero = loans.filter((q) => !q[11]).length;
const results = {
  closed: loans.length,
  active: totalActive,
  starts: loans.length + totalActive,
  perYear: f((loans.length + totalActive) / 500),
  recalls: loans.filter((q) => q[2] === 'Retorno por falta de minutos').length,
  zero,
  zeroPct: pct(zero, loans.length),
  minutes: f(mean(loans.map((q) => q[5]))),
  stars,
  champions: top.length,
  top: top.slice(0, 5).map((r) => [r[0], r[9]]),
  totals,
  groups,
  youth,
  negative: runs.flatMap((r) => r.cash).filter((v) => v < 0).length,
};
console.log(JSON.stringify(results));
const table = (head, body) =>
  '<div><table><thead><tr>' +
  head.map((h) => '<th>' + h + '</th>').join('') +
  '</tr></thead><tbody>' +
  body.map((row) => '<tr>' + row.map((v) => '<td>' + v + '</td>').join('') + '</tr>').join('') +
  '</tbody></table></div>';
const out = 'relatorios';
fs.mkdirSync(out, { recursive: true });
const csv = (file, records) =>
  fs.writeFileSync(out + '/' + file + '.csv', '\ufeff' + records.map((row) => row.join(';')).join('\r\n'));
csv('clubes', [header, ...rows]);
csv('carreiras', [
  ['Carreira', 'Controle', 'Ano', 'Campeão A', 'Menor saldo na virada'],
  ...runs.flatMap((r, i) =>
    r.champions.map((c, y) => [i + 1, names[r.user], 2027 + y, names[c], f(r.cash[y])]),
  ),
]);
fs.writeFileSync(
  out + '/emprestimos.html',
  `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FootSIM · Mercado de empréstimos</title>
<style>*{box-sizing:border-box}body{font:15px/1.55 system-ui;background:#0a1321;color:#ebf3fc;margin:0 auto;max-width:1130px;padding:4vw}small,b{color:#60e7bb}small{letter-spacing:2px;font-weight:750}h1{font-size:clamp(29px,5vw,48px);line-height:1.15;margin:14px 0}h2{margin:36px 0 10px}p{color:#bccde1;max-width:85ch}div{overflow:auto;border-radius:12px}table{border-collapse:collapse;font-variant-numeric:tabular-nums;min-width:100%;white-space:nowrap;background:#132438}td,th{padding:9px 12px;text-align:right}td:first-child,th:first-child{text-align:left;position:sticky;left:0;background:inherit}tr{background:#122136}tr:nth-child(even){background:#182b41}thead tr{background:#21415a;color:#8af1cc}tr:hover{background:#224563}section{display:flex;gap:10px;flex-wrap:wrap}article{background:#14273c;padding:14px;flex:1;border-radius:12px;min-width:135px}article b{display:block;font-size:26px}</style>
<small>FOOTSIM  /  MERCADO  ·  2027–2046</small><h1>Empréstimos e equilíbrio dos elencos</h1>
<p>25 carreiras com 20 temporadas completas cada. Todos os 40 clubes das Séries A e B participam de cada carreira.</p>
<section><article><b>${n(results.starts)}</b>acordos iniciados</article><article><b>${results.perYear}</b>por temporada</article><article><b>${n(loans.length)}</b>encerrados</article><article><b>${n(totalActive)}</b>ainda ativos</article></section>
<h2>Destino dos empréstimos</h2>${table(['Modalidade', 'Encerrados', 'Participação', 'Compras', 'Uso médio', 'Sem minutos'], totals)}
<p>${n(results.recalls)} retornos antecipados por falta de minutos. Em ${n(zero)} casos (${results.zeroPct}), o jogador terminou o período sem minutos registrados. O uso é a média dos percentuais individuais de minutos disponíveis em Liga, Copa e playoffs.</p>
<h2>Jogadores de até 23 anos na saída</h2>${table(['Utilização', 'Acordos', 'Δ OVR médio', 'Jogos por acordo'], youth)}
<p>Variação entre a cessão e o encerramento. As durações e os perfis dos atletas variam. A comparação não isola o efeito de jogar mais.</p>
<h2>OVR dos 11 melhores por grupo</h2>${table(['Grupo', ...years], [...groups, ['Atletas 80+ no jogo inteiro', ...stars]])}
<p>As duas primeiras linhas acompanham a divisão de cada momento. Os outros grupos mantêm os mesmos clubes do início. A última linha conta atletas em todos os elencos, em média por carreira.</p>
<h2>Os 40 clubes</h2><p>${top.length} clubes foram campeões da Série A. ${top
    .slice(0, 3)
    .map((r) => r[0] + ' (' + r[9] + ')')
    .join(
      ', ',
    )} lideraram em títulos nas 500 temporadas. A penúltima coluna mostra o percentual de carreiras em que o clube estava na Série A após 20 temporadas.</p>
${table(header, rows)}
<h2>Como foi medido</h2><p>Em cada início de temporada, após as devoluções e a virada do ano, foram selecionados os 11 maiores OVR de cada clube, sem exigir formação. Cada coluna apresenta a média das 25 carreiras. O OVR da base de dados foi mantido.</p>
<p>Em cada carreira um clube diferente usou escalação automática em 4-3-3 equilibrado, tentou renovar por três anos com 105% da expectativa salarial e listou até dois jovens fora dos 13 primeiros do elenco. Aceitou ofertas viáveis sem obrigação de compra. Não fez compras manuais. Os demais clubes usaram a IA do jogo. Cada carreira teve uma semente própria.</p>
<p>Nas 500 viradas foram verificados IDs duplicados, clubes de origem dos atletas e presença dos emprestados. Em ${results.negative} viradas houve saldo negativo em pelo menos um clube. Os testes de reempréstimo em cadeia foram executados separadamente.</p></html>`,
);
