// node --test scripts/career.test.cjs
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
const { resolveLineup } = require('../src/engine/lineup.ts');
const { createMatchTeamInput } = require('../src/engine/matchEngine.ts');
const sim = require('../src/engine/matchSim2D.ts');
const [club, other] = engine.SERIE_A_TEAMS;
const id = club.id;
const fresh = () => engine.createSeason(id);

test('migração interrompida, falhas de leitura e gravação, fila, backup e exclusão', async () => {
  const data = new Map();
  let failRead, failWrite;
  const storage = {
    async getItem(key) {
      if (key === failRead) throw Error('leitura');
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      if (key === failWrite) throw Error('gravação');
      data.set(key, value);
    },
    async removeItem(key) { data.delete(key); },
    async getAllKeys() { return [...data.keys()]; },
  };
  require.cache[require.resolve('@react-native-async-storage/async-storage')] = { exports: storage, loaded: true };
  const api = require('../src/storage/careerStorage.ts');
  const a = api.createNewStoredCareer(id);
  const b = api.createNewStoredCareer(other.id);
  const legacy = '@footsim/careers/v1';
  const key = '@footsim/careers/v2/' + a.save.id;
  data.set(legacy, JSON.stringify([a, b]));
  failWrite = '@footsim/careers/v2/' + b.save.id;
  await assert.rejects(api.loadAllCareers(), /gravação/);
  assert.ok(data.has(legacy));
  failWrite = null;
  assert.equal((await api.loadAllCareers()).length, 2);
  assert.ok(!data.has(legacy));
  const update = budget => api.saveCareer({ ...a, season: { ...a.season, budget } });
  const old = data.get(key);
  failRead = key;
  await assert.rejects(update(100), /leitura/);
  failRead = null;
  failWrite = key;
  await assert.rejects(update(101), /gravação/);
  assert.equal(data.get(key), old);
  failWrite = null;
  await Promise.all([update(102), api.saveCareer(b), update(103)]);
  assert.equal(JSON.parse(data.get(key)).season.budget, 103);
  data.set(key, '{');
  const recovered = await api.loadAllCareers();
  assert.equal(recovered.find(c => c.save.id === a.save.id).season.budget, 102);
  await update(104);
  assert.deepEqual((await api.deleteCareer(a.save.id)).map(c => c.save.id), [b.save.id]);
  assert.ok(![...data.keys()].some(k => k.endsWith(a.save.id)));
});

test('vendido, suspenso, lesionado e reserva indisponível ficam fora da partida', () => {
  const s = fresh();
  const lineup = resolveLineup(s);
  const [sold, suspended, hurt] = lineup.starters;
  s.clubRosters[id] = s.clubRosters[id].filter(p => p.id !== sold.id);
  s.userSuspendedIds = [suspended.id, lineup.bench[0].id];
  s.userInjuries[hurt.id] = { roundsLeft: 2, reason: 'teste' };
  lineup.setPieceTakers = { captainId: sold.id };
  const ready = resolveLineup(s, lineup);
  const ids = new Set([...ready.starters, ...ready.bench].map(p => p.id));
  assert.equal(ids.size, 18);
  assert.equal(ready.setPieceTakers.captainId, undefined);
  s.currentDateIso = engine.getNextMatchDateIso(s);
  const result = engine.simulateOneCalendarStep(s, '2028-01-01', lineup);
  for (const p of [sold, suspended, hurt, lineup.bench[0]]) {
    assert.ok(!ids.has(p.id));
    assert.equal(result.nextSeason.playerStats[p.id], undefined);
  }
});

test('substitutos e titulares contam uma vez, reserva sem minutos não conta, SG do goleiro escalado', () => {
  const s = fresh();
  const f = engine.getCurrentUserFixture(s);
  const home = createMatchTeamInput(engine.getTeamById(f.homeTeamId));
  const away = createMatchTeamInput(engine.getTeamById(f.awayTeamId));
  const side = f.homeTeamId === id ? 'home' : 'away';
  const team = side === 'home' ? home : away;
  const gk = team.bench.findIndex(p => p.isGoalkeeper);
  [team.starters[0], team.bench[gk]] = [team.bench[gk], team.starters[0]];
  const world = sim.createSim2DWorld(home, away, {}, 70, side);
  world.state.phase = 'second_half';
  const out = team.starters[2];
  const sub = team.bench.find(p => !p.isGoalkeeper);
  sim.applySubstitutions2D(world, side, [{ outPlayerId: out.id, inPlayerId: sub.id }]);
  world.state.events.push({ type: 'yellow_card', side, playerId: out.id, playerName: out.name });
  const next = engine.completeCurrentRound(s, world.state);
  for (const p of [...team.starters, sub]) assert.equal(next.playerStats[p.id].matches, 1);
  assert.equal(next.playerStats[team.bench[gk].id], undefined);
  assert.equal(next.playerStats[team.starters[0].id].cleanSheets, 1);
  assert.equal(sim.computeMatchRatings(world).ratings.length, 23);
});

test('devolução antes das aposentadorias, mantendo 18 atletas e repondo o goleiro aposentado', t => {
  const s = fresh();
  const roster = s.clubRosters[id];
  const keeper = roster.find(p => p.isGoalkeeper);
  const players = roster.filter(p => !p.isGoalkeeper).slice(0, 18);
  const loan = s.clubRosters[other.id].find(p => !p.isGoalkeeper && p.age < 34);
  s.clubRosters[other.id] = s.clubRosters[other.id].filter(p => p.id !== loan.id);
  s.clubRosters[id] = [...[keeper, ...players].map(p => ({ ...p, age: 41 })), loan];
  s.activeLoans = [{ playerId: loan.id, fromClubId: other.id, toClubId: id }];
  t.mock.method(Math, 'random', () => 0.3);
  const next = engine.startNextSeason(s);
  assert.equal(next.clubRosters[id].length, 18);
  assert.ok(!next.clubRosters[id].some(p => p.id === keeper.id));
  assert.ok(next.clubRosters[id].some(p => p.isGoalkeeper && p.age <= 19));
  assert.ok(!next.clubRosters[id].some(p => p.id === loan.id));
  assert.equal(next.clubRosters[other.id].filter(p => p.id === loan.id).length, 1);
  assert.deepEqual(next.activeLoans, []);
});

test('Copa cumpre suspensão anterior, aplica a nova e guarda a fase da eliminação nos pênaltis', () => {
  const s = fresh();
  // Cenário de migração de uma chave de 16 clubes salva antes da expansão.
  const ids = engine.SERIE_A_TEAMS.slice(0,16).map(t => t.id);
  s.cup = { name:'Copa do Brasil',year:s.year,stage:'Oitavas',userEliminated:false,
    matches:ids.slice(0,8).map((team,i) => ({id:'legacy'+i, stage:'Oitavas', played:false, homeTeamId:team,awayTeamId:ids[i+8]})) };
  s.pendingCupStage = 'Oitavas';
  const m = s.cup.matches.find(m => [m.homeTeamId, m.awayTeamId].includes(id));
  const side = m.homeTeamId === id ? 'home' : 'away';
  const [old, red] = resolveLineup(s).starters;
  s.userSuspendedIds = [old.id];
  const state = {
    score: { home: 0, away: 0 },
    participants: { [side]: [red] },
    events: [{ type: 'red_card', playerId: red.id, playerName: red.name, side }],
  };
  const pens = side === 'home' ? { home: 3, away: 4 } : { home: 4, away: 3 };
  const { nextSeason } = engine.completePendingCupMatch(s, state, {}, [], pens);
  assert.deepEqual(nextSeason.userSuspendedIds, [red.id]);
  assert.equal(nextSeason.cupPlayerStats[red.id].matches, 1);
  assert.equal(nextSeason.teamMorale, 63);
  assert.equal(nextSeason.aiMorale[side === 'home' ? m.awayTeamId : m.homeTeamId], 78);
  nextSeason.cup.stage = 'Encerrada';
  assert.equal(engine.startNextSeason(nextSeason).careerHistory[0].cupCampaign, 'Eliminado (Oitavas)');
});

