import brazil from './database.json';
import europe from './europe.json';
import type {Team} from '../types/game';

export const europeanTeams=europe.teams as (Team & {league:string})[];
const byClub=new Map(europeanTeams.map(t=>[t.id,t.league]));
export const europeLeague=(id:string)=>byClub.get(id);
export const leagues=['Série A','Série B','Premier League','La Liga','Bundesliga'];
export const isEuropeanLeague=(name?:string)=>Boolean(name && name!=='Série A' && name!=='Série B');
export const rounds=(name?:string)=>name==='Bundesliga'?34:38;
// Distribui as 34 rodadas alemãs quando mapeadas sobre o calendário de 38 rodadas.
export const calendarRound=(round:number,name?:string)=>name==='Bundesliga'&&round>0?1+Math.round((round-1)*37/33):round;
export const seasonLabel=(year:number,name?:string)=>isEuropeanLeague(name)?`${year}/${String(year+1).slice(-2)}`:String(year);
export const nationalCupName=(name?:string)=>
  name==='Premier League'?'FA Cup':
  name==='La Liga'?'Copa del Rey':
  name==='Bundesliga'?'DFB-Pokal':
  'Copa do Brasil';
export const leagueCurrency=(name?:string)=>
  name==='Premier League'?{symbol:'£',code:'GBP'}:
  isEuropeanLeague(name)?{symbol:'€',code:'EUR'}:
  {symbol:'R$',code:'BRL'};
export const formatLeagueMoney=(millions:number,name?:string)=>{
  const {symbol}=leagueCurrency(name);
  const abs=Math.abs(millions);
  const sign=millions<0?'-':'';
  return `${sign}${symbol} ${abs.toFixed(1).replace('.',',')} mi`;
};
export const formatLeagueSalary=(monthly:number,name?:string)=>{
  const {symbol}=leagueCurrency(name);
  return `${symbol} ${Math.round(monthly).toLocaleString('pt-BR')}`;
};
export const seasonStartIso=(year:number,name?:string)=>
  isEuropeanLeague(name)?`${year}-08-10`:`${year}-01-06`;
/**
 * Retorna o ano-base da temporada ativa de uma liga em determinada data real (YYYY-MM-DD).
 * - Brasil (Série A / Série B): ano civil (jan..dez) -> YYYY.
 * - Europa (PL, La Liga, Bundesliga): jul..dez -> YYYY (temporada YYYY/YY+1);
 *   jan..jun -> YYYY - 1 (segunda metade da temporada (YYYY-1)/YY).
 */
export const activeSeasonYearForDate=(dateIso:string,name?:string)=>{
  const y=Number(dateIso.slice(0,4));
  const m=Number(dateIso.slice(5,7));
  if(!isEuropeanLeague(name))return y;
  return m>=7?y:y-1;
};
export const database={clubs:{...brazil.clubs,...europe.clubs}};
