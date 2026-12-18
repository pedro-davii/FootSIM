// node scripts/exchange-smoke.cjs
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
const { respondSale } = require('../src/engine/sales.ts');
const teams = [...engine.SERIE_A_TEAMS, ...engine.SERIE_B_TEAMS];
let seed = 8539;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const counts = { offers: 0, swaps: 0, done: 0, ai: 0, aiSwaps: 0, two: 0 };
for (const { id } of teams) {
  let s = engine.createSeason(id);
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    const squad = buildBestSquadFromRoster(s.clubRosters[id], s.playerCondition);
    s = engine.simulateSingleNextMatch(s, {
      ...squad,
      formation: '4-3-3',
      tacticalStyle: 'Equilibrado',
    }).nextSeason;
    for (const o of s.incomingOffers) {
      if (seen.has(o.id) || o.isLoan) continue;
      seen.add(o.id);
      counts.offers++;
      if (o.exchanges) {
        counts.swaps++;
        if (o.exchanges.length > 1) counts.two++;
        s = respondSale(s, o.id, 'accept');
      }
    }
    const players = Object.values(s.clubRosters).flat();
    assert.equal(new Set(players.map((p) => p.id)).size, players.length);
    assert.ok(Math.min(...Object.values(s.aiBudgets), s.budget) >= 0);
    for (const [team, roster] of Object.entries(s.clubRosters)) {
      for (const q of roster)
        assert(
          q.contract.clubId === team || s.activeLoans.some((l) => l.playerId === q.id && l.toClubId === team),
        );
    }
  }
  for (const tr of s.transfers) {
    if (tr.id.startsWith('tr-ai-')) {
      counts.ai++;
      if (tr.exchangeNames?.length) counts.aiSwaps++;
    }
    if (tr.exchangeNames?.length && tr.sellerId === id) counts.done++;
  }
}
console.log(counts);