test('temporada completa mantém notas e participações alinhadas nas duas competições', t => {
  let seed = 123;
  const random = Math.random;
  t.after(() => { Math.random = random; });
  Math.random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let s = fresh();
  const lineup = resolveLineup(s);
  for (let step = 0; step < 420 && !s.isFinished; step++) {
    s = engine.simulateOneCalendarStep(s, '2028-01-01', lineup).nextSeason;
  }
  assert.ok(s.isFinished);
  assert.ok(s.standings.every(row => row.played === 38));
  for (const stats of [s.playerStats, s.cupPlayerStats]) {
    const players = Object.values(stats).filter(p => p.clubId === id);
    assert.ok(players.length >= 11);
    for (const p of players) assert.equal(p.matches, p.ratingCount, p.playerName);
  }
  assert.ok(!engine.startNextSeason(s).careerHistory[0].cupCampaign.includes('Encerrada'));
});

test('descanso usa dias efetivos, intensidade, idade e energia de quem entrou do banco', () => {
  const s = fresh();
  const team = createMatchTeamInput(club);
  const opp = createMatchTeamInput(other);
  const p = team.bench.find(p => !p.isGoalkeeper);
  const live = s.clubRosters[id].find(a => a.id === p.id);
  live.age = 26;
  live.stats = { fis: 13 };
  s.playerCondition[p.id] = 55;
  for (const [intensity, recovery] of [['Leve', 8], ['Moderado', 6], ['Intenso', 5]]) {
    s.trainingIntensity = intensity;
    const one = engine.advanceOneDay(s).nextSeason;
    assert.equal(one.playerCondition[p.id], 55 + recovery);
    assert.equal(engine.prepareMatchDay(s).playerCondition[p.id], 55 + 4 * recovery);
    assert.equal(engine.prepareMatchDay(one).playerCondition[p.id], 55 + 4 * recovery);
  }
  live.age = 37;
  assert.equal(engine.advanceOneDay(s).nextSeason.playerCondition[p.id], 58);
  const w = sim.createSim2DWorld(team, opp, s.playerCondition);
  w.state.phase = 'second_half';
  sim.applySubstitutions2D(w, 'home', [{ outPlayerId: team.starters[2].id, inPlayerId: p.id }]);
  assert.equal(w.agents.find(a => a.id === p.id).stamina, 55);
});

test('potencial permanece fixo após treino, gols e mudança de ano', () => {
  const s = fresh();
  const p = s.clubRosters[id].find(p => p.age <= 23);
  p.potential = 88;
  s.playerStats[p.id] = { goals: 20, assists: 8, matches: 38 };
  const result = engine.simulateSingleNextMatch(s).nextSeason;
  for (const season of [result, engine.startNextSeason(result)]) {
    assert.equal(season.clubRosters[id].find(a => a.id === p.id).potential, 88);
  }
});

test('20 viradas de ano preservam goleiros, posições, IDs e quantidade de atletas', () => {
  let s = fresh();
  for (let i = 0; i < 20; i++) {
    s = engine.startNextSeason(s);
    const ids = new Set();
    for (const [clubId, roster] of Object.entries(s.clubRosters)) {
      const user = clubId === id;
      assert.ok(roster.length >= (user ? 18 : 24));
      assert.ok(roster.filter(p => p.isGoalkeeper).length >= (user ? 1 : 2));
      if (!user) assert.ok(new Set(roster.map(p => p.position)).size >= 10);
      for (const p of roster) {
        assert.ok(!ids.has(p.id));
        ids.add(p.id);
      }
    }
  }
});

test('IA respeita orçamento, posição carente, limites na contraproposta e saldo total', t => {
  const market = require('../src/engine/transferMarketEngine.ts');
  const s = fresh();
  t.mock.method(Math, 'random', () => 0.1);
  const available = s.clubRosters[id];
  const target = available.find(p => p.position === 'ZAG');
  const buyer = s.clubRosters[other.id].filter(p => p.position !== 'ZAG');
  const params = {
    round: 2, userTeamId: id, allTeams: [club, other], userRoster: available,
    transferListedIds: [target.id], existingOffers: [],
    clubRosters: { [other.id]: buyer }, budgets: { [other.id]: 0 },
  };
  assert.equal(market.maybeGenerateIncomingOffer(params), null);
  params.budgets[other.id] = 200;
  const offer = market.maybeGenerateIncomingOffer(params);
  assert.equal(offer.playerId, target.id);
  assert.ok(!market.acceptsCounter(buyer, target, offer.amount, 0));
  assert.ok(market.acceptsCounter(buyer, target, offer.amount, 200));
  const squad = s.clubRosters[other.id];
  const keeper = squad.find(p => p.isGoalkeeper);
  const lastKeeper = squad.filter(p => !p.isGoalkeeper || p.id === keeper.id);
  assert.equal(market.evaluateBuyProposal({ player: keeper, sellerRoster: lastKeeper,
    offerAmount: 500, installments: 1, isLoan: false }).status, 'rejected');
  const options = { round: 2, userTeamId: id, allTeams: engine.SERIE_A_TEAMS,
    clubRosters: s.clubRosters, budgets: s.aiBudgets, pendingOffers: [] };
  const result = market.simulateAiToAiTransfers(options);
  assert.ok(result.newTransfers.length > 0);
  const total = budgets => Math.round(Object.values(budgets).reduce((a, b) => a + b) * 10);
  assert.equal(total(result.budgets), total(s.aiBudgets));
  assert.ok(Object.values(result.budgets).every(b => b >= 0));
  assert.deepEqual(result.nextRosters[id], available);
});

test('a Copa da IA só afeta o desgaste na data do confronto após a eliminação do usuário', () => {
  const s = fresh();
  // Cenário de migração de uma chave de 16 clubes salva antes da expansão.
  const ids = engine.SERIE_A_TEAMS.slice(0,16).map(t => t.id);
  s.cup = { name:'Copa do Brasil',year:s.year,stage:'Oitavas',userEliminated:false,
    matches:ids.slice(0,8).map((team,i) => ({id:'legacy'+i, stage:'Oitavas', played:false, homeTeamId:team,awayTeamId:ids[i+8]})) };
  s.pendingCupStage = 'Oitavas';
  s.currentRound = 9;
  const game = s.cup.matches.find(m => [m.homeTeamId, m.awayTeamId].includes(id));
  const score = game.homeTeamId === id ? { home: 0, away: 1 } : { home: 1, away: 0 };
  const out = engine.completePendingCupMatch(s, { score, events: [] }).nextSeason;
  out.currentRound = 17;
  const date = engine.getCupStageDateIso('Quartas', out.year);
  out.currentDateIso = engine.addDaysIso(date, -1);
  const before = engine.advanceOneDay(out).nextSeason;
  assert.equal(before.cup.stage, 'Quartas');
  const after = engine.advanceOneDay(before).nextSeason;
  assert.equal(after.cup.stage, 'Semifinal');
  assert.equal(after.teamMorale, before.teamMorale);
  for (const match of after.cup.matches.filter(m => m.stage === 'Quartas')) {
    assert.equal(after.aiMorale[match.winnerId], before.aiMorale[match.winnerId] + 8);
  }
  assert.ok(Object.values(after.playerCondition).some(v => v < 90));
  assert.equal(engine.prepareMatchDay(after).cup.stage, 'Semifinal');
});

