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
  const menu=await api.loadCareerSummaries();
  assert.equal(menu.length,2);
  assert.ok(menu.every(c=>!c.season.clubRosters && c.season.standings.length===20));
  assert.equal((await api.loadCareer(a.save.id)).season.budget,102);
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
  assert.equal(newsAction({id:'scout',category:'scouting'}).tab,'relatorios');
  const marked=markRead(feed,feed[0].id);
  assert.ok(!feed[0].read && marked[0].read && !marked[1].read);
  assert.equal(markRead(marked,feed[0].id),marked);
  const restored=engine.ensureSeasonExtras(JSON.parse(JSON.stringify({...s,newsFeed:marked})));
  assert.ok(restored.newsFeed[0].read && !restored.newsFeed[1].read);
  assert.ok(markRead(restored.newsFeed).every(n=>n.read));
  const full=marketNews({...s,newsFeed:Array(30).fill(feed[0])},'Venda','Venda concluída');
  assert.equal(full.length,31);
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
    // O treino da rodada ocorre antes da entrega, e o atleta também pode mudar de clube.
    const atDelivery=Object.values(next.clubRosters).flat().find(q=>q.id===p.id);
    assert.equal(next.scoutReports[p.id].knownOvr,atDelivery.ovr);
    assert.ok(story.body.includes('OVR '+atDelivery.ovr));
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
  const endOfYear={...onBirthday.nextSeason,currentDateIso:y+'-12-10',isFinished:true,
    standings:s.standings.map(r=>({...r,played:38})),
    otherStandings:s.otherStandings.map(r=>({...r,played:38}))};
  const nextYear=engine.startNextSeason(endOfYear);
  assert.equal(nextYear.clubRosters[id].find(p=>p.id===target.id).age,baseAge+1);
  assert.ok(nextYear.careerHistory[0].leagueChampionId);
  assert.equal(nextYear.careerHistory[0].otherLeagueChampionId,endOfYear.otherStandings[0].clubId);
  assert.equal(nextYear.careerHistory[0].champions['Premier League'],undefined);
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

test('histórico prioriza propostas ativas e relatórios não lidos sem alterar a ordem nem o original',()=>{
  const {limitNews,NEWS_LIMIT}=require('../src/engine/news.ts');
  const feed=Array.from({length:NEWS_LIMIT},(_,index)=>({id:'jogo-'+index,category:'match'}));
  feed.push({id:'fechada',offerId:'antiga',category:'market'},
    {id:'ativa',offerId:'atual',category:'market',read:true},
    {id:'lido',category:'scouting',read:true},
    {id:'aguarda',category:'scouting'});
  const result=limitNews(Object.freeze(feed),[{id:'atual'}]);
  assert.equal(result.length,120);
  assert.equal(result[0],feed[0]);
  assert.deepEqual(result.slice(-2).map(n=>n.id),['ativa','aguarda']);
  assert.equal(feed.length,124);
  assert.ok(!result.some(n=>n.id==='lido'||n.id==='fechada'));
});

test('aniversários indexados respeitam 29/02, atletas livres, a base e mudanças de elenco',()=>{
  for(const year of [2027,2028]){
    const s=engine.createSeason(id,year);
    s.currentDateIso=year+'-02-27';
    s.currentRound=15;
    const date='2004-02-29';
    const roster=s.clubRosters[other.id];
    const [leap,normal]=roster;
    leap.birthDate=date;
    normal.birthDate='28/02/2000';
    s.freeAgents[0].birthDate=date;
    s.youthAcademy[0].birthDate=date;
    const first=engine.advanceOneDay(s).nextSeason;
    const expected=year===2027?1:0;
    const get=(state,p)=>state.clubRosters[other.id].find(q=>q.id===p.id);
    assert.equal(get(first,normal).age,normal.age+1);
    assert.equal(get(first,leap).age,leap.age+expected);
    const freeAge=state=>state.freeAgents.find(p=>p.id===s.freeAgents[0].id).age;
    assert.equal(freeAge(first),freeAge(s)+expected);
    assert.equal(first.youthAcademy[0].age,s.youthAcademy[0].age+expected);
    assert.equal(leap.birthDate,date);
    const swapped={...first,clubRosters:{...first.clubRosters,[other.id]:[...first.clubRosters[other.id]].reverse()}};
    const second=engine.advanceOneDay(swapped).nextSeason;
    assert.equal(get(second,leap).age,leap.age+1);
    assert.equal(get(second,normal).age,normal.age+1);
    assert.equal(freeAge(second),freeAge(s)+1);
    assert.equal(second.youthAcademy[0].age,s.youthAcademy[0].age+1);
  }
});

const deals=require('../src/engine/negotiations.ts');
const scouting=require('../src/engine/transferMarketEngine.ts');
function negotiationFixture(){
  const s=fresh();
  s.budget=500;
  s.wages.limits[id]=1e9;
  const seller=other.id;
  const p=s.clubRosters[seller].find(q=>{
    const a=deals.negotiationProfile(s,q,seller);
    return !a.locked&&!a.clauseOnly&&a.interest>=35&&a.value>3;
  });
  assert.ok(p);
  const info=deals.negotiationProfile(s,p,seller);
  const bid={mode:'buy',fee:info.price,installments:3,sellOn:15};
  for(const q of [...s.clubRosters[seller],...s.freeAgents]) s.scoutReports[q.id]={completed:true,playerId:q.id};
  return {s,p,seller,info,bid};
}
function tomorrow(s){
  const next=engine.advanceOneDay(s).nextSeason;
  assert.equal(next.currentDateIso,engine.addDaysIso(s.currentDateIso,1));
  return next;
}

test('compra exige dois acordos, sobrevive ao save e cobra entrada, luvas e repasse',()=>{
  const {s,p,seller,info,bid}=negotiationFixture();
  const submit=(state,stage,terms)=>deals.submitBid(state,p.id,seller,{stage,terms});
  assert.ok(submit(s,'player',info.terms).error);
  const first=submit(s,'club',{...bid,fee:Math.round(info.price*.85*10)/10});
  const answer=first.season;
  assert.equal(answer.currentDateIso,s.currentDateIso);
  assert.equal(answer.newsFeed,s.newsFeed);
  const clubCounter=answer.negotiations[p.id].clubCounter;
  assert.ok(clubCounter);
  const agreement=submit(answer,'club',clubCounter).season;
  assert.equal(agreement.currentDateIso,s.currentDateIso);
  assert.equal(agreement.negotiations[p.id].stage,'player');
  assert.equal(agreement.budget,s.budget);
  assert.ok(agreement.clubRosters[seller].some(q=>q.id===p.id));
  const response=submit(agreement,'player',{...info.terms,salary:1000}).season;
  const reloaded=engine.ensureSeasonExtras(JSON.parse(JSON.stringify(response)));
  const counter=reloaded.negotiations[p.id].counter;
  assert.ok(counter);
  assert.equal(reloaded.transfers.length,s.transfers.length);
  const ready=submit(reloaded,'player',counter).season;
  assert.equal(ready.negotiations[p.id].stage,'confirm');
  assert.equal(ready.currentDateIso,agreement.currentDateIso);
  assert.equal(ready.budget,s.budget);
  assert.equal(ready.clubRosters,reloaded.clubRosters);
  assert.ok(submit({...ready,budget:0},'confirm').error);
  assert.ok(submit({...ready,wages:{...s.wages,limits:{[id]:0}}},'confirm').error);
  const {season:done,done:ok}=submit(JSON.parse(JSON.stringify(ready)),'confirm');
  assert.ok(ok);
  const hired=done.clubRosters[id].find(q=>q.id===p.id);
  assert.equal(hired.contract.monthly,counter.salary);
  assert.equal(hired.contract.role,counter.role);
  assert.equal(hired.contract.clause,counter.clause);
  assert.equal(hired.contract.bonus,counter.bonus);
  assert.equal(done.clubRosters[seller].some(q=>q.id===p.id),false);
  assert.equal(done.installments[0].remainingCount,2);
  assert.ok(Math.abs(s.budget-done.budget-counter.bonus/1e6+2*done.installments[0].amountPerInstallment-clubCounter.fee)<1e-6);
  assert.deepEqual(deals.resale(hired,40),{share:6,net:34});
  assert.equal(hired.sellOn.clubId,seller);
  assert.ok(submit(done,'player',counter).error);
});

test('multa não força a assinatura e ofertas ofensivas encerram a negociação',()=>{
  const {s,p,seller,info,bid}=negotiationFixture();
  const a=deals.submitBid(s,p.id,seller,{stage:'club',terms:{...bid,mode:'clause'}}).season;
  assert.equal(a.negotiations[p.id].club.fee,p.contract.clause);
  assert.equal(a.negotiations[p.id].club.sellOn,0);
  let next=a;
  for(let k=0;k<3;k++) next=deals.submitBid(next,p.id,seller,{stage:'player',terms:{...info.terms,salary:1}}).season;
  assert.equal(next.negotiations[p.id].stage,'closed');
  assert.equal(next.budget,s.budget);
  assert.ok(deals.submitBid(next,p.id,seller,{stage:'club',terms:{...bid,mode:'clause'}}).error);
  assert.equal(deals.currentTalk({...next,currentDateIso:engine.addDaysIso(a.currentDateIso,7)},p,seller),undefined);
  assert.equal(deals.respondPlayer({...info,interest:3},info.terms,100).patience,0);
});

