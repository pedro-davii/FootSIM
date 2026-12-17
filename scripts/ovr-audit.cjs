// node scripts/ovr-audit.cjs [pares por cenário]
const test = require('node:test');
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

const sim = require('../src/engine/matchSim2D.ts');
const quick = require('../src/engine/matchEngine.ts');
const squad = require('../src/data/squadMock.ts');
const pairs = Number(process.argv[2] || 1000);
const [a,b] = engine.SERIE_A_TEAMS;
const base = quick.createMatchTeamInput(a);
function team(club, ovr) {
  const copy = p => ({ ...p, id: club.id + '-' + p.id, ovr });
  return quick.createMatchTeamInput(club, {
    starters: base.starters.map(copy), bench: base.bench.map(copy),
    tacticalStyle: 'Equilibrado', formation: '4-3-3',
    slots: squad.FORMATION_SLOTS['4-3-3'],
  });
}
const result = [];
for (const [mode,gap,morale,manualCaptain] of [
  ['2D',5,70,false], ['2D',-5,70,false], ['2D',0,70,false],
  ['2D',10,70,false], ['2D',0,90,true], ['2D',0,30,false],
  ['rápido',0,70,false], ['rápido',5,70,false], ['rápido',-5,70,false], ['rápido',10,70,false],
]) {
  const totals = [];
  const paired = [];
  for (const side of ['home','away']) {
    const other = side === 'home' ? 'away' : 'home';
    const home = team(a, 75 + (side === 'home' ? gap : 0));
    const away = team(b, 75 + (side === 'away' ? gap : 0));
    const user = side === 'home' ? home : away;
    user.morale = morale;
    if (manualCaptain) user.setPieceTakers = { captainId: user.starters[0].id };
    const counts = { side, win: 0, draw: 0, loss: 0, goals: 0, conceded: 0 };
    for (let i=0; i<pairs; i++) {
      let seed = 1031 * (i+1);
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      let state;
      if (mode === '2D') {
        const world = sim.createSim2DWorld(home, away, {}, morale, side);
        sim.fastForwardSim2D(world);
        state = world.state;
      } else state = quick.simulateFullMatch(home, away);
      assert.equal(state.phase, 'full_time');
      const diff = state.score[side] - state.score[other];
      counts[diff > 0 ? 'win' : diff < 0 ? 'loss' : 'draw']++;
      counts.goals += state.score[side];
      counts.conceded += state.score[other];
      paired[i] = (paired[i] || 0) + Math.sign(diff) / 2;
    }
    totals.push(counts);
  }
  const mean = paired.reduce((s,v)=>s+v,0)/pairs;
  const se = Math.sqrt(paired.reduce((s,v)=>s+(v-mean)**2,0)/(pairs*(pairs-1)));
  const summary = {mode,gap,morale,manualCaptain,totals,net:mean,margin95:1.96*se};
  result.push(summary);
  console.error(JSON.stringify(summary));
}
console.log(JSON.stringify({pairs,result},null,2));
