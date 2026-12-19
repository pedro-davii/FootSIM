// node scripts/performance.cjs [clube] [rodadas]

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

const {performance}=require('node:perf_hooks');
const team=process.argv[2]||'flamengo';
const limit=Number(process.argv[3]||12);
let seed=1549;
Math.random=()=> (seed=seed*16807%2147483647)/2147483647;
const stats={};
function time(name,fn){
  const start=performance.now();
  const value=fn();
  (stats[name]??=[]).push(performance.now()-start);
  return value;
}
let s=time('iniciar',()=>engine.createSeason(team));
let days=0;
while(!s.isFinished&&s.currentRound<=limit){
  assert(++days<450);
  if(engine.isMatchDay(s)){
    const lineup=buildBestSquadFromRoster(s.clubRosters[team],s.playerCondition);
    if(process.argv.includes('--slices')){
      const task=engine.calendarSteps(s,'2099-01-01',{...lineup,formation:'4-3-3',tacticalStyle:'Equilibrado'});
      let part;
      do{
        part=time('bloco',()=>{
          const start=performance.now();
          let step;
          do{step=task.next();}while(!step.done&&performance.now()-start<6);
          return step;
        });
      }while(!part.done);
      s=part.value.nextSeason;
    }else s=time('partida',()=>engine.simulateSingleNextMatch(s,{...lineup,formation:'4-3-3',tacticalStyle:'Equilibrado'}).nextSeason);
  }else s=time('dia',()=>engine.advanceOneDay(s).nextSeason);
  if(days%4===0)time('serializar',()=>JSON.stringify(s));
}
console.log(team,s.currentDateIso, s.standings.find(r=>r.clubId===team).points,JSON.stringify(s).length);
for(const [k,v] of Object.entries(stats)){
  v.sort((a,b)=>a-b);
  console.log(k,v.length,'ms média / mediana / p95',...[v.reduce((a,b)=>a+b)/v.length,v[v.length>>1],v[Math.floor(v.length*.95)]].map(n=>n.toFixed(2)));
}