test('agente livre negocia fora da janela e empréstimo mantém o vínculo original',()=>{
  const {s,p,seller,bid}=negotiationFixture();
  const closed={...s,currentDateIso:s.year+'-05-15'};
  assert.ok(deals.submitBid(closed,p.id,seller,{stage:'club',terms:bid}).error);
  const fa=s.freeAgents[0];
  const want=deals.negotiationProfile(closed,fa,'free-agent').terms;
  const accepted=deals.submitBid(closed,fa.id,'free-agent',{stage:'player',terms:{...want,salary:want.salary*2}});
  const free=deals.submitBid(accepted.season,fa.id,'free-agent',{stage:'confirm'});
  assert.ok(free.done);
  assert.equal(free.season.freeAgents.length,s.freeAgents.length-1);
  assert.equal(free.season.budget,500-want.bonus/1e6);
  let loan;
  for(const q of s.clubRosters[seller]){
    const reply=deals.submitBid(s,q.id,seller,{stage:'club',terms:{...bid,mode:'loan',fee:30,buyOptionFee:10}}).season;
    loan=deals.submitBid(reply,q.id,seller,{stage:'confirm'});
    if(loan.done)break;
  }
  assert.ok(loan.done);
  const record=loan.season.activeLoans[0];
  assert.ok(record.buyOptionFee);
  assert.equal(loan.season.clubRosters[id].find(q=>q.id===record.playerId).contract.clubId,seller);
});

test('olheiros de todos os níveis respeitam potencial real, posição e idade',()=>{
  const s=fresh();
  const p=s.clubRosters[other.id][0];
  const sample=Array.from({length:60},(_,i)=>({...p,id:'teste'+i,position:'GOL',age:20,ovr:75,potential:i%2?79:80}));
  sample.push({...sample[1],id:'velho',age:26,potential:92},{...sample[1],id:'ala',position:'LD',potential:92});
  for(let level=1;level<=10;level++){
    const sc=scouting.buildScout('one','Um',level);
    const res=scouting.resolveScoutAssignment({scoutLevel:level,scoutId:sc.id,scoutName:sc.name,
      criteria:{sector:'GOL',maxAge:22,minOvr:74,minPotential:80}}, {[other.id]:sample},[],id);
    assert.equal(res.foundPlayers.length,sc.assignmentYield);
    assert.ok(res.foundPlayers.every(f=>sample.find(q=>q.id===f.playerId).potential===80 && f.estPotMin>=80));
  }
});

test('missão e observação individual terminam sem partidas, com migração e alerta único',()=>{
  const s=fresh();
  const p=s.clubRosters[other.id][4];
  const sc=s.hiredScouts[0];
  assert.equal(sc.maxConcurrent,12);
  assert.equal(sc.daysToScout,14);
  s.hiredScouts=[{...sc,daysToScout:undefined,roundsToScout:3,maxConcurrent:2}];
  const job={scoutName:sc.name,scoutId:sc.id,scoutLevel:sc.level,roundsLeft:2,completed:false};
  s.scoutReports[p.id]={...job,playerId:p.id,knownOvr:p.ovr,knownValue:1,estPotMin:77,estPotMax:84};
  s.scoutAssignments=[{...job,id:'daily',criteria:{sector:'TODOS'},foundPlayers:[]}];
  const a=engine.advanceOneDay(s).nextSeason;
  assert.equal(a.scoutReports[p.id].daysLeft,1);
  assert.equal(a.hiredScouts[0].maxConcurrent,12);
  const b=engine.advanceOneDay(a).nextSeason;
  assert.equal(a.currentRound,b.currentRound);
  assert.ok(b.scoutAssignments[0].completed&&b.scoutReports[p.id].completed);
  assert.equal(b.newsFeed.filter(n=>n.category==='scouting'&&n.date===b.currentDateIso).length,2);
  const c=engine.advanceOneDay(b).nextSeason;
  assert.equal(c.newsFeed.filter(n=>n.category==='scouting').length,2);
});

test('preço reflete vencimento, revenda e parcelamento e o acordo expira em dias',()=>{
  const {s,p,seller,info,bid}=negotiationFixture();
  const base={player:{...p,age:21,contract:{...p.contract,expires:s.year+'-12-31',clause:500}},
    date:s.currentDateIso,sellerRoster:s.clubRosters[seller],buyerId:id,sellerId:seller,installments:1};
  const price=scouting.clubPrice(base);
  assert.ok(scouting.clubPrice({...base,sellOn:25})<price);
  assert.ok(scouting.clubPrice({...base,installments:3})>price);
  assert.ok(scouting.clubPrice({...base,date:s.year+'-11-15'})<price);
  const a=deals.submitBid(s,p.id,seller,{stage:'club',terms:{...bid,fee:info.price,installments:1}}).season;
  const later={...a,currentDateIso:engine.addDaysIso(a.currentDateIso,4)};
  assert.ok(deals.submitBid(later,p.id,seller,{stage:'player',terms:info.terms}).error);
  assert.equal(later.budget,s.budget);
});

test('relatório libera proposta imediata sem e-mail ou pausa extra',()=>{
  const {priorityAlerts,newsAction}=require('../src/engine/news.ts');
  const s=fresh();
  const sc=scouting.buildScout('fast','Olheiro',10);
  assert.equal(sc.daysToScout,7);
  assert.ok([...s.hiredScouts,...s.availableScouts].every(q=>q.daysToScout>=7));
  const seller=other.id;
  const p=s.clubRosters[seller].find(q=>{
    const a=deals.negotiationProfile(s,q,seller);
    return !a.locked&&!a.clauseOnly&&a.interest>=35;
  });
  s.scoutReports[p.id]={playerId:p.id,scoutId:sc.id,scoutName:sc.name,scoutLevel:10,
    completed:false,daysLeft:sc.daysToScout,estPotMin:75,estPotMax:85,knownOvr:p.ovr,knownValue:5};
  const send=(state,stage,terms)=>deals.submitBid(state,p.id,seller,{stage,terms});
  assert.ok(send(s,'club',{mode:'buy',fee:20,installments:1,sellOn:0}).error);
  let cur=s;
  for(let step=0;step<10&&!cur.scoutReports[p.id].completed;step++){
    cur=engine.simulateOneCalendarStep(cur,'2028-01-01',resolveLineup(cur)).nextSeason;
  }
  assert.equal(cur.currentDateIso,engine.addDaysIso(s.currentDateIso,7));
  const report=cur.newsFeed.find(n=>n.scoutPlayerId===p.id);
  assert.match(report.body,/OVR .*Potencial/);
  assert.match(report.body,/Salário mensal/);
  assert.doesNotMatch(report.body,/disposto|aberto a negociar/);
  cur.budget=500;
  const terms={mode:'buy',fee:20,installments:1,sellOn:0};
  assert.equal(newsAction(report).tab,'relatorios');
  const step=state=>engine.simulateOneCalendarStep(JSON.parse(JSON.stringify(state)),'2028-01-01',resolveLineup(state)).nextSeason;
  const live=send(cur,'club',{...terms,mode:'clause'}).season;
  assert.equal(live.negotiations[p.id].stage,'player');
  assert.equal(live.currentDateIso,cur.currentDateIso);
  assert.equal(live.newsFeed,cur.newsFeed);
  assert.ok(send(live,'confirm').error);
  const end=step(live);
  assert.equal(end.newsFeed.filter(n=>n.negotiationId===p.id).length,0);
  assert.equal(priorityAlerts(end,live).filter(a=>a.kind==='reply').length,0);
});

test('no fechamento da janela, recusa, multa e contrato podem ocorrer no mesmo dia',()=>{
  const {s,p,seller,bid,info}=negotiationFixture();
  const date=s.year+'-03-03';
  const last={...s,currentDateIso:date};
  const send=(state,stage,terms)=>deals.submitBid(state,p.id,seller,{stage,terms});
  const refused=send(last,'club',{...bid,fee:.1}).season;
  assert.equal(refused.negotiations[p.id].stage,'club');
  assert.equal(refused.negotiations[p.id].patience,55);
  const approved=send(refused,'club',{...bid,mode:'clause'}).season;
  const ready=send(approved,'player',{...info.terms,salary:info.terms.salary*2}).season;
  assert.equal(ready.negotiations[p.id].stage,'confirm');
  assert.equal(ready.budget,s.budget);
  assert.equal(ready.newsFeed,s.newsFeed);
  const signed=send(ready,'confirm');
  assert.ok(signed.done);
  assert.equal(signed.season.currentDateIso,date);
  assert.ok(send({...last,currentDateIso:s.year+'-03-04'},'club',bid).error);
});