test('o motor completa partidas com o usuário dos dois lados sem exceder limites de troca', () => {
  for (const side of ['home', 'away']) {
    const world = sim.createSim2DWorld(createMatchTeamInput(club), createMatchTeamInput(other), {}, 70, side);
    sim.fastForwardSim2D(world);
    assert.equal(world.state.phase, 'full_time');
    for (const tracker of Object.values(world.subs)) {
      assert.ok(tracker.used <= tracker.max);
      assert.ok(tracker.windowsUsed <= tracker.maxWindows);
    }
    assert.equal(new Set(world.agents.map(p => p.id)).size, 22);
    assert.ok(world.agents.every(p => p.stamina >= 12 && p.stamina <= 100));
    assert.equal(sim.computeMatchRatings(world).ratings.length, 22 + world.substituted.length);
  }
});

test('destaque de clube menor atrai o grande com espaço, reserva de caixa e trava de revenda', t => {
  const market = require('../src/engine/transferMarketEngine.ts');
  const s = fresh();
  const small = engine.getTeamById('vila-nova');
  const seller = s.clubRosters[small.id].map(p => ({ ...p, ovr: 67 }));
  const target = seller.find(p => p.position === 'ZAG');
  Object.assign(target, { age: 22, ovr: 80, potential: 84 });
  // A multa é fixa. Calcular o contrato depois de montar o perfil sintético do destaque.
  target.contract = require('../src/engine/contracts.ts').sign(target, small.id, seller, s.currentDateIso).contract;
  const buyer = s.clubRosters[id].filter(p => p.position !== 'ZAG');
  const options = {
    userTeamId: other.id, allTeams: [club, small], round: 2, pendingOffers: [],
    clubRosters: { [id]: buyer, [small.id]: seller }, budgets: { [id]: 100, [small.id]: 0 },
  };
  t.mock.method(Math, 'random', () => 0.01);
  const result = market.simulateAiToAiTransfers(options);
  const deal = result.newTransfers.find(tr => tr.playerId === target.id);
  assert.equal(deal.buyerId, id);
  assert.equal(deal.sellerId, small.id);
  assert.ok(deal.standout);
  const spent = result.newTransfers.filter(tr => tr.buyerId === small.id).reduce((n,tr) => n + tr.fee, 0);
  assert.equal(result.budgets[small.id], Math.round((deal.fee - spent) * 10) / 10);
  for (const limit of [
    { history: [deal] }, { previousSeller: { [target.id]: id } },
    { pendingOffers: [{ fromClubId: id, amount: 90 }] },
  ]) {
    const next = market.simulateAiToAiTransfers({ ...options, ...limit });
    assert.ok(!next.newTransfers.some(tr => tr.playerId === target.id));
  }
  const base = { player: target, sellerRoster: seller, sellerId: small.id,
    installments: 1, offerAmount: 57, isLoan: false };
  const bigOffer = market.evaluateBuyProposal({ ...base, buyerId: id });
  const peer = market.evaluateBuyProposal({ ...base, buyerId: 'juventude' });
  assert.ok(bigOffer.counterAmount < peer.counterAmount);
});

test('reinvestimento é limitado pelo caixa e não interfere nas instalações do treinador', () => {
  const s = fresh();
  const small = 'vila-nova';
  s.clubFacilities[small] = { trainingCenter: 3, youthAcademy: 3 };
  s.transfers = [{ sellerId: small, fee: 40 }, { sellerId: id, fee: 100 }];
  s.aiBudgets[small] = 8;
  assert.equal(engine.startNextSeason(s).clubFacilities[small].youthAcademy, 3);
  s.aiBudgets[small] = 40;
  const next = engine.startNextSeason(s);
  assert.deepEqual(next.clubFacilities[small], { trainingCenter: 3, youthAcademy: 4 });
  assert.equal(s.clubFacilities[small].youthAcademy, 3);
  assert.deepEqual(next.clubFacilities[id], s.clubFacilities[id]);
  // Vender por 40 e gastar 35 não financia uma obra de 9.
  s.transfers.push({ buyerId: small, fee: 35 });
  assert.deepEqual(engine.startNextSeason(s).clubFacilities[small], s.clubFacilities[small]);
});

test('base com potencial fixo, faixas por nível e poucos talentos excepcionais', () => {
  const { generateYouthProspects, ACADEMY_LEVEL_INFO } = require('../src/engine/marketEngine.ts');
  for (let level = 1; level <= 10; level++) {
    const info = ACADEMY_LEVEL_INFO[level];
    const group = generateYouthProspects(id, 2030, 1000, level);
    assert.deepEqual(group.slice(0, 4), generateYouthProspects(id, 2030, 4, level));
    for (const p of group) {
      assert.ok(p.ovr >= info.ovrMin && p.ovr <= info.ovrMax);
      assert.ok(p.potential >= Math.max(info.potMin, p.ovr + 3) && p.potential <= info.potMax);
    }
    if (level === 7) {
      const elite = group.filter(p => p.potential >= 85).length;
      assert.ok(elite > 0 && elite < 130);
    }
  }
});

test('ajustes táticos em casa e fora preservam substituições, energia e expulsões', () => {
  for (const side of ['home', 'away']) {
    const home = createMatchTeamInput(club);
    const away = createMatchTeamInput(other);
    const w = sim.createSim2DWorld(home, away, {}, 70, side);
    const team = side === 'home' ? home : away;
    const saved = JSON.stringify(team);
    const agents = w.agents.filter(a => a.side === side && !a.isGoalkeeper);
    const sub = team.bench.find(p => !p.isGoalkeeper);
    const change = { outPlayerId: agents[0].id, inPlayerId: sub.id };
    assert.ok(sim.applySubstitutions2D(w, side, [change]).ok);
    agents[1].sentOff = true;
    agents[2].injured = true;
    const slots = sim.liveSlots(w);
    assert.equal(slots.length, 9);
    const player = w.agents.find(a => a.id === sub.id);
    const draft = slots.find(a => a.player.id === sub.id);
    const before = JSON.stringify(w);
    Object.assign(draft, { x: 78, y: 45, position: 'GOL' });
    assert.equal(sim.applyLiveSlots(w, slots), false);
    assert.equal(JSON.stringify(w), before);
    draft.position = 'ATA';
    const snapshot = () => JSON.stringify([w.state.score, w.state.minute, w.state.events, w.subs, player.stamina, player.x, player.y]);
    const state = snapshot();
    assert.ok(sim.applyLiveSlots(w, slots));
    assert.equal(player.baseX, side === 'home' ? 78 : 22);
    assert.equal(player.baseY, side === 'home' ? 45 : 55);
    assert.equal(player.position, 'ATA');
    assert.equal(player.fin, player.baseFin * player.fitMultiplier * (side === 'home' ? 1.026 * 1.01 : 1.01));
    assert.equal(snapshot(), state);
    assert.equal(JSON.stringify(team), saved);
  }
});

test('um plano combina reserva e reposicionamento e só consome uma parada', () => {
  for (const side of ['home', 'away']) {
    const world = sim.createSim2DWorld(createMatchTeamInput(club), createMatchTeamInput(other), {}, 70, side);
    world.state.phase = 'second_half';
    const tracker = world.subs[side];
    const [a, b] = world.agents.filter(p => p.side === side && !p.isGoalkeeper);
    a.injured = true;
    world.pendingInterruption = { type: 'injury', side, playerId: a.id, playerName: a.name };
    const draft = sim.liveSlots(world);
    Object.assign(draft.find(s => s.player.id === a.id), { x: 80, y: 50, position: 'ATA' });
    const changes = [a,b].map((p,i) => ({ outPlayerId: p.id, inPlayerId: tracker.bench[i].id }));
    const before = JSON.stringify(world);
    assert.equal(sim.applySubstitutions2D(world, side, [changes[0], changes[0]], undefined, draft).ok, false);
    assert.equal(JSON.stringify(world), before);
    assert.ok(sim.applySubstitutions2D(world, side, changes, undefined, draft).ok);
    assert.equal(tracker.windowsUsed, 1);
    assert.equal(tracker.used, 2);
    assert.equal(world.pendingInterruption, null);
    const entered = sim.liveSlots(world).find(s => s.player.id === changes[0].inPlayerId);
    assert.equal(entered.position, 'ATA');
    assert.equal(entered.x, 80);
    tracker.windowsUsed = tracker.maxWindows;
    const tactics = sim.liveSlots(world);
    const forward = tactics.find(s => s.player.id === entered.player.id);
    forward.x = 85;
    assert.ok(sim.applySubstitutions2D(world, side, [], undefined, tactics).ok);
    assert.equal(tracker.windowsUsed, tracker.maxWindows);
    assert.equal(tracker.used, 2);
    assert.equal(sim.liveSlots(world).find(s => s.player.id === entered.player.id).x, 85);
  }
});

