// node scripts/loan-balance.cjs [carreiras] [temporadas] [processos]
const { Worker, workerData, parentPort } = require('node:worker_threads');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Executa os motores reais sem carregar os módulos nativos do aplicativo.
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
const engine = require('../src/engine/seasonEngine.ts');

const { buildBestSquadFromRoster } = require('../src/data/squadMock.ts');
const { renew, renewalOutlook } = require('../src/engine/contracts.ts');
const { listLoan, closeLoanDeal, usage } = require('../src/engine/loans.ts');
const swaps=process.argv.includes('--trocas');
const teams = [...engine.SERIE_A_TEAMS, ...engine.SERIE_B_TEAMS];
const runs = +(process.argv[2] || 25),
  years = +(process.argv[3] || 20);
const workers = Math.min(runs, +(process.argv[4] || 7));
function simulate(i) {
  let seed = 1031 * (i + 1);
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const user = teams[(i * 19) % 40].id;
  let s = engine.createSeason(user);
  const names = teams.map((t) => t.id),
    market = [], data = [],
    champions = [],
    seen = new Set(),
    loans = [],
    cash = [],
    offers = new Set();
  function record(y) {
    const a = (s.leagueName === 'Série A' ? s.standings : s.otherStandings).map((t) => t.clubId);
    const rows = teams.map(({ id, name }) => {
      const r = s.clubRosters[id].map((p) => p.ovr).sort((a, b) => b - a);
      assert(r.length >= 11);
      return {
        id,
        name,
        a: a.includes(id),
        ovr: r.slice(0, 11).reduce((x, y) => x + y) / 11,
        stars: r.filter((x) => x >= 80).length,
        size: r.length,
        budget: id === user ? s.budget : s.aiBudgets[id],
      };
    });
    data.push({ y, rows });
  }
  function check() {
    for (const l of s.loanHistory || [])
      if (!seen.has(l.id)) {
        seen.add(l.id);
        loans.push([
          l.seasonYear,
          l.terms.kind,
          l.outcome,
          l.startAge,
          l.finalOvr - l.startOvr,
          usage(l),
          l.terms.share,
          l.terms.fee,
          l.fromClubId,
          l.toClubId,
          l.games || 0,
          l.minutes || 0,
          l.available || 0,
          l.terms.role,
        ]);
      }
  }
  record(0);
  for (let year = 1; year <= years; year++) {
    for (const p of s.clubRosters[user]) {
      if (p.contract?.clubId === user && p.contract.expires <= s.year + '-12-31')
        s = renew(s, p.id, 3, Math.ceil(renewalOutlook(p, s.currentDateIso).expected * 1.05));
    }
    for (const p of s.clubRosters[user]
      .slice(13)
      .filter((p) => p.age <= 24 && p.contract?.clubId === user)
      .slice(0, 2))
      s = listLoan(s, p.id);
    const incoming=new Set(),mixed=new Set();
    let games = 0;
    while (!s.isFinished || s.pendingCupStage) {
      assert(++games < 70);
      const squad = buildBestSquadFromRoster(s.clubRosters[user], s.playerCondition);
      s = engine.simulateSingleNextMatch(s, {
        ...squad,
        formation: '4-3-3',
        tacticalStyle: 'Equilibrado',
      }).nextSeason;
      for (const o of s.incomingOffers) {
        if(!o.isLoan){ incoming.add(o.id);if(o.exchanges?.length)mixed.add(o.id); }
        if (!o.loanTerms || offers.has(o.id) || o.loanTerms.kind === 'mandatory') continue;
        offers.add(o.id);
        const p = s.clubRosters[user].find((p) => p.id === o.playerId);
        if (p)
          s = closeLoanDeal(
            { ...s, incomingOffers: s.incomingOffers.filter((q) => q.id !== o.id) },
            p,
            user,
            o.fromClubId,
            o.loanTerms,
          ).season;
      }
      check();
    }
    assert(s.cup.championId);
    const ai=s.transfers.filter(t=>t.id.startsWith('tr-ai-')&&t.buyerId!==user&&t.sellerId!==user);
    const deals=ai.filter(t=>t.exchangeNames?.length);
    market.push({year,total:ai.length,swaps:deals.length,double:deals.filter(t=>t.exchangeNames.length===2).length,offers:incoming.size,mixed:mixed.size});
    champions.push((s.leagueName === 'Série A' ? s.standings : s.otherStandings)[0].clubId);
    s = engine.startNextSeason(s);
    check();
    const ids = Object.values(s.clubRosters)
      .flat()
      .map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const [club, players] of Object.entries(s.clubRosters))
      for (const p of players)
        assert(
          p.contract.clubId === club || s.activeLoans.some((l) => l.playerId === p.id && l.toClubId === club),
        );
    for (const l of s.activeLoans) assert(ids.includes(l.playerId));
    cash.push(Math.min(s.budget, ...names.filter((n) => n !== user).map((n) => s.aiBudgets[n])));
    if (year % 5 === 0 || year === years) record(year);
  }
  return { user, market,data, champions, cash, loans, active: s.activeLoans.length };
}
if (workerData) {
  for (const i of workerData) parentPort.postMessage([i, simulate(i)]);
} else {
  const out = [];
  let count = 0;
  for (let j = 0; j < workers; j++) {
    new Worker(__filename, {
      argv: process.argv.slice(2),
      workerData: Array.from({ length: runs }, (_, i) => i).filter((i) => i % workers === j),
    }).on('message', ([i, res]) => {
      out[i] = res;
      console.log(
        ++count,
        i,
        res.user,
        res.loans.length,
        Math.min(...res.cash),
        res.active,
        new Date().toISOString(),
      );
      if (count === runs) {
        fs.mkdirSync('relatorios', { recursive: true });
        fs.writeFileSync((swaps?'relatorios/trocas-':'relatorios/loans-') + runs + 'x' + years + '.json.gz', require('node:zlib').gzipSync(JSON.stringify(out)));
      }
    });
  }
}