test('proposta já enviada em save antigo mantém o prazo e valida o vendedor',()=>{
  const {s,p,seller,bid}=negotiationFixture();
  const pending={...s,negotiations:{[p.id]:{seller,stage:'waiting',pending:bid,patience:100,playerName:p.name,
    until:engine.addDaysIso(s.currentDateIso,1)}}};
  const restored=tomorrow(JSON.parse(JSON.stringify(pending)));
  assert.equal(restored.negotiations[p.id].stage,'player');
  assert.equal(restored.newsFeed.filter(n=>n.negotiationId===p.id).length,1);
  pending.clubRosters[seller]=pending.clubRosters[seller].filter(q=>q.id!==p.id);
  const answer=tomorrow(pending);
  assert.equal(answer.negotiations[p.id].stage,'closed');
  assert.match(answer.newsFeed.find(n=>n.negotiationId===p.id).body,/disponível/);
  assert.ok(deals.submitBid(answer,p.id,seller,{stage:'confirm'}).error);
  assert.equal(answer.budget,s.budget);
});

const staff=require('../src/engine/scouting.ts');
const search=require('../src/engine/marketSearch.ts');

test('olheiros do mesmo nível trabalham separados e demitir só cancela tarefas pendentes do escolhido',()=>{
  const s=fresh();
  s.budget=200;
  const first=s.availableScouts.find(sc=>sc.level===10);
  const one=staff.hireScout(s,first.id);
  const second=one.availableScouts.find(sc=>sc.level===10);
  assert.notEqual(second.id,first.id);
  assert.notEqual(second.name,first.name);
  const both=staff.hireScout(one,second.id);
  assert.equal(both.budget,200-first.hireCost-second.hireCost);
  assert.equal(both.hiredScouts.filter(sc=>sc.level===10).length,2);
  assert.equal(staff.hireScout(both,first.id),both);
  const reports={a:{scoutId:first.id,completed:false},b:{scoutId:second.id,completed:false},c:{scoutId:first.id,completed:true}};
  const tasks={...both,scoutReports:reports,scoutAssignments:Object.values(reports)};
  const after=staff.dismissScout(tasks,first.id);
  assert.deepEqual(Object.keys(after.scoutReports),['b','c']);
  assert.equal(after.scoutAssignments.length,2);
  assert.ok(after.availableScouts.some(sc=>sc.id===first.id));
  assert.equal(after.budget,both.budget);
  assert.equal(after.hiredScouts.filter(sc=>sc.level===10).length,1);
  assert.equal(staff.dismissScout(after,first.id),after);
  assert.equal(new Set([...after.hiredScouts,...after.availableScouts].map(sc=>sc.id)).size,after.hiredScouts.length+after.availableScouts.length);
});

test('vencimento anual após entrega, com lista de interesses independente e virada de temporada',()=>{
  const s=fresh();
  const p=s.clubRosters[other.id].find(q=>q.age<30&&q.ovr<=85);
  const job={scoutName:'Teste',scoutLevel:3,scoutId:'test',daysLeft:1,completed:false};
  s.scoutReports[p.id]={...job,playerId:p.id,estPotMin:70,estPotMax:85};
  s.scoutAssignments=[{...job,id:'missao',criteria:{sector:'TODOS'},foundPlayers:[]}];
  const received=tomorrow(staff.toggleInterest(s,p.id));
  const report=received.scoutReports[p.id];
  assert.equal(report.completedOn,received.currentDateIso);
  assert.equal(report.expiresOn,'2028-01-07');
  assert.equal(received.scoutAssignments[0].expiresOn,report.expiresOn);
  for(const f of received.scoutAssignments[0].foundPlayers)assert.equal(received.scoutReports[f.playerId].expiresOn,report.expiresOn);
  const next=engine.startNextSeason(JSON.parse(JSON.stringify(received)));
  assert.ok(next.interestIds.includes(p.id));
  const before=engine.ensureSeasonExtras({...next,currentDateIso:'2028-01-06'});
  assert.equal(before.scoutReports[p.id].completed,true);
  const expired=tomorrow(before);
  assert.equal(expired.scoutReports[p.id],undefined);
  assert.equal(scouting.isPlayerScouted(p,expired.scoutReports),false);
  assert.ok(expired.interestIds.includes(p.id));
  assert.ok(deals.submitBid(expired,p.id,other.id,{stage:'club',terms:{mode:'buy',fee:1,installments:1,sellOn:0}}).error);
  assert.deepEqual(staff.toggleInterest(expired,p.id).interestIds,[]);
  assert.equal(staff.reportDates('2028-02-29').expiresOn,'2029-02-28');
});

test('migração recupera datas do histórico, preserva relatórios sem notícia e repõe níveis em falta',()=>{
  const s=fresh();
  delete s.interestIds;
  s.availableScouts=[];
  s.scoutReports={known:{completed:true},unknown:{completed:true}};
  s.newsFeed=[{scoutPlayerId:'known',date:'2026-08-20'}];
  const next=engine.ensureSeasonExtras(s);
  assert.equal(next.scoutReports.known.expiresOn,'2027-08-20');
  assert.equal(next.scoutReports.unknown.completedOn,s.currentDateIso);
  assert.deepEqual(next.interestIds,[]);
  assert.equal(next.availableScouts.length,9);
  assert.equal(engine.ensureSeasonExtras(next),next);
});

test('busca completa respeita dados ocultos, divisão, posição secundária, acentos e interesses',()=>{
  const s=fresh();
  const top=s.standings.map(r=>r.clubId);
  const full=search.marketIndex(s.clubRosters,s.freeAgents,top,id,s.scoutReports);
  const rows=search.filterMarket(full,'buscar',search.defaults,new Set(),s.currentDateIso,s.budget);
  assert.ok(rows.length>1000);
  assert.ok(!rows.some(r=>r.clubId===id));
  const p={...s.clubRosters[other.id][0],name:'Luís Téste',age:22,position:'MC',positions:['MC','VOL'],ovr:77};
  p.contract={...p.contract,monthly:90000,expires:'2027-05-01'};
  const roster={[other.id]:[p]};
  const query=(reports,fields,tab='buscar')=>search.filterMarket(search.marketIndex(roster,[],top,id,reports),tab,
    {...search.defaults,...fields},new Set([p.id]),s.currentDateIso,s.budget).length;
  const known={[p.id]:{completed:true,estPotMax:84}};
  const fields={query:'luis teste',position:'VOL',minAge:'20',maxAge:'24',division:'Série A'};
  assert.equal(query({},fields),1);
  assert.equal(query({}, {...fields,division:'Série B'}),0);
  for(const filter of [{ovr:'75'},{salary:'90'},{potential:'83'},{value:'150'},{months:'6 meses'}]){
    assert.equal(query({},filter),0);
    assert.equal(query(known,filter),1);
  }
  assert.equal(query(known,{salary:'80'}),0);
  assert.equal(query({}, {group:'Interesses'},'relatorios'),1);
  assert.equal(query({}, {},'relatorios'),0);
  assert.equal(query(known,{},'relatorios'),1);
});

test('save com sondagem pendente ou respondida permite negociar imediatamente',()=>{
  const {s,p,seller,bid}=negotiationFixture();
  for(const stage of ['inquiry','club']){
    const saved={...s,negotiations:{[p.id]:{seller,stage,patience:100,until:engine.addDaysIso(s.currentDateIso,1)}}};
    const restored=engine.ensureSeasonExtras(JSON.parse(JSON.stringify(saved)));
    assert.equal(restored.negotiations[p.id],undefined);
    const live=deals.submitBid(restored,p.id,seller,{stage:'club',terms:{...bid,mode:'clause'}});
    assert.equal(live.season.negotiations[p.id].stage,'player');
    assert.equal(live.season.currentDateIso,s.currentDateIso);
    assert.equal(tomorrow(restored).newsFeed.some(n=>n.negotiationId===p.id),false);
  }
});

const races=require('../src/engine/competition.ts');
const ledger=require('../src/engine/marketLedger.ts');

function disputed(){
  const s=fresh();
  s.budget=500;
  s.wages.limits[s.userTeamId]=1e9;
  for(const [seller,ps] of Object.entries(s.clubRosters)){
    if(seller===s.userTeamId)continue;
    for(const p of ps){
      const race=races.findCompetition(s,p,seller);
      if(race?.bids.length!==2)continue;
      const info=deals.negotiationProfile(s,p,seller);
      if(info.interest<60||!races.rivalResponse({...s,competitions:{[p.id]:race}},p,info.terms,100,info))continue;
      s.scoutReports[p.id]={completed:true,playerId:p.id};
      s.interestIds=[p.id];
      const send=(state,stage,terms)=>deals.submitBid(state,p.id,seller,{stage,terms});
      const open=send(s,'club',{mode:'clause',fee:1,sellOn:0,installments:1}).season;
      return {s,p,seller,race,info,send,open};
    }
  }
  assert.fail('Nenhuma disputa encontrada');
}