test('todos os jogadores começam com o OVR original da DB', () => {
  const { clubs } = require('../src/data/database.json');
  const { clubRosters } = fresh();
  for (const [clubId, team] of Object.entries(clubs)) {
    const initial = new Map(clubRosters[clubId].map(p => [p.id, p.ovr]));
    assert.equal(initial.size, team.players.length);
    for (const p of team.players) assert.equal(initial.get(p.id), p.ovr, p.id);
  }
});

test('o crescimento desacelera com a idade e os ganhos acumulados sem reduzir o potencial', t => {
  const { applyRoundTraining } = require('../src/engine/marketEngine.ts');
  const prospect = { ...fresh().clubRosters[id][0], age: 19, ovr: 68, potential: 82, ovrDelta: 0 };
  t.mock.method(Math, 'random', () => 0.06);
  const { nextRoster } = applyRoundTraining([
    prospect, { ...prospect, age: 24 }, { ...prospect, ovrDelta: 3 },
  ], 'Equilibrado', 10, 'Moderado', 5);
  assert.deepEqual(nextRoster.map(p => p.ovr), [69, 68, 68]);
  assert.ok(nextRoster.every(p => p.potential === 82));
  assert.equal(prospect.ovr, 68);
});

test('moral dos dois lados acompanha o resultado e preserva saves anteriores', () => {
  const old = fresh();
  delete old.aiMorale;
  old.teamMorale = 82;
  const s = engine.ensureSeasonExtras(old);
  assert.equal(s.teamMorale, 82);
  assert.equal(s.aiMorale[other.id], 70);
  const next = engine.simulateSingleNextMatch(s, resolveLineup(s)).nextSeason;
  assert.equal(next.lastRoundResults.length, 10);
  for (const f of next.lastRoundResults) {
    for (const c of [f.homeTeamId, f.awayTeamId]) {
      const diff = (f.homeGoals - f.awayGoals) * (c === f.homeTeamId ? 1 : -1);
      const delta = diff > 0 ? 6 : diff < 0 ? -7 : 1;
      assert.equal(c === id ? next.teamMorale : next.aiMorale[c], (c === id ? 82 : 70) + delta);
    }
  }
  assert.equal(s.aiMorale[other.id], 70);
});

test('capitão automático, escolha manual e moral valem também para o visitante', () => {
  const home = createMatchTeamInput(club, { morale: 35 });
  const away = createMatchTeamInput(other, { morale: 95 });
  const captain = away.starters.find(p => p.id === away.setPieceTakers.captainId);
  assert.equal(captain.ovr, Math.max(...away.starters.map(p => p.ovr)));
  const chosen = away.starters.find(p => p.id !== captain.id);
  const manual = createMatchTeamInput(other, { setPieceTakers: { captainId: chosen.id } });
  assert.equal(manual.setPieceTakers.captainId, chosen.id);
  for (const side of ['home', 'away']) {
    const w = sim.createSim2DWorld(home, away, {}, undefined, side);
    for (const a of w.agents) {
      assert.equal(a.teamMultiplier, a.side === 'home' ? 1.026 * 0.99 : 1.028);
    }
  }
});

test('simulação integral independe do clube escolhido pelo usuário', t => {
  let seed;
  t.mock.method(Math, 'random', () => (seed = seed * 16807 % 2147483647) / 2147483647);
  const home = createMatchTeamInput(club, { tacticalStyle: 'Pressão alta', morale: 90 });
  const away = createMatchTeamInput(other, { tacticalStyle: 'Contra-ataque', morale: 35 });
  function play(side) {
    seed = 4321;
    const w = sim.createSim2DWorld(home, away, {}, undefined, side);
    sim.fastForwardSim2D(w);
    return [w.state.score, w.state.stats, w.liveStyle, w.subs];
  }
  assert.deepEqual(play('home'), play('away'));
});

test('duas ligas de 38 rodadas, 40 participantes da Copa e quatro trocas de divisão', () => {
  let s = engine.createSeason('athletic-club');
  const ids = Object.values(s.cup.entries).flat();
  assert.equal(ids.length,40);
  const clubs = [...engine.SERIE_A_TEAMS,...engine.SERIE_B_TEAMS];
  assert.deepEqual(new Set(ids),new Set(clubs.map(t=>t.id)));
  assert.equal(s.cup.entries.Preliminar.length,16);
  assert.equal(s.cup.entries['Segunda fase · ida'].length,24);
  assert.equal(new Set(ids).size,40);
  assert.ok(ids.includes(s.userTeamId));
  for (let n=0; n<55 && !s.isFinished; n++)
    s = engine.simulateSingleNextMatch(s,resolveLineup(s)).nextSeason;
  assert.ok(s.isFinished);
  assert.ok(s.cup.championId);
  assert.equal(s.cup.matches.filter(m=>m.played).length,69);
  assert.equal(s.fixtures.filter(f=>f.played).length,384);
  assert.equal(s.otherFixtures.filter(f=>f.played).length,380);
  assert.ok([...s.standings,...s.otherStandings].every(r=>r.played===38));
  const next = engine.startNextSeason(s);
  const top = next.cup.entries['Segunda fase · ida'].slice(0,20);
  assert.equal(new Set(top).size,20);
  assert.equal(s.standings.filter(r=>top.includes(r.clubId)).length,4);
  assert.ok(s.otherStandings.slice(-4).every(r=>!top.includes(r.clubId)));
  assert.equal(new Set(Object.values(next.cup.entries).flat()).size,40);
});

const drawMatch = {score:{home:0,away:0},events:[]};
function finalRound(team,position) {
  const s = engine.createSeason(team);
  s.currentRound = 38;
  const rows = s.standings.filter(r=>r.clubId!==team);
  rows.splice(position-1,0,s.standings.find(r=>r.clubId===team));
  rows.forEach((r,i)=>{r.played=37;r.points=95-5*i});
  return engine.completeCurrentRound(s,drawMatch);
}
test('playoff jogável com mando da volta e empate agregado favorável ao terceiro',()=>{
  let s = finalRound('botafogo',3);
  assert.equal(s.currentRound,39);
  assert.equal(engine.getCurrentUserFixture(s).homeTeamId,s.standings[5].clubId);
  s = engine.completeCurrentRound(s,drawMatch);
  assert.equal(engine.getCurrentUserFixture(s).homeTeamId,'botafogo');
  s = engine.completeCurrentRound(s,drawMatch);
  assert.ok(s.isFinished);
  assert.equal(engine.startNextSeason(s).leagueName,'Série A');
  assert.equal(engine.startNextSeason(finalRound(id,17)).leagueName,'Série B');
  assert.equal(engine.startNextSeason(finalRound('sport',2)).leagueName,'Série A');
});

test('save antigo preserva a A e completa apenas as rodadas anteriores da B',()=>{
  const s = fresh();
  delete s.otherStandings;
  delete s.otherFixtures;
  s.currentRound=4;
  s.clubRosters = Object.fromEntries(s.standings.map(r=>[r.clubId,s.clubRosters[r.clubId]]));
  const before = JSON.stringify(s.fixtures);
  const loaded = engine.ensureSeasonExtras(s);
  assert.equal(JSON.stringify(loaded.fixtures),before);
  assert.equal(loaded.otherFixtures.filter(f=>f.played).length,30);
  assert.equal(loaded.otherStandings.length,20);
  assert.ok(loaded.otherStandings.every(r=>r.played===3));
});

