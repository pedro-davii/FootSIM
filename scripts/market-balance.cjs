// node scripts/market-balance.cjs [carreiras] [clube controlado] [temporadas] [processos]
const { Worker, workerData, parentPort } = require("node:worker_threads");
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Executa os motores reais sem carregar os módulos nativos do aplicativo.
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};
const engine = require('../src/engine/seasonEngine.ts');

const { buildBestSquadFromRoster } = require('../src/data/squadMock.ts');
const user = process.argv[3] || 'gremio';
const runs = Number(process.argv[2] || 5);
const years = Number(process.argv[4] || 15);
const workers = Math.min(runs, Number(process.argv[5] || 1));
assert.ok([runs, years, workers].every(n => Number.isInteger(n) && n > 0));
const clubs = [...engine.SERIE_A_TEAMS,...engine.SERIE_B_TEAMS].map(t => t.id);
assert.ok(clubs.includes(user));
const base = engine.createSeason(user);
const ranked = engine.SERIE_A_TEAMS.map(t=>t.id).sort((a,b) => base.aiBudgets[b] - base.aiBudgets[a]);
const big = ranked.slice(0,5), small = ranked.slice(-5);
const mean = values => values.reduce((a,b) => a+b,0)/values.length;
const strength = roster => mean(roster.map(p => p.ovr).sort((a,b) => b-a).slice(0,11));
const rows = [];
const checkpoints = Array.from({length: Math.ceil(years / 5) + 1}, (_,i) => Math.min(i * 5, years));
const samples = new Map(clubs.map(c => [c, checkpoints.map(() => [])]));
function record(year, season) {
  const index = checkpoints.indexOf(year);
  if (index < 0) return;
  for (const c of clubs) {
    assert.ok(season.clubRosters[c].length >= 11);
    samples.get(c)[index].push(strength(season.clubRosters[c]));
  }
}
function simulate(run) {
  let seed = 1031 * run;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let s = engine.createSeason(user);
  record(0, s);
  for (let year=1; year<=years; year++) {
    let transfers=0, upwards=0, stars=0, returns=0, downwards=0, sales=0;
    const moved = new Set();
    const offers = new Set();
    let games = 0;
    while (!s.isFinished && games++ < 55) {
      const before = s.clubRosters;
      const squad = buildBestSquadFromRoster(before[user], s.playerCondition);
      s = engine.simulateSingleNextMatch(s, { ...squad, formation: '4-3-3', tacticalStyle: 'Equilibrado' }).nextSeason;
      for (const o of s.incomingOffers) offers.add(o.id);
      if (s.transfers.length && s.transfers[0].round === s.currentRound) {
        const owner = new Map();
        for (const c of clubs) for (const p of before[c]) owner.set(p.id,c);
        for (const buyer of clubs) for (const p of s.clubRosters[buyer]) {
          const seller = owner.get(p.id);
          if (!seller || buyer === seller) continue;
          transfers++;
          if (moved.has(p.id)) returns++;
          moved.add(p.id);
          if (big.includes(seller) && small.includes(buyer)) downwards++;
          if (!small.includes(seller)) continue;
          sales++;
          if (!big.includes(buyer)) continue;
          upwards++;
          if (p.ovr >= 75 && before[seller].filter(a => a.ovr > p.ovr).length < 3) stars++;
        }
      }
      assert.ok(Object.values(s.aiBudgets).every(b => Number.isFinite(b) && b >= 0));
    }
    assert.ok(s.isFinished && s.cup.championId && s.standings.every(r => r.played === 38));
    const all = clubs.flatMap(c => s.clubRosters[c]);
    assert.equal(new Set(all.map(p=>p.id)).size, all.length);
    const row = {run, year, transfers, upwards, stars, downwards, sales, returns, offers:offers.size,
      winner:(s.leagueName === 'Série A' ? s.standings : s.otherStandings)[0].clubId, min:Math.min(...clubs.filter(c=>c!==user).map(c=>s.clubRosters[c].length))};
    for (const [name, group] of Object.entries({big,small})) {
      const table = s.leagueName === 'Série A' ? [...s.standings,...s.otherStandings] : [...s.otherStandings,...s.standings];
      const teams = table.filter(r=>group.includes(r.clubId));
      row[name+'Ovr'] = mean(group.map(c=>strength(s.clubRosters[c])));
      row[name+'Pts'] = mean(teams.map(r=>r.points));
      row[name+'Rank'] = mean(teams.map(r=>1+table.indexOf(r)));
      row[name+'G4'] = teams.filter(r=>table.indexOf(r)<4).length;
    }
    record(year, s);
    rows.push(row);
    if (year < years) s = engine.startNextSeason(s);
  }
}
function summary(data) {
  const stats = {};
  for (const key of Object.keys(data[0])) {
    if (!['winner','run','year'].includes(key)) stats[key] = +mean(data.map(r=>r[key])).toFixed(2);
  }
  const titles = {};
  for (const row of data) titles[row.winner] = (titles[row.winner] || 0) + 1;
  return { ...stats, titles,
    bigTitles:data.filter(r=>big.includes(r.winner)).length,
    smallTitles:data.filter(r=>small.includes(r.winner)).length,
    minTrades:Math.min(...data.map(r=>r.transfers)), maxTrades:Math.max(...data.map(r=>r.transfers)),
    minimum:Math.min(...data.map(r=>r.min)) };
}
async function main() {
  if (parentPort || workers === 1) {
    for (let run = 1 + (workerData ?? 0); run <= runs; run += workers) {
      simulate(run);
      console.error('Carreira concluída', run);
    }
    if (parentPort) return parentPort.postMessage({ rows, samples });
  } else {
    const batches = await Promise.all(Array.from({length: workers}, (_, i) =>
      new Promise((resolve, reject) => {
        const worker = new Worker(__filename, {workerData: i, argv: process.argv.slice(2)});
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', code => { if (code) reject(Error('Worker ' + code)); });
      })));
    for (const batch of batches) {
      rows.push(...batch.rows);
      for (const [club, series] of batch.samples) {
        series.forEach((values,i) => samples.get(club)[i].push(...values));
      }
    }
    rows.sort((a,b) => a.run - b.run || a.year - b.year);
  }
  assert.equal(rows.length, runs * years);
  for (const series of samples.values()) for (const values of series) assert.equal(values.length, runs);
  report();
}
main().catch(error => { console.error(error); process.exitCode = 1; });

function report() {
const byClub = [...samples].map(([club, series]) => ({
  club, ovr: series.map(values => +mean(values).toFixed(2)),
})).sort((a,b) => b.ovr[0] - a.ovr[0]);
const league = checkpoints.map((_,i) => +mean(clubs.flatMap(c => samples.get(c)[i])).toFixed(2));
console.log(JSON.stringify({runs,user,checkpoints,byClub,league,big,small,all:summary(rows),early:summary(rows.filter(r=>r.year<=5)),
  winners:rows.filter(r=>r.year===years).map(r=>r.winner), late:summary(rows.filter(r=>r.year>years-5)),last:summary(rows.filter(r=>r.year===years))},null,2));
}