test('mercado permite ofertas sem concorrentes, reserva entrada, luvas e folha e libera ao desistir',()=>{
  const {s,p,seller,info,bid}=negotiationFixture();
  const submit=(state,stage,terms)=>deals.submitBid(state,p.id,seller,{stage,terms});
  const open=submit(s,'club',{...bid,mode:'clause'}).season;
  assert.equal(open.competitions?.[p.id],undefined);
  assert.equal(ledger.commitments(open).cash,p.contract.clause);
  const terms={...info.terms,salary:info.terms.salary*2};
  const next=JSON.parse(JSON.stringify(submit(open,'player',terms).season));
  const held=ledger.commitments(next);
  assert.equal(held.wages,terms.salary);
  assert.equal(held.cash,Math.round((p.contract.clause*1e6+terms.bonus))/1e6);
  assert.equal(next.budget,s.budget);
  const q=s.clubRosters[seller].find(q=>q.id!==p.id&&!deals.negotiationProfile(s,q,seller).locked);
  assert.match(deals.submitBid({...next,budget:held.cash},q.id,seller,{stage:'club',terms:{...bid,mode:'clause'}}).error,/Caixa/);
  const gone=ledger.withdraw(next,p.id);
  assert.equal(gone.proposalHistory[0].action,'Desistência');
  assert.equal(ledger.commitments(gone).available,s.budget);
  assert.equal(ledger.commitments(gone).wages,0);
  assert.ok(submit(gone,'confirm').error);
  const signed=submit(next,'confirm').season;
  assert.equal(signed.budget,held.available);
  assert.equal(ledger.commitments(signed).cash,0);
  assert.equal(signed.proposalHistory[0].action,'Assinatura');
});

test('disputa estável, sem leilão obrigatório e com contraproposta do atleta',()=>{
  const {s,p,seller,race,info,send,open}=disputed();
  assert.deepEqual(open.competitions[p.id],race);
  assert.equal(races.findCompetition({...s,aiBudgets:{}},p,seller),undefined);
  assert.equal(new Set(race.bids.map(b=>b.buyer)).size,2);
  const counter=send(open,'player',info.terms).season;
  const talk=counter.negotiations[p.id];
  assert.equal(talk.stage,'player');
  assert.ok(talk.counter.salary>info.terms.salary);
  assert.doesNotMatch(talk.message,/R\$/);
  const agreed=send(counter,'player',talk.counter).season;
  assert.equal(agreed.negotiations[p.id].stage,'confirm');
  const won=send(agreed,'confirm').season;
  assert.equal(won.competitions[p.id],undefined);
  assert.ok(won.clubRosters[s.userTeamId].some(q=>q.id===p.id));
  assert.equal(won.newsFeed.filter(n=>n.watchId===p.id&&!n.read).length,0);
});

test('calendário respeita o prazo inclusive e efetiva uma única compra rival',()=>{
  const {priorityAlerts}=require('../src/engine/news.ts');
  const {s,p,seller,race,open}=disputed();
  assert.equal(priorityAlerts(open,s).filter(a=>a.kind==='watch').length,1);
  let state=JSON.parse(JSON.stringify(open));
  while(state.currentDateIso<race.until)state=tomorrow(state);
  assert.ok(state.competitions[p.id]);
  const best=races.preferredRival(state,p);
  const next=tomorrow(state);
  assert.equal(next.negotiations[p.id],undefined);
  assert.equal(next.competitions[p.id],undefined);
  assert.equal(ledger.commitments(next).cash,0);
  assert.equal(next.budget,s.budget);
  assert.ok(next.clubRosters[best.buyer].some(q=>q.id===p.id&&q.contract.clubId===best.buyer));
  assert.equal(next.clubRosters[seller].some(q=>q.id===p.id),false);
  assert.equal(next.transfers.filter(t=>t.playerId===p.id).length,1);
  assert.equal(priorityAlerts(next,state).filter(a=>a.kind==='watch').length,1);
  assert.equal(next.proposalHistory[0].action,'Disputa encerrada');
});

test('lista de interesses gera alerta sem proposta do usuário e o prazo respeita o fim da janela',()=>{
  const {s,p}=disputed();
  let state=s;
  for(let i=0;i<7&&!state.competitions?.[p.id];i++){
    state=races.advanceCompetitions({...state,currentDateIso:engine.addDaysIso(s.currentDateIso,i)});
  }
  assert.ok(state.competitions[p.id]);
  assert.equal(state.negotiations?.[p.id],undefined);
  assert.equal(races.deadline('2027-03-02'),'2027-03-03');
  assert.equal(races.deadline('2027-09-02'),'2027-09-02');
  assert.equal(races.deadline('2027-09-02',true),'2027-09-05');
});

const sales=require('../src/engine/sales.ts');
function saleFixture(){
 const s=engine.createSeason('athletic-club');
 const seller=s.userTeamId;
 for(const p of s.clubRosters[seller]){
   if(p.isGoalkeeper)continue;
   const buyers=Object.keys(s.clubRosters).filter(b=>b!==seller&&s.clubRosters[b].length<36&&sales.saleInterest(s,p,b).interest>=55);
   if(buyers.length<3)continue;
   p.contract.clause=100;
   const offers=buyers.slice(0,2).map((b,i)=>{
    s.aiBudgets[b]=200;
    s.wages.limits[b]=1e9;
    return {id:'offer-'+i,round:1,playerId:p.id,playerName:p.name,playerPos:p.position,playerOvr:p.ovr,
      amount:10+i,installments:2,sellOn:10,fromClubId:b,fromClubName:engine.getTeamById(b).name,ceiling:12};
   });
   s.incomingOffers=offers;
   return {s,seller,p,offers,buyers};
 }
 assert.fail('Faltam compradores');
}

test('venda só é efetivada após o acordo pessoal, inclusive após recarregar com dois clubes',()=>{
 const {s,seller,p,offers,buyers}=saleFixture();
 p.sellOn={clubId:buyers[2],percent:20};
 const a=sales.respondSale(s,offers[0].id,'accept');
 assert.equal(a.budget,s.budget);
 assert.equal(a.aiBudgets[buyers[0]],200);
 assert.ok(a.clubRosters[seller].some(q=>q.id===p.id));
 assert.equal(sales.respondSale(a,offers[0].id,'reject'),a);
 assert.equal(sales.setSalePolicy(a,p.id,'block'),a);
 const b=JSON.parse(JSON.stringify(sales.respondSale(a,offers[1].id,'accept')));
 assert.equal(b.incomingOffers[0].decisionOn,b.incomingOffers[1].decisionOn);
 assert.ok(b.incomingOffers[0].decisionOn>s.currentDateIso);
 assert.ok(b.incomingOffers[0].decisionOn<=engine.addDaysIso(s.currentDateIso,3));
 const [first,second]=b.incomingOffers;
 first.terms.salary*=4;
 second.terms.salary=Math.round(second.terms.salary*1.3);
 let next=b;
 while(next.currentDateIso<first.decisionOn)next=tomorrow(next);
 assert.equal(next.transfers[0].buyerId,buyers[0]);
 assert.equal(next.clubRosters[buyers[0]].find(q=>q.id===p.id).sellOn.percent,10);
 assert.equal(next.clubRosters[seller].some(q=>q.id===p.id),false);
 assert.equal(Object.values(next.clubRosters).flat().filter(q=>q.id===p.id).length,1);
 assert.equal(next.budget,Math.round((s.budget+4)*1e6)/1e6);
 assert.equal(next.installments.at(-1).amountPerInstallment,4);
 assert.equal(next.aiBudgets[buyers[2]],Math.round((s.aiBudgets[buyers[2]]+2)*1e6)/1e6);
 assert.equal(next.aiBudgets[buyers[1]],200);
 assert.equal(next.incomingOffers.length,0);
 assert.equal(sales.advanceSales(next),next);
 assert.ok(next.newsFeed.some(n=>n.marketTab==='historico'&&n.watchId===p.id));
});

test('negociação de venda aceita condições livres e encerra exigências repetidas',()=>{
 const {s,offers}=saleFixture();
 const accepted=sales.respondSale(s,offers[0].id,{amount:10.3,installments:3,sellOn:5});
 const deal=accepted.incomingOffers[0];
 assert.ok(deal.decisionOn);
 assert.deepEqual([deal.amount,deal.installments,deal.sellOn],[10.3,3,5]);
 const request={amount:60,installments:1,sellOn:20};
 const reply=sales.respondSale(s,offers[0].id,request);
 assert.ok(reply.incomingOffers[0].patience<100);
 assert.ok(reply.incomingOffers[0].countered);
 const end=sales.respondSale(reply,offers[0].id,request);
 assert.deepEqual(end.incomingOffers.map(o=>o.id),[offers[1].id]);
 assert.equal(end.budget,s.budget);
 assert.equal(end.transfers.length,0);
 assert.ok(end.proposalHistory.some(h=>h.club?.sellOn===20));
});

test('multa não permite recusa do clube e o atleta pode rejeitar sem alteração do caixa',()=>{
 const {s,offers,p,seller}=saleFixture();
 p.contract.clause=10;
 s.incomingOffers=[offers[0]];
 const next=sales.respondSale(s,offers[0].id,'reject');
 const offer=next.incomingOffers[0];
 assert.ok(offer.clause&&offer.decisionOn);
 assert.equal(offer.installments,1);
 offer.terms.salary=1;
 const after=sales.advanceSales({...next,currentDateIso:offer.decisionOn});
 assert.equal(after.budget,s.budget);
 assert.equal(after.incomingOffers.length,0);
 assert.equal(after.clubRosters[seller].find(q=>q.id===p.id),p);
 assert.match(after.newsFeed[0].body,/recusou/);
});