test('Copa só decide nos pênaltis com empate no agregado da volta',()=>{
  const {playCupStage} = require('../src/engine/cupEngine.ts');
  const cup = {...fresh().cup,stage:'Semifinal · ida',matches:[
    {id:'ida',stage:'Semifinal · ida',homeTeamId:id,awayTeamId:other.id,played:false},
    {id:'ida2',stage:'Semifinal · ida',homeTeamId:'vasco',awayTeamId:'santos',played:false},
  ]};
  const play = (c,gols) => playCupStage(c,engine.SERIE_A_TEAMS,id,
    {score:{home:gols,away:0},events:[]},{home:5,away:4},fresh().clubRosters).nextCup;
  const first = play(cup,2);
  assert.equal(first.matches[0].winnerId,undefined);
  assert.equal(first.matches[2].homeTeamId,other.id);
  assert.deepEqual(first.matches[2].carry,{home:0,away:2});
  const narrow = play(first,1);
  assert.equal(narrow.matches[2].winnerId,id);
  assert.equal(narrow.matches[2].penalties,undefined);
  const tie = play(first,2);
  assert.equal(tie.matches[2].winnerId,other.id);
  assert.equal(tie.userEliminated,true);
});

test('calendário recupera a segunda fase da Copa antiga sem alterar placares anteriores',()=>{
  const s = fresh();
  const guests = Array.from({length:92},(_,i)=>'copa-teste-'+i);
  const lower = s.otherStandings.map(t=>t.clubId);
  const entries = {'1ª fase':guests.slice(0,40),
    '2ª fase':[...guests.slice(40,88),...lower.slice(0,12)],
    '3ª fase':[...guests.slice(88),...lower.slice(12,16)],
    '5ª fase · ida':s.standings.map(t=>t.clubId)};
  const previous = guests.slice(0,20).map((id,i)=>({id:'m'+i,stage:'1ª fase',played:true,
    homeTeamId:id,awayTeamId:guests[20+i],winnerId:id,homeGoals:1,awayGoals:0}));
  const ids = [...guests.slice(0,20),...entries['2ª fase']];
  const games = ids.slice(0,40).map((id,i)=>({id:'j'+i,stage:'2ª fase',played:false,
    homeTeamId:id,awayTeamId:ids[i+40]}));
  delete games[3].awayTeamId;
  s.cup = {...s.cup,entries,stage:'2ª fase',matches:[...previous,...games]};
  let cur = engine.ensureSeasonExtras(JSON.parse(JSON.stringify(s)));
  assert.equal(cur.cup.matches[23].awayTeamId,ids[43]);
  const until = engine.getRoundDateIso(11,s.year);
  for(let day=0;day<120 && cur.currentDateIso<until;day++){
    const step = engine.simulateOneCalendarStep(cur,until);
    assert.ok(step);
    cur = step.nextSeason;
    engine.getFullSeasonCalendarEvents(cur);
    engine.getInterleavedUpcomingSchedule(cur);
  }
  assert.equal(cur.cup.stage,'5ª fase · volta');
  assert.deepEqual(cur.cup.matches.slice(0,20),previous);
  assert.ok(cur.cup.matches.every(m=>m.homeTeamId && m.awayTeamId));
});

test('a volta recupera o adversário da ida e mantém o agregado',()=>{
  const s=fresh();
  s.cup.stage='Segunda fase · volta';
  s.pendingCupStage=s.cup.stage;
  s.cup.matches=[
    {id:'x',stage:'Segunda fase · ida',played:true,homeTeamId:id,awayTeamId:other.id,homeGoals:2,awayGoals:0},
    {id:'y',stage:s.cup.stage,played:false,awayTeamId:id,carry:{home:0,away:2}}
  ];
  const fixed=engine.ensureSeasonExtras(s);
  assert.equal(fixed.cup.matches[1].homeTeamId,other.id);
  assert.deepEqual(fixed.cup.matches[1].carry,{home:0,away:2});
  assert.equal(engine.getTeamById(undefined).name,'A definir');
});

const contracts = require('../src/engine/contracts.ts');
test('vínculos iniciais, vencimentos publicados e migração sem mudar o OVR',()=>{
  const s=fresh();
  const dates=require('../src/data/contractDates.json');
  const roster=Object.values(s.clubRosters).flat();
  assert.equal(roster.filter(p=>p.contract.source==='Publicado').length,Object.keys(dates).length);
  assert.equal(s.clubRosters[id].find(p=>p.name==='Rossi').contract.expires,'2027-12-31');
  for (const p of roster) {
    assert.ok(p.contract.monthly>0 && p.contract.clause>0);
    if (dates[p.id]) assert.equal(p.contract.expires,dates[p.id]);
  }
  const old=JSON.parse(JSON.stringify(s));
  delete old.wages;
  for(const p of Object.values(old.clubRosters).flat())delete p.contract;
  const restored=engine.ensureSeasonExtras(old);
  assert.deepEqual(restored.clubRosters,JSON.parse(JSON.stringify(s.clubRosters)));
  assert.ok(!('automatic' in restored.wages));
});

test('folha contabilizada uma única vez, satisfação por presença e multa fixa',()=>{
  const s=fresh();
  const roster=s.clubRosters[id],before=contracts.payroll(roster),key=roster[0];
  const t=contracts.settleContracts({...s,currentRound:4,currentDateIso:'2027-02-01'});
  assert.equal(t.wages.paid[id],before);
  assert.equal(contracts.settleContracts(t),t);
  assert.ok(t.clubRosters[id][0].contract.happiness<key.contract.happiness);
  assert.equal(require('../src/engine/transferMarketEngine.ts').computeReleaseClause({...key,ovr:key.ovr+5}),key.contract.clause);
  const next=engine.startNextSeason(t);
  assert.ok(next.careerHistory[0].payrollPaid>=before);
  assert.equal(next.wages.paid[id],0);
  assert.ok(next.clubRosters[id].every(p=>p.contract.expires>=next.currentDateIso));
});

test('vencimento no meio do ano, saída livre e renovação individual em save antigo',()=>{
  const s=fresh();
  const p=s.clubRosters[id].find(p=>p.contract.expires==='2028-06-30');
  p.contract.expires='2027-01-31';
  s.wages.nextExpiry=p.contract.expires;
  s.currentDateIso='2027-01-31';
  s.currentRound=4;
  assert.equal(contracts.settleContracts(s),s);
  const manual=engine.ensureSeasonExtras({...s,wages:{...s.wages,automatic:true}});
  assert.ok(!('automatic' in manual.wages));
  const released=engine.advanceOneDay(manual).nextSeason;
  assert.ok(!released.clubRosters[id].some(q=>q.id===p.id));
  assert.equal(released.freeAgents.find(q=>q.id===p.id).contract,undefined);
  assert.ok(!resolveLineup(released).starters.some(q=>q.id===p.id));
  assert.equal(contracts.renew(manual,p.id,3,1e9),manual);
  const kept=contracts.renew(manual,p.id,3,contracts.salaryAsk(p));
  assert.equal(kept.clubRosters[id].find(q=>q.id===p.id).contract.expires,'2030-01-31');
  const next=engine.startNextSeason(kept);
  assert.ok(!('automatic' in next.wages));
  assert.equal(next.clubRosters[id].find(q=>q.id===p.id).contract.expires,'2030-01-31');
});

