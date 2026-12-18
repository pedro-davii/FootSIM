// Relatório do experimento brasileiro anterior à entrada das ligas europeias.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const runs=JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync('relatorios/trocas-25x20.json.gz')));
assert.equal(runs.length,25);
const markets=runs.flatMap(r=>r.market);
assert.equal(markets.length,500);
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const fmt=x=>x.toFixed(2).replace('.',',');
const pct=(n,d)=>fmt(n*100/d)+'%';
const years=[0,5,10,15,20];
const sample=years.map(y=>runs.flatMap(r=>r.data.find(t=>t.y===y).rows));
const initial=runs[0].data[0].rows.slice().sort((a,b)=>b.ovr-a.ovr);
assert.equal(initial.length,40);
for(const rows of sample)assert.equal(rows.length,1000);
const titles=runs.flatMap(r=>r.champions);
assert.equal(titles.length,500);
function mean(filter){
  return sample.map(rows=>{
    const list=rows.filter(filter);
    return fmt(sum(list,'ovr')/list.length);
  });
}
const teams=initial.map(t=>[t.name,...mean(r=>r.id===t.id),titles.filter(id=>id===t.id).length]);
const groups=[['Série A',...mean(r=>r.a)],['Série B',...mean(r=>!r.a)],['5 maiores no início',...mean(r=>initial.slice(0,5).some(t=>t.id===r.id))],['5 menores no início',...mean(r=>initial.slice(-5).some(t=>t.id===r.id))]];
const header=['Clube','Início','5ª','10ª','15ª','20ª','Títulos A'];
const marketHeader=['Temporadas','Compras IA','Trocas','% de trocas','Com dois atletas','Propostas recebidas','Com troca','% com troca'];
function period(label,rows){
  const [total,swaps,double,offers,mixed]=['total','swaps','double','offers','mixed'].map(k=>sum(rows,k));
  return [label,total,swaps,pct(swaps,total),double,offers,mixed,pct(mixed,offers)];
}
const summary=period('Total',markets);
const periods=[1,6,11,16].map(i=>period(i+'–'+(i+4),markets.filter(m=>m.year>=i&&m.year<i+5)));
console.log(summary,groups,teams.filter(t=>t.at(-1)).sort((a,b)=>b.at(-1)-a.at(-1)).map(t=>[t[0],t.at(-1)]));
function csv(name,rows){
  fs.writeFileSync('relatorios/trocas-'+name+'.csv','\uFEFF'+rows.map(row=>row.join(';')).join('\r\n')+'\r\n');
}
csv('clubes',[header,...teams]);
csv('temporadas',[marketHeader,...Array.from({length:20},(_,i)=>period(i+1,markets.filter(r=>r.year===i+1))),summary]);
function table(labels,rows){
  const line=(cells,tag)=>'<tr>'+cells.map(c=>'<'+tag+'>'+c+'</'+tag+'>').join('')+'</tr>';
  return '<div><table><thead>'+line(labels,'th')+'</thead><tbody>'+rows.map(r=>line(r,'td')).join('')+'</tbody></table></div>';
}
fs.writeFileSync('relatorios/trocas.html',`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FootSIM · Trocas e equilíbrio</title>
<style>body{background:#0a1522;color:#e6eef7;font:16px/1.5 system-ui;margin:4% auto;padding:0 4%;max-width:1024px}b,h2,th{color:#67e4bb}h2{margin:34px 0 8px}p{max-width:80ch;color:#c6d7e8}div{overflow:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:14px}td,th{padding:9px;text-align:right;border-bottom:1px solid #254053}tr:nth-child(odd){background:#122438}td:first-child,th:first-child{text-align:left;white-space:nowrap;position:sticky;left:0;background:#14293c}tr:hover{background:#1a4354}</style>
<b>FOOTSIM / BRASIL · 25 CARREIRAS × 20 TEMPORADAS</b>
<h1>Trocas e equilíbrio entre clubes</h1>
<p>Simulação com os 40 clubes brasileiros antes da inclusão das ligas europeias. A IA fechou ${summary[2]} negócios com troca em ${summary[1]} compras. Em média, foram ${fmt(summary[2]/500)} trocas por temporada.</p>
${table(marketHeader,[...periods,summary])}
<p>Cada compra conta uma vez, mesmo com dois atletas em contrapartida. Empréstimos ficam fora. As propostas de compra recebidas pelo clube controlado foram observadas após cada partida e não foram aceitas automaticamente.</p>
<h2>Força dos 11 melhores</h2>
<p>Média de OVR dos 11 jogadores mais fortes de cada elenco, independentemente da posição. As divisões acompanham acessos e quedas. Os grupos de cinco mantêm os mesmos clubes do início.</p>
${table(['Grupo',...header.slice(1,6)],groups)}
<h2>Os 40 clubes</h2><p>Ordenados pela média inicial. As colunas mostram a média das 25 carreiras depois da virada de temporada. Os títulos da Série A são somados nas 500 temporadas.</p>
${table(header,teams)}</html>`);