test('bloqueio, preço pedido e oferta baixa sem punição',()=>{
 const {s,p,seller,offers}=saleFixture();
 const listed=sales.setSalePolicy(s,p.id,'list',17.5);
 assert.equal(listed.clubRosters[seller].find(q=>q.id===p.id).contract.askingPrice,17.5);
 assert.ok(listed.transferListedIds.includes(p.id));
 const blocked=sales.setSalePolicy(listed,p.id,'block');
 assert.equal(blocked.incomingOffers.length,0);
 assert.ok(blocked.clubRosters[seller].find(q=>q.id===p.id).contract.blocked);
 assert.ok(!blocked.transferListedIds.includes(p.id));
 const low=sales.respondSale({...s,incomingOffers:[{...offers[0],amount:.01}]},offers[0].id,'reject');
 assert.equal(low.clubRosters[seller].find(q=>q.id===p.id).contract.happiness,p.contract.happiness);
});

test('prazo acelerado, falta de orçamento e opção alternativa do comprador',()=>{
 const {s,offers,buyers,p}=saleFixture();
 s.incomingOffers=[offers[0]];
 const last=sales.respondSale({...s,currentDateIso:s.year+'-03-03'},offers[0].id,'accept');
 assert.equal(last.incomingOffers.length,0);
 const broke=sales.respondSale({...s,aiBudgets:{...s.aiBudgets,[buyers[0]]:0}},offers[0].id,'accept');
 assert.equal(broke.incomingOffers.length,0);
 assert.equal(broke.budget,s.budget);
 const talk=sales.respondSale(s,offers[0].id,'accept');
 const team=talk.clubRosters[buyers[0]];
 const other=team.find(q=>q.position!==p.position);
 const after=sales.advanceSales({...talk,currentDateIso:talk.incomingOffers[0].decisionOn,
   clubRosters:{...talk.clubRosters,[buyers[0]]:team.map(q=>q===other?{...q,position:p.position,ovr:99}:q)}});
 assert.equal(after.incomingOffers.length,0);
 assert.equal(after.transfers.length,0);
 assert.match(after.newsFeed[0].body,/outra opção/);
});

test('último dia da janela permite autorizar dois compradores antes da decisão',()=>{
 const {s,p,offers}=saleFixture();
 s.currentDateIso=s.year+'-09-02';
 const first=sales.respondSale(s,offers[0].id,'accept');
 assert.equal(first.incomingOffers[0].decisionOn,s.currentDateIso);
 assert.equal(first.transfers.length,0);
 first.incomingOffers[0].terms.salary*=4;
 const end=sales.respondSale(first,offers[1].id,'accept');
 assert.equal(end.incomingOffers.length,0);
 assert.equal(end.transfers.filter(t=>t.playerId===p.id).length,1);
 assert.equal(end.transfers[0].buyerId,offers[0].fromClubId);
});

test('revenda por outro clube paga a porcentagem uma única vez',()=>{
 const {p,open,seller,race}=disputed();
 p.sellOn={clubId:open.userTeamId,percent:15};
 const buyer=races.preferredRival(open,p);
 const end=races.settleRace(open,p.id,race);
 const repasse=Math.round(buyer.fee*.15*1e6)/1e6;
 assert.equal(end.budget,Math.round((open.budget+repasse)*1e6)/1e6);
 assert.equal(end.aiBudgets[seller],Math.round((open.aiBudgets[seller]+buyer.fee-repasse)*1e6)/1e6);
 assert.equal(end.clubRosters[buyer.buyer].find(q=>q.id===p.id).sellOn,undefined);
 assert.equal(races.advanceCompetitions(end).budget,end.budget);
});

test('pedidos de saída dependem da oportunidade e dificultam a renovação',()=>{
 const {s,p,seller,offers}=saleFixture();
 const offer=offers[0];
 p.contract.interest=10;
 p.contract.happiness=30;
 p.contract.upsetUntil=engine.addDaysIso(s.currentDateIso,10);
 const original=contracts.renewalOutlook(p,s.currentDateIso).willingness;
 let upset;
 for(let i=0;i<20&&!upset;i++){
   const o={...offer,id:'neg-'+i,amount:95};
   const result=sales.respondSale({...s,incomingOffers:[o]},o.id,'reject');
   const q=result.clubRosters[seller].find(q=>q.id===p.id);
   if(q.contract.requestedMove)upset=q;
 }
 assert.ok(upset);
 assert.ok(contracts.renewalOutlook(upset,s.currentDateIso).willingness<original);
});

const loanEngine=require('../src/engine/loans.ts');
const ledgerLoans=require('../src/engine/loanLedger.ts');
function loanFixture(kind='simple'){
 const s=fresh(),a=other.id,b=id,c=engine.SERIE_A_TEAMS[2].id;
 const p=s.clubRosters[a].find(q=>q.age<=26&&!q.isGoalkeeper);
 p.contract={...p.contract,expires:(s.year+2)+'-12-31',monthly:100000};
 s.wages.limits[b]=s.wages.limits[c]=1e9;
 s.budget=500;
 const terms={...loanEngine.defaultLoan(s,p,a),kind,price:4,share:60,role:'Essencial',preventParent:true};
 const personal={...loanEngine.loanInterest(s,p,a,b,terms).info.terms,salary:1000000};
 const deal=loanEngine.closeLoanDeal(s,p,a,b,terms,personal);
 assert.equal(deal.error,undefined);
 return {s:deal.season,a,b,c,p,terms,personal};
}
test('cessão ativa bloqueia novo empréstimo, mas o mesmo destino pode contratar após o retorno',()=>{
 const {s,a,b,c,p,terms}=loanFixture();
 assert.equal(loanEngine.listLoan(s,p.id,terms),s);
 assert.ok(loanEngine.closeLoanDeal(s,p,b,c,terms).error);
 assert.equal(loanEngine.closeLoanDeal(s,p,b,c,terms).season,s);
 const done=loanEngine.earlyReturn(s,s.activeLoans[0].id);
 const again=loanEngine.closeLoanDeal(done,done.clubRosters[a].find(q=>q.id===p.id),a,b,terms);
 assert.equal(again.error,undefined);
 assert.equal(again.season.activeLoans.length,1);
 assert.equal(again.season.clubRosters[b].find(q=>q.id===p.id).contract.clubId,a);
});
test('compra por opção requer acordo pessoal, obrigação reserva recursos e é liquidada uma vez',()=>{
 for(const kind of ['option','mandatory']){
 const {s,b,p,personal,terms}=loanFixture(kind);
 const cost=terms.price+personal.bonus/1e6;
 const l=s.activeLoans[0];
 assert.equal(ledgerLoans.futureCash(s,b),kind==='option'?0:cost);
 if(kind==='option')assert.ok(loanEngine.loanPurchase(s,l.id,{...personal,salary:1}).error);
 else assert.equal(loanEngine.earlyReturn(s,l.id),s);
 const x=kind==='option'?loanEngine.loanPurchase(s,l.id,personal).season:loanEngine.settleLoans(s,terms.end);
 assert.equal(x.activeLoans.length,0);
 assert.equal(x.clubRosters[b].find(q=>q.id===p.id).contract.clubId,b);
 assert.equal(x.budget,500-cost);
 assert.equal(loanEngine.settleLoans(x,terms.end).budget,x.budget);
 }
});
test('utilização desconsidera suspensão, lesão e impedimento e usa a saída na substituição',()=>{
 const {s,a,b,c,p}=loanFixture();
 const list=s.activeLoans.slice();
 const game={participants:{home:[p]},events:[{type:'substitution',outgoingId:p.id,minute:63}],score:{home:1,away:0}};
 loanEngine.trackLoans(s,list,game,b,a);
 loanEngine.trackLoans({...s,userSuspendedIds:[p.id]},list,game,b,c);
 loanEngine.trackLoans({...s,userInjuries:{[p.id]:{}}},list,game,b,c);
 loanEngine.trackLoans(s,list,game,b,c);
 assert.equal(list[0].available,90);assert.equal(list[0].minutes,63);
 assert.equal(loanEngine.usage(list[0]),70);
 assert.equal(ledgerLoans.eligible(s.clubRosters[b],a).some(q=>q.id===p.id),false);
});
test('acordo longo atravessa a virada e permite retorno por descumprimento',()=>{
 const {s,a,b,p}=loanFixture();
 const l=s.activeLoans[0];
 l.terms.end=(s.year+1)+'-12-31';
 const next=engine.startNextSeason(s);
 assert.equal(next.activeLoans[0].id,l.id);
 assert.equal(next.clubRosters[b].find(q=>q.id===p.id).contract.clubId,a);
 const owner={...next,userTeamId:a,activeLoans:[{...l,minutes:0,available:900}]};
 const x=loanEngine.earlyReturn(owner,l.id);
 assert.equal(x.budget,owner.budget);
 assert.ok(x.clubRosters[a].some(q=>q.id===p.id));
});