test('contratação troca o vínculo, empréstimo mantém origem e salário',()=>{
  const s=fresh(), origin=other.id, p=s.clubRosters[origin].find(q=>q.contract.expires>'2028-01-01' && q.age<30);
  const arrived=contracts.sign(p,id,s.clubRosters[id],'2027-07-20',4);
  assert.equal(arrived.contract.expires,'2031-07-20');
  assert.equal(arrived.contract.clubId,id);
  assert.equal(arrived.contract.source,'Carreira');
  s.clubRosters[origin]=s.clubRosters[origin].filter(q=>q.id!==p.id);
  s.clubRosters[id].push(p);
  s.activeLoans=[{playerId:p.id,fromClubId:origin,toClubId:id}];
  const legacy=JSON.parse(JSON.stringify(s));
  delete legacy.wages;
  delete legacy.clubRosters[id].find(q=>q.id===p.id).contract;
  const migrated=engine.ensureSeasonExtras(legacy);
  assert.equal(migrated.clubRosters[id].find(q=>q.id===p.id).contract.clubId,origin);
  assert.equal(contracts.renew(migrated,p.id,5,contracts.salaryAsk(p)),migrated);
  const next=engine.startNextSeason(s);
  const returned=next.clubRosters[origin].find(q=>q.id===p.id);
  assert.equal(returned.contract.expires,p.contract.expires);
  assert.equal(returned.contract.monthly,p.contract.monthly);
  assert.equal(returned.contract.clubId,origin);
});

function renewalScenario(happiness=78,interest=82) {
  const s=fresh();
  const p=s.clubRosters[id].find(q=>q.name==='Rossi');
  Object.assign(p.contract,{happiness,interest,monthly:200000});
  s.wages.limits[id]=contracts.payroll(s.clubRosters[id])+2000000;
  const current=season=>season.clubRosters[id].find(q=>q.id===p.id);
  const propose=(season,salary,years=3)=>contracts.renew(season,p.id,years,salary);
  return {s,p,current,propose};
}

test('pedido varia com satisfação e interesse, e a decisão muda para a mesma oferta',()=>{
  const happy=renewalScenario(95,95);
  const unhappy=renewalScenario(35,95);
  const leaving=renewalScenario(35,15);
  const outlook=t=>contracts.renewalOutlook(t.p,t.s.currentDateIso);
  const offer=outlook(happy).minimum;
  assert.ok(offer<outlook(unhappy).expected);
  assert.ok(outlook(unhappy).expected<outlook(leaving).expected);
  const signed=happy.current(happy.propose(happy.s,offer)).contract;
  assert.equal(signed.monthly,offer);
  assert.equal(signed.expires,'2030-01-06');
  assert.equal(unhappy.current(unhappy.propose(unhappy.s,offer)).contract.talk.response,'counter');
  assert.equal(leaving.current(leaving.propose(leaving.s,offer)).contract.talk.response,'refused');
});

test('contraproposta persiste, aceita o valor prometido e renova apenas um vínculo',()=>{
  const {s,p,current,propose}=renewalScenario();
  const original=p.contract;
  const pending=propose(s,Math.floor(contracts.salaryAsk(p)*.85));
  const restored=engine.ensureSeasonExtras(JSON.parse(JSON.stringify(pending)));
  const c=current(restored).contract;
  assert.equal(c.talk.response,'counter');
  assert.equal(c.expires,original.expires);
  assert.equal(c.monthly,original.monthly);
  assert.ok(!original.talk);
  assert.ok(c.talk.irritation>0);
  const others=structuredClone(restored.clubRosters[id].filter(q=>q.id!==p.id));
  const agreed=propose(restored,c.talk.counter,c.talk.years);
  assert.equal(current(agreed).contract.monthly,c.talk.counter);
  assert.equal(current(agreed).contract.talk,undefined);
  assert.equal(agreed.newsFeed[0].category,'contracts');
  assert.deepEqual(agreed.clubRosters[id].filter(q=>q.id!==p.id),others);
});

test('insistir irrita, bloqueia propostas por sete dias e permite retomar',()=>{
  const {s,p,current,propose}=renewalScenario();
  const low=Math.floor(contracts.salaryAsk(p)*.78);
  let state=propose(s,low);
  const first=current(state).contract.talk;
  assert.equal(first.response,'counter');
  for(let i=0;i<5 && current(state).contract.talk.response==='counter';i++)state=propose(state,low);
  const rejected=current(state).contract.talk;
  assert.equal(rejected.response,'refused');
  assert.ok(rejected.irritation>first.irritation);
  assert.equal(rejected.until,'2027-01-13');
  const locked={...state,currentDateIso:'2027-01-12'};
  assert.equal(propose(locked,900000),locked);
  const later={...state,currentDateIso:rejected.until};
  const outlook=contracts.renewalOutlook(current(later),later.currentDateIso);
  assert.ok(outlook.irritation<rejected.irritation);
  assert.equal(outlook.active,undefined);
  assert.equal(current(propose(later,outlook.expected)).contract.expires,'2030-01-13');
});

test('prazo ou salário inválido não irritam o atleta, oferta muito baixa pode encerrar a conversa',()=>{
  const {s,current,propose}=renewalScenario();
  assert.equal(propose(s,1e9),s);
  assert.equal(propose(s,0),s);
  assert.equal(propose(s,100000,6),s);
  assert.equal(current(propose(s,10000)).contract.talk.response,'refused');
  assert.equal(contracts.renewalExpiry('2028-02-29',4),'2032-02-29');
});

test('rescisão negocia zero, metade ou o total e só libera o jogador pelo valor acordado',()=>{
  for(const [mood,share] of [[10,0],[52,.5],[85,1]]) {
    const {s,p,current}=renewalScenario(mood,mood);
    s.currentDateIso='2027-02-01';
    p.contract.expires='2027-03-31';
    s.budget=5;
    const terms=contracts.settlementTerms(p,s.currentDateIso,0);
    assert.equal(terms.total,400000);
    assert.equal(terms.share,share);
    assert.equal(terms.cost,400000*share);
    s.transferListedIds=[p.id];
    s.incomingOffers=[{playerId:p.id}];
    if(share) {
      assert.ok(contracts.releasePlayer(s,p.id,0)===s);
      const poor={...s,budget:0};
      assert.ok(contracts.releasePlayer(poor,p.id,share)===poor);
    }
    const next=contracts.releasePlayer(s,p.id,share);
    assert.equal(next.budget,5-.4*share);
    assert.ok(!current(next));
    assert.ok(current(s));
    assert.equal(next.freeAgents.filter(q=>q.id===p.id&&!q.contract).length,1);
    assert.ok(!next.transferListedIds.includes(p.id)&&!next.incomingOffers.length);
    assert.ok(!resolveLineup(next,resolveLineup(s)).starters.some(q=>q.id===p.id));
    assert.ok(contracts.releasePlayer(next,p.id,share)===next);
  }
});

test('rescisão e listas respeitam vínculo, limite do elenco e último goleiro',()=>{
  const {s,p}=renewalScenario();
  s.budget=1000;
  const list=s.clubRosters[id];
  s.clubRosters[id]=[p,...list.filter(q=>!q.isGoalkeeper)];
  assert.ok(contracts.releasePlayer(s,p.id,1)===s);
  s.clubRosters[id]=[p,...list.filter(q=>q.id!==p.id).slice(0,17)];
  assert.ok(contracts.releasePlayer(s,p.id,1)===s);
  s.clubRosters[id]=list;
  s.activeLoans=[{playerId:p.id}];
  assert.ok(contracts.releasePlayer(s,p.id,1)===s);
  assert.ok(contracts.toggleListing(s,p.id,false)===s);
  assert.ok(contracts.toggleListing(s,p.id,true)===s);
});

