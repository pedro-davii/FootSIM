import brazil from './database.json';
import europe from './europe.json';
import type {Team} from '../types/game';

export const europeanTeams=europe.teams as (Team & {league:string})[];
const byClub=new Map(europeanTeams.map(t=>[t.id,t.league]));
export const europeLeague=(id:string)=>byClub.get(id);
export const leagues=['Série A','Série B','Premier League','La Liga','Bundesliga'];
export const rounds=(name?:string)=>name==='Bundesliga'?34:38;
// Distribui as 34 rodadas alemãs pelas mesmas datas de abertura e encerramento.
export const calendarRound=(round:number,name?:string)=>name==='Bundesliga'&&round>0?1+Math.round((round-1)*37/33):round;
export const database={clubs:{...brazil.clubs,...europe.clubs}};