test('contraproposta ao vivo, reservas e limites de empréstimos',()=>{
 const {s,a,b,c,p}=loanFixture();
 const from=c,to=b;
 const q=s.clubRosters[from].find(r=>!r.isGoalkeeper&&r.contract.expires>=s.year+'-12-31');
 const t={...loanEngine.defaultLoan(s,q,from),share:0,role:'Reserva'};
 const response=loanEngine.loanReply(s,q,from,to,t);
 assert.ok(!response.accepted&&response.counter.share>0);
 assert.ok(loanEngine.loanReply(s,q,from,to,response.counter).accepted);
 assert.ok(loanEngine.loanCheck(s,q,from,to,{...t,share:105}));
 const links=(n,source,target)=>Array.from({length:n},(_,i)=>({playerId:'test-'+i,fromClubId:source||a+i,toClubId:target||b+i}));
 assert.match(loanEngine.loanLimits({...s,activeLoans:links(2,c,b)},c,b,q),/dois/);
 assert.match(loanEngine.loanLimits({...s,activeLoans:links(6,null,b)},c,b,q),/Limite/);
 assert.match(loanEngine.loanLimits({...s,activeLoans:links(8,c,null)},c,b,q),/Limite/);
 assert.equal(loanEngine.listLoan(s,p.id,t),s);
});
test('alerta de opção perto do fim abre a aba certa e não se repete ao recarregar',()=>{
 const {s}=loanFixture('option');
 const item=s.activeLoans[0];
 const next=loanEngine.loanStep({...s,currentDateIso:s.year+'-12-12'});
 const news=require('../src/engine/news.ts');
 const alert=next.newsFeed.find(n=>n.watchId===item.id);
 assert.equal(news.newsAction(alert).tab,'emprestimos');
 assert.ok(news.priorityAlerts(next).some(a=>a.newsId===alert.id));
 const saved=JSON.parse(JSON.stringify(next));
 const day=loanEngine.loanStep({...saved,currentDateIso:s.year+'-12-13'});
 assert.equal(day.newsFeed.filter(n=>n.watchId===item.id).length,1);
});
test('retorno antecipado permite negociar compensação e confere caixa antes de movimentar o jogador',()=>{
 const {s,a,p}=loanFixture();
 const l=s.activeLoans[0],cost=loanEngine.returnTerms(s,l).cost;
 assert.ok(cost>0);
 assert.equal(loanEngine.earlyReturn(s,l.id,0),s);
 assert.equal(loanEngine.earlyReturn(s,l.id,s.budget+1),s);
 const next=loanEngine.earlyReturn(s,l.id,cost);
 assert.equal(next.budget,s.budget-cost);
 assert.ok(next.clubRosters[a].some(q=>q.id===p.id));
});

const exchanges=require('../src/engine/exchanges.ts');
function exchangeFixture(){
 const f=negotiationFixture();
 const {s,p,seller}=f;
 s.wages.limits[seller]=1e9;
 const eligible=s.clubRosters[id].filter(q=>!q.isGoalkeeper&&!exchanges.checkExchange(s,p,seller,[q.id],0).error);
 assert.ok(eligible.length>=2);
 const send=(state,stage,terms)=>deals.submitBid(state,p.id,seller,{stage,terms});
 return {...f,eligible,send};
}
test('compra com dois atletas reserva os jogadores, sobrevive ao save e só movimenta o dinheiro combinado',()=>{
 const {s,p,seller,info,bid,eligible,send}=exchangeFixture();
 const q=eligible.slice(0,2),ids=q.map(a=>a.id);
 s.transferListedIds=ids;
 const accepted=send(s,'club',{...bid,exchangeIds:ids});
 assert.equal(accepted.error,undefined);
 const a=accepted.season;
 assert.equal(a.negotiations[p.id].stage,'player');
 assert.equal(ledger.commitments(a).cash,deals.payment(bid).now);
 assert.equal(loanEngine.listLoan(a,ids[0]),a);
 assert.equal(ledger.inExchange(ledger.withdraw(a,p.id),ids[0]),false);
 const terms={...info.terms,salary:info.terms.salary*2};
 const b=JSON.parse(JSON.stringify(send(a,'player',terms).season));
 const stale={...b,clubRosters:{...b.clubRosters,[id]:b.clubRosters[id].filter(r=>r.id!==ids[0])}};
 assert.equal(send(stale,'confirm').season,stale);
 const result=send(b,'confirm');
 assert.ok(result.done,result.error);
 const next=result.season;
 assert.equal(next.budget,ledger.commitments(b).available);
 assert.equal(next.installments.at(-1).amountPerInstallment,deals.payment(bid).later);
 assert.equal(next.clubRosters[id].find(r=>r.id===p.id).contract.clubId,id);
 for(const pid of ids){
 assert.equal(next.clubRosters[seller].find(r=>r.id===pid).contract.clubId,seller);
 assert.equal(Object.values(next.clubRosters).flat().filter(r=>r.id===pid).length,1);
 assert.ok(!next.transferListedIds.includes(pid));
 assert.ok(s.clubRosters[id].some(r=>r.id===pid));
 }
 assert.ok(send(next,'confirm').error);
});
test('troca recusa atleta cedido, repetido, em outra negociação, multa e empréstimo',()=>{
 const {s,bid,eligible,send}=exchangeFixture();
 const pid=eligible[0].id;
 const t={...bid,exchangeIds:[pid]};
 for(const mode of ['clause','loan'])assert.ok(send(s,'club',{...t,mode}).error);
 assert.ok(send(s,'club',{...t,exchangeIds:[pid,pid]}).error);
 assert.ok(send({...s,activeLoans:[{playerId:pid}]},'club',t).error);
 assert.ok(send({...s,incomingOffers:[{playerId:pid}]},'club',t).error);
 assert.ok(send({...s,negotiations:{other:{stage:'player',until:s.currentDateIso,club:t}}},'club',t).error);
});
test('troca pura pode ser aceita sem criar parcelas e o crédito é calculado pelo vendedor',()=>{
 const {s,p,seller,bid,eligible,send}=exchangeFixture();
 const ids=eligible.slice(0,2).map(q=>q.id);
 const answer=send(s,'club',{...bid,fee:0,exchangeIds:ids,exchanges:[{credit:99999}]});
 const club=answer.season.negotiations[p.id].club;
 assert.ok(club,answer.season.negotiations[p.id].message);
 assert.equal(club.installments,1);
 assert.equal(ledger.commitments(answer.season).cash,0);
 assert.equal(club.exchanges[0].credit,exchanges.exchangeValue(s,p,seller,eligible[0]));
});

test('empréstimo encerrado em junho permite nova cessão ao mesmo clube na janela de julho',()=>{
 const {s,a,b,p,terms}=loanFixture();
 const loan=s.activeLoans[0];
 loan.terms={...terms,end:s.year+'-06-30'};
 const returned=loanEngine.settleLoans({...s,currentDateIso:loan.terms.end});
 const july={...returned,currentDateIso:s.year+'-07-14'};
 const result=loanEngine.closeLoanDeal(july,july.clubRosters[a].find(q=>q.id===p.id),a,b,terms);
 assert.equal(result.error,undefined);
 assert.notEqual(result.season.activeLoans[0].id,loan.id);
 assert.equal(result.season.loanHistory[0].id,loan.id);
});
test('contraproposta mantém o jogador e desconta seu crédito da quantia em dinheiro',()=>{
 const {s,p,seller,bid,eligible,send}=exchangeFixture();
 const player=eligible.at(-1);
 const credit=exchanges.exchangeValue(s,p,seller,player);
 const offer={...bid,installments:1,sellOn:0};
 const price=deals.negotiationProfile(s,p,seller).price;
 const attempt=send(s,'club',{...offer,fee:Math.max(0,price*.84-credit),exchangeIds:[player.id]});
 const counter=attempt.season.negotiations[p.id].clubCounter;
 assert.equal(counter.exchangeIds[0],player.id);
 assert.equal(counter.fee,Math.round((price-credit)*10)/10);
 const approved=send(attempt.season,'club',counter);
 assert.equal(approved.season.negotiations[p.id].stage,'player');
});