test('lista de empréstimo gera proposta e o atleta retorna ao clube de origem',()=>{
  const market=require('../src/engine/transferMarketEngine.ts');
  let s=fresh();
  const p=s.clubRosters[id].find(q=>!q.isGoalkeeper&&q.age<28);
  p.ovr=94;
  p.contract.expires=s.year+'-12-31';
  assert.ok(contracts.toggleListing(s,p.id,true)===s);
  p.contract.expires=(s.year+2)+'-12-31';
  s=contracts.toggleListing(s,p.id,false);
  s=contracts.toggleListing(s,p.id,true);
  assert.ok(!s.transferListedIds.includes(p.id));
  assert.ok(s.loanListedIds.includes(p.id));
  s=engine.ensureSeasonExtras(JSON.parse(JSON.stringify(s)));
  assert.ok(s.loanListedIds.includes(p.id));
  s.clubRosters[other.id]=s.clubRosters[other.id].filter(q=>q.position!==p.position);
  s.aiBudgets[other.id]=1000;
  s.wages.limits[other.id]=1e9;
  const original=Math.random;
  let offer;
  try {
    Math.random=()=>0;
    offer=market.maybeGenerateIncomingOffer({...s,userRoster:s.clubRosters[id],round:1,
      allTeams:[club,other],existingOffers:[],form:{[p.id]:1000},budgets:s.aiBudgets});
  } finally {Math.random=original;}
  assert.ok(offer?.isLoan && offer.playerId===p.id && offer.installments===1);
  s.incomingOffers=[offer];
  const removed=contracts.toggleListing(s,p.id,true);
  assert.equal(removed.incomingOffers.length,0);
  const loan=contracts.acceptOutgoingLoan(s,offer.id,club.name);
  assert.equal(loan.budget,s.budget+offer.amount);
  assert.ok(!loan.clubRosters[id].some(q=>q.id===p.id));
  assert.equal(loan.clubRosters[other.id].find(q=>q.id===p.id).contract.clubId,id);
  assert.equal(loan.activeLoans.length,1);
  assert.ok(contracts.acceptOutgoingLoan(loan,offer.id,club.name)===loan);
  const next=engine.startNextSeason(loan);
  assert.equal(next.clubRosters[id].filter(q=>q.id===p.id).length,1);
  assert.ok(!next.clubRosters[other.id].some(q=>q.id===p.id));
});

test('arquivos nativos preservam as carreiras antigas e recuperam gravações grandes ou interrompidas', async t=>{
  const mod = require.resolve('../src/storage/careerStorage.ts');
  const driver = require.resolve('../src/storage/careerStore.ts');
  const native = require.resolve('../src/storage/careerStore.native.ts');
  const fsModule = require.resolve('expo-file-system/legacy');
  const storageModule = require.resolve('@react-native-async-storage/async-storage');
  for (const key of [mod,driver,native,fsModule,storageModule]) {
    const prev=require.cache[key];
    t.after(()=>{if (prev) require.cache[key]=prev; else delete require.cache[key];});
  }
  const files=new Map(),legacy=new Map();
  let truncate=false, interrupt=false;
  const directory='file:///app/footsim-saves/';
  require.cache[fsModule]={loaded:true,exports:{
    documentDirectory:'file:///app/',
    async getInfoAsync(path){return {exists:files.has(path)};},
    async makeDirectoryAsync(path){files.set(path,'');},
    async readDirectoryAsync(path){return [...files.keys()].filter(k=>k!==path).map(k=>k.slice(path.length));},
    async writeAsStringAsync(path,text){files.set(path,truncate?text.slice(0,80):text);},
    async readAsStringAsync(path){return files.get(path);},
    async moveAsync({from,to}){
      if (interrupt && to.includes('careers')) {files.delete(to);throw Error('interrompido');}
      files.set(to,files.get(from));files.delete(from);
    },
    async deleteAsync(path){files.delete(path);},
  }};
  require.cache[storageModule]={loaded:true,exports:{
    async getItem(key){return legacy.get(key)??null;},
    async getAllKeys(){return [...legacy.keys()];},
    async removeItem(key){legacy.delete(key);},
    async setItem(){throw Error('cota esgotada');},
  }};
  require.cache[driver]={loaded:true,exports:require(native)};
  delete require.cache[mod];
  const api=require(mod);
  const a=api.createNewStoredCareer(id);
  legacy.set('@footsim/careers/v2/'+a.save.id,JSON.stringify(a));
  assert.equal((await api.loadAllCareers()).length,1);
  const padding='ç'.repeat(1100000);
  const save=budget=>api.saveCareer({...a,season:{...a.season,budget,padding}});
  const balance=async()=> (await api.loadAllCareers())[0].season.budget;
  await save(10);
  assert.equal(await balance(),10);
  assert.ok([...files.keys()].every(k=>k.startsWith(directory)));
  truncate=true;
  await assert.rejects(save(20),/verificação/);
  truncate=false;
  assert.equal(await balance(),10);
  interrupt=true;
  await assert.rejects(save(30),/interrompido/);
  interrupt=false;
  assert.equal(await balance(),10);
  await save(40);
  assert.equal(await balance(),40);
  const key=[...files.keys()].find(k=>k.includes('careers')&&k.endsWith('.json'));
  files.set(key,'{');
  assert.equal(await balance(),10);
  assert.equal((await api.deleteCareer(a.save.id)).length,0);
  assert.equal(files.size,1);
});

test('notícias preservam leitura e direcionam para a área certa da carreira',()=>{
  const {markRead,marketNews,newsAction,newsTopic}=require('../src/engine/news.ts');
  const s=fresh();
  const feed=marketNews(s,'Reforço','Compra concluída');
  assert.equal(newsAction(feed[0]).tab,'historico');
  assert.equal(newsAction({...feed[0],offerId:'oferta'}).tab,'propostas');
  assert.equal(newsTopic({category:'suspension'}).section,'Clube');
  assert.equal(newsAction({id:'scout',category:'scouting'}).tab,'olheiros');
  const marked=markRead(feed,feed[0].id);
  assert.ok(!feed[0].read && marked[0].read && !marked[1].read);
  assert.equal(markRead(marked,feed[0].id),marked);
  const restored=engine.ensureSeasonExtras(JSON.parse(JSON.stringify({...s,newsFeed:marked})));
  assert.ok(restored.newsFeed[0].read && !restored.newsFeed[1].read);
  assert.ok(markRead(restored.newsFeed).every(n=>n.read));
  const full=marketNews({...s,newsFeed:Array(30).fill(feed[0])},'Venda','Venda concluída');
  assert.equal(full.length,30);
});

test('notícias da rodada mostram gols, desfalques e suspensão com dados do jogo',()=>{
  const s=fresh();
  const [scorer,injured,banned]=s.clubRosters[id];
  const side=engine.getCurrentUserFixture(s).homeTeamId===id?'home':'away';
  const next=engine.completeCurrentRound(s,{
    score:side==='home'?{home:1,away:0}:{home:0,away:1},
    events:[
      {type:'goal',side,playerId:scorer.id,playerName:scorer.name,displayMinute:"42'"},
      {type:'red_card',side,playerId:banned.id,playerName:banned.name},
    ],
  },{},[injured.id]);
  const story=category=>next.newsFeed.find(n=>n.category===category);
  assert.ok(story('match').body.includes(scorer.name+" 42'"));
  assert.ok(story('injury').body.includes(injured.name));
  assert.ok(story('injury').body.includes(next.userInjuries[injured.id].reason));
  assert.ok(story('suspension').body.includes(banned.name));
  assert.equal(next.newsFeed.filter(n=>n.read).length,0);
});

test('contrapropostas da mesma negociação não se acumulam no dia',()=>{
  const {s,p,propose,current}=renewalScenario();
  const first=propose(s,Math.floor(contracts.salaryAsk(p)*.85));
  const second=propose(first,Math.floor(contracts.salaryAsk(p)*.86));
  assert.equal(second.newsFeed.filter(n=>n.id.startsWith('talk-')).length,1);
  assert.ok(second.newsFeed[0].body.includes(current(second).contract.talk.message));
  const agreed=propose(second,current(second).contract.talk.counter);
  assert.equal(agreed.newsFeed.filter(n=>n.id.startsWith('talk-')).length,0);
});