const aiTrades = require('../src/engine/aiExchanges.ts');
function mixedOffer() {
 const {s,seller,p,buyers,offers}=saleFixture();
 s.wages.limits[seller]=1e9;
 const buyer=buyers[0];
 const q=s.clubRosters[buyer].find(q=>deals.negotiationProfile(s,q,buyer,seller).interest>=45);
 assert.ok(q);
 const info=deals.negotiationProfile(s,q,buyer,seller);
 const x={id:q.id,name:q.name,credit:2,terms:{...info.terms,bonus:100000,salary:info.terms.salary*2}};
 const o={...offers[0],amount:8,exchanges:[x]};
 s.incomingOffers=[o];
 return {s,seller,buyer,p,q,x,o};
}
test('venda com troca só transfere após o acordo, desconta luvas uma vez e parcela apenas o dinheiro',()=>{
 const {s,seller,buyer,p,q,x,o}=mixedOffer();
 const next=sales.respondSale(s,o.id,'accept');
 assert.equal(s.budget,next.budget);
 assert.equal(ledger.offeredInTrade(next,q.id),true);
 assert.ok(deals.submitBid(next,q.id,buyer,{stage:'club',terms:{mode:'clause'}}).error);
 assert.deepEqual(loanEngine.loanDates(next,q,buyer),[]);
 const saved=JSON.parse(JSON.stringify(next));
 const agreed=saved.incomingOffers[0];
 agreed.terms.salary*=3;
 saved.currentDateIso=agreed.decisionOn;
 const done=sales.advanceSales(saved);
 assert.equal(done.transfers.length,2);
 assert.equal(done.budget,Math.round((s.budget+3.9)*1e6)/1e6);
 assert.equal(done.installments.at(-1).amountPerInstallment,4);
 assert.equal(done.aiBudgets[buyer],Math.round((200-8-agreed.terms.bonus/1e6)*1e6)/1e6);
 const joined=done.clubRosters[seller].find(a=>a.id===q.id);
 assert.equal(joined.contract.clubId,seller);
 assert.equal(joined.contract.monthly,x.terms.salary);
 assert.equal(done.clubRosters[buyer].find(a=>a.id===p.id).contract.clubId,buyer);
 for(const pid of [p.id,q.id])assert.equal(Object.values(done.clubRosters).flat().filter(a=>a.id===pid).length,1);
 assert.equal(sales.advanceSales(done),done);
});
test('retirada de atleta na contraproposta libera a reserva e permite pedir o equivalente em dinheiro',()=>{
 const {s,q,o}=mixedOffer();
 const counter=sales.respondSale(s,o.id,{amount:10,installments:1,sellOn:0,keep:[]});
 assert.equal(counter.incomingOffers[0].amount,10);
 assert.equal(counter.incomingOffers[0].exchanges,undefined);
 assert.equal(ledger.offeredInTrade(counter,q.id),false);
 assert.ok(counter.incomingOffers[0].decisionOn);
 assert.equal(ledger.offeredInTrade(sales.respondSale(s,o.id,'reject'),q.id),false);
});
test('troca é cancelada integralmente se o jogador recusar, sumir ou a folha ficar sem espaço',()=>{
 for(const reason of ['folha','ausente','recusa']){
 const {s,buyer,seller,q,o,p}=mixedOffer();
 const next=sales.respondSale(s,o.id,'accept');
 const offer=next.incomingOffers[0];
 next.currentDateIso=offer.decisionOn;
 offer.terms.salary*=3;
 if(reason==='folha')next.wages.limits[seller]=0;
 if(reason==='ausente') next.clubRosters[buyer]=next.clubRosters[buyer].filter(a=>a.id!==q.id);
 if(reason==='recusa') offer.exchanges[0].terms.salary=1;
 const ended=sales.advanceSales(next);
 assert.equal(ended.incomingOffers.length,0);
 assert.equal(ended.transfers.length,0);
 assert.equal(ended.budget,s.budget);
 assert.equal(ended.aiBudgets[buyer],s.aiBudgets[buyer]);
 assert.ok(ended.clubRosters[seller].some(a=>a.id===p.id));
 }
});
test('IA fecha troca entre clubes, mantém o usuário de fora e protege atletas de propostas pendentes',t=>{
 const s=fresh();
 const market=require('../src/engine/transferMarketEngine.ts');
 let seed=318;
 t.mock.method(Math,'random',()=> (seed=seed*16807%2147483647)/2147483647);
 const options={userTeamId:id,round:1,allTeams:[...engine.SERIE_A_TEAMS,...engine.SERIE_B_TEAMS],budgets:s.aiBudgets,wageLimits:s.wages.limits,clubRosters:s.clubRosters,pendingOffers:[],exchange:aiTrades.aiExchangePlanner(s),date:s.currentDateIso};
 let result,main;
 for(let i=0;i<30&&!main;i++){
 result=market.simulateAiToAiTransfers(options);
 main=result.newTransfers.find(t=>t.exchangeNames?.length);
 }
 assert.ok(main);
 const other=result.newTransfers.find(t=>t.exchangeFor===main.playerName&&t.sellerId===main.buyerId&&t.buyerId===main.sellerId);
 assert.equal(other.fee,0);
 assert.ok(main.exchangeNames.includes(other.playerName));
 for(const move of [main,other]){
 assert.equal(result.nextRosters[move.buyerId].find(q=>q.id===move.playerId).contract.clubId,move.buyerId);
 assert.ok(!result.nextRosters[move.sellerId].some(q=>q.id===move.playerId));
 }
 assert.deepEqual(result.nextRosters[id],s.clubRosters[id]);
 assert.equal(result.budgets[id],s.aiBudgets[id]);
 const pendingOffers=[{fromClubId:other.sellerId,amount:1,exchanges:[{id:other.playerId}]}];
 for(let i=0;i<10;i++)assert.ok(!market.simulateAiToAiTransfers({...options,pendingOffers}).newTransfers.some(t=>t.playerId===other.playerId));
});

test('temporada europeia segue calendário real (ago-mai), Winterpause na Bundesliga e seasonLabel YYYY/YY',()=>{
  const world=require('../src/data/world.ts');
  const pl=engine.createSeason('arsenal',2027);
  assert.equal(pl.leagueName,'Premier League');
  assert.equal(pl.currentDateIso,'2027-08-11');
  assert.equal(engine.getRoundDateIso(1,2027,'Premier League'),'2027-08-15');
  assert.equal(engine.getRoundDateIso(38,2027,'Premier League'),'2028-05-22');
  assert.equal(world.seasonLabel(2027,'Premier League'),'2027/28');
  assert.equal(world.seasonLabel(2027,'Série A'),'2027');

  const buli=engine.createSeason('bayern-de-munique',2027);
  assert.equal(buli.leagueName,'Bundesliga');
  assert.equal(engine.getRoundDateIso(1,2027,'Bundesliga'),'2027-08-22');
  const r17=engine.getRoundDateIso(17,2027,'Bundesliga');
  const r18=engine.getRoundDateIso(18,2027,'Bundesliga');
  assert.ok(r17.startsWith('2027-12-'), `expected R17 in Dec, got ${r17}`);
  assert.ok(r18.startsWith('2028-01-'), `expected R18 in Jan after Winterpause, got ${r18}`);
  assert.ok(engine.diffDaysIso(r17,r18)>=18, 'Winterpause should span >= 18 days');
  assert.equal(engine.getRoundDateIso(34,2027,'Bundesliga'),'2028-05-15');
});

test('copas nacionais europeias (FA Cup, Copa del Rey, DFB-Pokal) são jogáveis pelo usuário',()=>{
  const pl=engine.createSeason('arsenal',2027);
  assert.equal(pl.cup.name,'FA Cup');
  assert.equal(pl.cup.userEliminated,false);
  assert.equal(pl.cup.stage,'Preliminar');

  const laLiga=engine.createSeason('barcelona',2027);
  assert.equal(laLiga.cup.name,'Copa del Rey');
  assert.equal(laLiga.cup.userEliminated,false);
  assert.ok(laLiga.cup.stageOrder.includes('Semifinal · ida'));
  assert.ok(laLiga.cup.stageOrder.includes('Semifinal · volta'));

  const buli=engine.createSeason('bayern-de-munique',2027);
  assert.equal(buli.cup.name,'DFB-Pokal');
  assert.equal(buli.cup.userEliminated,false);
  assert.equal(buli.cup.matches.filter(m=>m.stage==='Preliminar').length,2);
});

test('janelas de transferências reais no Brasil (CBF) e na Europa (UEFA)',()=>{
  const tm=require('../src/engine/transferMarketEngine.ts');
  // Brasil: 03/01-03/03 e 10/07-02/09
  assert.equal(tm.getTransferWindowStatus(1,2027,'2027-01-02','Série A').isOpen,false);
  assert.equal(tm.getTransferWindowStatus(1,2027,'2027-01-03','Série A').isOpen,true);
  assert.equal(tm.getTransferWindowStatus(5,2027,'2027-03-03','Série A').isOpen,true);
  assert.equal(tm.getTransferWindowStatus(5,2027,'2027-03-04','Série A').isOpen,false);
  assert.equal(tm.getTransferWindowStatus(18,2027,'2027-07-10','Série A').isOpen,true);
  assert.equal(tm.getTransferWindowStatus(24,2027,'2027-09-02','Série A').isOpen,true);
  assert.equal(tm.getTransferWindowStatus(24,2027,'2027-09-03','Série A').isOpen,false);
  // Europa: 01/01-31/01 e 15/06-31/08
  assert.equal(tm.getTransferWindowStatus(1,2027,'2027-08-31','Premier League').isOpen,true);
  assert.equal(tm.getTransferWindowStatus(2,2027,'2027-09-01','Premier League').isOpen,false);
  assert.equal(tm.getTransferWindowStatus(18,2027,'2028-01-15','Premier League').isOpen,true);
  assert.equal(tm.getTransferWindowStatus(20,2027,'2028-02-01','Premier League').isOpen,false);
  assert.equal(tm.getTransferWindowStatus(38,2027,'2028-06-15','La Liga').isOpen,true);
  assert.equal(races.deadline('2028-01-30',false,'Premier League'),'2028-01-31');
});

test('calendário avança continuamente dia a dia na virada de dezembro para janeiro sem travar',()=>{
  const s=engine.createSeason('flamengo',2027);
  let cur={...s,isFinished:true,pendingCupStage:null,currentRound:38,currentDateIso:'2027-12-29'};
  const dates=[];
  for(let i=0;i<10;i++){
    const step=engine.advanceOneDay(cur);
    cur=step.nextSeason;
    dates.push(cur.currentDateIso);
  }
  assert.equal(dates[0],'2027-12-30');
  assert.equal(dates[1],'2027-12-31');
  assert.equal(dates[2],'2028-01-01');
  assert.equal(dates[7],'2028-01-06');
  // Para exatamente no início da pré-temporada seguinte (2028-01-06)
  assert.equal(dates[9],'2028-01-06');
  const next=engine.startNextSeason(cur);
  assert.equal(next.currentDateIso,'2028-01-06');
});

test('ambientação europeia: clássicos, moedas regionais e portais europeus',()=>{
  const world=require('../src/data/world.ts');
  const news=require('../src/engine/news.ts');
  assert.equal(news.getDerbyName('barcelona','real-madrid'),'El Clásico');
  assert.equal(news.getDerbyName('bayern-de-munique','borussia-dortmund'),'Der Klassiker');
  assert.equal(news.getDerbyName('arsenal','tottenham'),'North London Derby');
  assert.ok(world.formatLeagueMoney(25,'Premier League').startsWith('£'));
  assert.ok(world.formatLeagueMoney(25,'La Liga').startsWith('€'));
  assert.ok(world.formatLeagueMoney(25,'Série A').startsWith('R$'));
  const story=news.buildMatchStory({
    userTeamName:'Arsenal',userTeamId:'arsenal',opponentName:'Tottenham',opponentShort:'TOT',
    opponentId:'tottenham',isHome:true,result:'V',score:'3-1',userGoals:3,oppGoals:1,
    goalScorers:['Saka 12\''],round:5,position:1,points:15,leagueName:'Premier League'
  });
  assert.ok(['Sky Sports','BBC Sport','The Athletic','ESPN'].includes(story.source), `unexpected source: ${story.source}`);
});

test('ligas paralelas aguardam sua próxima abertura real sem pré-simular rodadas aleatórias',()=>{
  const div=require('../src/engine/divisions.ts');
  // 1. Carreira na Europa começando em 11/08/2027: Brasileirão aguarda janeiro/2028 (0 jogos em 2027)
  const pl=engine.createSeason('arsenal',2027);
  assert.equal(pl.currentDateIso,'2027-08-11');
  assert.equal(pl.standings[0].played,0);
  assert.equal(div.leagueData(pl,'La Liga').standings[0].played,0);
  const brA=div.leagueData(pl,'Série A');
  const brB=div.leagueData(pl,'Série B');
  assert.equal(brA.year,2028);
  assert.equal(brA.standings[0].played,0);
  assert.equal(brB.year,2028);
  assert.equal(brB.standings[0].played,0);

  // Em 10/01/2028 (data real da R1 do Brasileirão 2028), Série A e Série B começam automaticamente!
  let janPl={...pl,currentDateIso:'2028-01-09',currentRound:21};
  janPl=engine.advanceOneDay(janPl).nextSeason; // 2028-01-10
  assert.equal(janPl.year,2027);
  assert.equal(div.leagueData(janPl,'Série A').year,2028);
  assert.equal(div.leagueData(janPl,'Série A').standings[0].played,1);
  assert.equal(div.leagueData(janPl,'Série B').standings[0].played,1);

  // 2. Carreira no Brasil começando em 06/01/2027: Europa aguarda agosto/2027 (2027/28, 0 jogos em jan)
  const br=engine.createSeason('flamengo',2027);
  assert.equal(br.currentDateIso,'2027-01-06');
  assert.equal(br.standings[0].played,0);
  assert.equal(div.leagueData(br,'Série B').standings[0].played,0);
  const euPL=div.leagueData(br,'Premier League');
  const euBuli=div.leagueData(br,'Bundesliga');
  assert.equal(euPL.year,2027);
  assert.equal(euPL.standings[0].played,0);
  assert.equal(euBuli.year,2027);
  assert.equal(euBuli.standings[0].played,0);

  // Em 15/08/2027 (data real da R1 da PL/La Liga 2027/28), Europa abre oficialmente!
  let augBr={...br,currentDateIso:'2027-08-14',currentRound:26};
  augBr=engine.advanceOneDay(augBr).nextSeason; // 2027-08-15
  assert.equal(div.leagueData(augBr,'Premier League').standings[0].played,1);
  assert.equal(div.leagueData(augBr,'La Liga').standings[0].played,1);
  assert.equal(div.leagueData(augBr,'Bundesliga').standings[0].played,0); // Bundesliga abre em 22/08
});

test('playoffs paralelos não somam pontos e quatro clubes sobem no Brasil durante a temporada inglesa',()=>{
  const {leagueData,completedLeague,promoted}=require('../src/engine/divisions.ts');
  const pl=engine.createSeason('arsenal',2028);
  // A carreira começou um ano antes, com as ligas brasileiras abertas em janeiro.
  const s={...pl,currentDateIso:'2028-12-29',currentRound:21,otherLeagueYear:2028,
    parallel:{...pl.parallel,'Série B':{...pl.parallel['Série B'],year:2028}}};
  const dec=engine.advanceOneDay(s).nextSeason;
  const lower=leagueData(dec,'Série B');
  assert.ok(lower.standings.every(r=>r.played===38));
  assert.equal(lower.fixtures.filter(f=>f.round>38&&f.played).length,4);
  const up=promoted(lower.standings,lower.fixtures);
  assert.equal(up.length,4);
  const jan=engine.advanceOneDay({...dec,currentDateIso:'2028-12-31'}).nextSeason;
  assert.equal(jan.otherLeagueYear,2029);
  assert.deepEqual(new Set(jan.otherStandings.map(r=>r.clubId)),new Set([...dec.otherStandings.slice(0,16).map(r=>r.clubId),...up]));
  assert.equal(completedLeague(jan,'Série A').id,dec.otherStandings[0].clubId);
  assert.equal(completedLeague(jan,'Série B').year,2028);
  assert.equal(completedLeague(jan,'La Liga'),undefined);
});
test('dias sem jogos preservam as tabelas e a migração inclui os clubes europeus sem substituir o elenco salvo',()=>{
  const s=fresh();
  const old={...s,parallel:undefined,clubRosters:Object.fromEntries(Object.entries(s.clubRosters).filter(([id])=>!require('../src/data/world.ts').europeLeague(id)))};
  const loaded=engine.ensureSeasonExtras(old);
  assert.equal(Object.keys(loaded.clubRosters).length,98);
  assert.deepEqual(loaded.clubRosters[id].map(p=>p.id),s.clubRosters[id].map(p=>p.id));
  const next=engine.advanceOneDay(loaded).nextSeason;
  assert.equal(next.parallel,loaded.parallel);
});
test('virada europeia conserva os campeões nas três ligas e não premia o líder parcial do Brasil',()=>{
  const {buildBestSquadFromRoster}=require('../src/data/squadMock.ts');
  for(const team of ['arsenal','barcelona','bayern-de-munique']){
    let s=engine.createSeason(team);
    for(let n=0;!s.isFinished||s.pendingCupStage;n++){
      assert.ok(n<55);
      const squad=buildBestSquadFromRoster(s.clubRosters[team],s.playerCondition);
      s=engine.simulateSingleNextMatch(s,{...squad,formation:'4-3-3',tacticalStyle:'Equilibrado'}).nextSeason;
    }
    assert.ok(s.cup.championId,team);
    assert.ok(s.standings.every(r=>r.played===(s.leagueName==='Bundesliga'?34:38)));
    const next=engine.startNextSeason(s);
    const entry=next.careerHistory[0];
    assert.deepEqual(Object.keys(entry.champions).sort(),['Bundesliga','La Liga','Premier League']);
    assert.equal(entry.champions[s.leagueName],s.standings[0].clubId);
    assert.equal(next.otherLeagueYear,2028);
    assert.ok(next.otherStandings[0].played>s.otherStandings[0].played);
    assert.equal(next.leagueName,s.leagueName);
  }
});

test('pausar a simulação em etapas descarta a partida e a execução completa mantém o resultado',async()=>{
  const {runResponsive}=require('../src/engine/simulationTask.ts');
  const s=engine.prepareMatchDay(fresh());
  const target=engine.getRoundDateIso(2,s.year,s.leagueName);
  const snapshot=JSON.stringify(s);
  let pause=false;
  const pending=runResponsive(engine.calendarSteps(s,target),()=>pause,0);
  pause=true;
  assert.equal(await pending,null);
  assert.equal(JSON.stringify(s),snapshot);
  const random=Math.random,now=Date.now;
  try{
    Date.now=()=>1890000000000;
    let seed=99;
    Math.random=()=> (seed=seed*16807%2147483647)/2147483647;
    const a=engine.simulateOneCalendarStep(s,target);
    seed=99;
    const b=await runResponsive(engine.calendarSteps(s,target),()=>false,2);
    assert.equal(b.kind,'match');
    assert.deepEqual(b,a);
  }finally{Math.random=random;Date.now=now;}
});