test('prioridade da Central e pausa única para propostas e relatórios simultâneos',()=>{
  const {priorityAlerts,markRead}=require('../src/engine/news.ts');
  const s=fresh();
  const existing={id:'old',category:'scouting',read:true};
  s.newsFeed=[existing,...s.newsFeed];
  const offer={id:'inc-1',fromClubName:'Clube',playerName:'Atleta',amount:8,installments:2};
  const loan={...offer,id:'inc-2',isLoan:true};
  const next={...s,incomingOffers:[offer,loan],newsFeed:[
    {id:'deal',category:'market',title:'Venda concluída'},
    {id:'bid',category:'market',offerId:offer.id},
    {id:'ready',category:'scouting',title:'Relatório',body:'Dados'},
    ...s.newsFeed,
  ]};
  const notices=priorityAlerts(next,s);
  assert.deepEqual(notices.map(n=>n.id),['inc-1','inc-2','ready']);
  assert.equal(notices[0].newsId,'bid');
  assert.match(notices[1].title,/empréstimo/);
  const restored=JSON.parse(JSON.stringify(next));
  assert.equal(priorityAlerts(restored,next).length,0);
  assert.equal(priorityAlerts(restored).length,3);
  const read={...restored,newsFeed:markRead(restored.newsFeed)};
  assert.deepEqual(priorityAlerts(read).map(n=>n.id),['inc-1','inc-2']);
  assert.equal(priorityAlerts({...read,incomingOffers:[]}).length,0);
  assert.equal(priorityAlerts({...read,incomingOffers:[{...offer,amount:10}]},read).length,0);
});

test('calendário detecta os relatórios individuais e de busca após concluir o jogo',()=>{
  const {priorityAlerts}=require('../src/engine/news.ts');
  const s=fresh();
  s.currentDateIso=engine.getNextMatchDateIso(s);
  const observed=s.clubRosters[other.id].slice(0,2);
  const base={scoutId:'scout',scoutName:'Olheiro',scoutLevel:7,roundsLeft:1,completed:false};
  for(const p of observed) s.scoutReports[p.id]={...base,playerId:p.id,estPotMin:80,estPotMax:85,
    knownOvr:p.ovr,knownValue:10};
  s.scoutAssignments=[{...base,id:'job',criteria:{sector:'TODOS'},foundPlayers:[]}];
  const step=engine.simulateOneCalendarStep(s,'2028-01-01',resolveLineup(s));
  assert.equal(step.kind,'match');
  const next=step.nextSeason;
  const reports=priorityAlerts(next,s).filter(n=>n.kind==='report');
  assert.equal(reports.length,3);
  for(const p of observed){
    const story=next.newsFeed.find(n=>n.scoutPlayerId===p.id);
    assert.ok(story.title.includes(p.name));
    assert.ok(story.body.includes('OVR '+p.ovr));
    assert.ok(story.body.includes('80–85'));
  }
  assert.ok(next.scoutAssignments[0].completed);
  const resumed=engine.simulateOneCalendarStep(next,'2028-01-01',resolveLineup(next));
  assert.equal(priorityAlerts(resumed.nextSeason,next).filter(n=>n.kind==='report').length,0);
});

test('matérias jornalísticas geram chapéu, subtítulo, ficha, escudos e texto estruturado',()=>{
  const {buildTransferStory,buildMatchStory,NEWS_OUTLETS,newsOutlet}=require('../src/engine/news.ts');
  const deal=buildTransferStory({
    kind:'user_buy',playerName:'Lucas Paquetá',position:'MEI',age:28,ovr:84,
    buyerName:'Vasco da Gama',buyerId:'vasco',sellerName:'Flamengo',sellerId:'flamengo',
    fee:40,installments:2,round:4,
  });
  assert.equal(deal.kicker,'BOMBA NO MERCADO');
  assert.ok(NEWS_OUTLETS.some(o=>o.name===deal.source));
  assert.ok(newsOutlet({id:'deal-1',category:'market',source:deal.source}));
  assert.ok(deal.subtitle && deal.subtitle.length > 10);
  assert.ok(deal.body.includes('40,0') && deal.body.includes('\n\n'));
  assert.deepEqual(deal.clubIds,['vasco','flamengo']);
  assert.ok(deal.facts.some(f=>f.label==='VALOR' && f.value==='R$ 40,0 mi'));
  assert.ok(deal.quote && deal.quote.author.includes('Lucas Paquetá'));
  const match=buildMatchStory({
    userTeamName:'Vasco da Gama',userTeamId:'vasco',opponentName:'Botafogo',opponentShort:'BOT',
    opponentId:'botafogo',isHome:true,result:'V',score:'3x0',userGoals:3,oppGoals:0,
    round:5,leagueName:'Série A',points:12,position:1,goalScorers:["Lucas Paquetá 18'"],
  });
  assert.equal(match.kicker,'GOLEADA NA RODADA');
  assert.ok(NEWS_OUTLETS.some(o=>o.name===match.source));
  assert.deepEqual(match.clubIds,['vasco','botafogo']);
  assert.ok(match.body.includes("Lucas Paquetá 18'"));
  assert.ok(match.facts.some(f=>f.label==='PLACAR' && f.value==='3x0'));
  assert.equal(newsOutlet({id:'tr-1',category:'training'}),undefined);
  assert.equal(newsOutlet({id:'susp-1',category:'suspension'}),undefined);
});

test('jogadores envelhecem na data exata do aniversário sem duplicar na virada do ano',()=>{
  const s=fresh();
  const y=s.year;
  const target=s.clubRosters[id][0];
  const baseAge=24;
  target.age=baseAge;
  target.birthDate='15/05/'+(y-baseAge);
  const before={...s,currentDateIso:y+'-05-14',fixtures:s.fixtures.map(f=>({...f,played:f.round<15}))};
  before.currentRound=15;
  const dayBefore=engine.advanceOneDay({...before,currentDateIso:y+'-05-13'});
  assert.equal(dayBefore.nextSeason.clubRosters[id].find(p=>p.id===target.id).age,baseAge);
  const onBirthday=engine.advanceOneDay(before);
  assert.equal(onBirthday.nextSeason.clubRosters[id].find(p=>p.id===target.id).age,baseAge+1);
  // Na virada de dez/Y para jan/(Y+1), quem já fez aniversário em maio NÃO soma outro ano.
  const endOfYear={...onBirthday.nextSeason,currentDateIso:y+'-12-10',isFinished:true};
  const nextYear=engine.startNextSeason(endOfYear);
  assert.equal(nextYear.clubRosters[id].find(p=>p.id===target.id).age,baseAge+1);
  assert.ok(nextYear.careerHistory[0].leagueChampionId);
  assert.ok(nextYear.careerHistory[0].otherLeagueChampionId);
});

test('notícias de janela, definição matemática e clássico usam portais com identidade própria',()=>{
  const {buildTransferWindowStory,buildClinchStory,buildDerbyPreviewStory,getDerbyName,NEWS_OUTLETS}=require('../src/engine/news.ts');
  assert.equal(getDerbyName('flamengo','fluminense'),'Fla-Flu');
  assert.equal(getDerbyName('gremio','internacional'),'Gre-Nal');
  const win=buildTransferWindowStory({opened:true,windowLabel:'Janela Aberta (14 Jul – 14 Ago)',nextWindowLabel:'Fecha em 14 Ago',dateIso:'2027-07-14'});
  assert.equal(win.kicker,'JANELA ABERTA');
  assert.ok(NEWS_OUTLETS.some(o=>o.name===win.source));
  const title=buildClinchStory({kind:'title',clubName:'Botafogo',clubId:'botafogo',leagueName:'Série B',round:34,points:78});
  assert.equal(title.kicker,'CAMPEÃO CONFIRMADO');
  assert.ok(title.body.includes('78'));
  const derby=buildDerbyPreviewStory({derbyName:'Fla-Flu',homeName:'Flamengo',homeId:'flamengo',awayName:'Fluminense',awayId:'fluminense',homePos:2,awayPos:5,round:12,leagueName:'Série A'});
  assert.ok(derby.kicker.includes('FLA-FLU'));
  assert.deepEqual(derby.clubIds,['flamengo','fluminense']);
});
