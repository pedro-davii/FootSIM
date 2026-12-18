import {loanAdjustment,wageAdjustment} from './loanLedger';
import { inExchange,commitments } from './marketLedger';
import dates from '../data/contractDates.json';
import { academyReplacements, computePlayerMarketValue, RosterPlayer } from './marketEngine';
import { buildContractStory, limitNews } from './news';
import type { SeasonState } from './seasonEngine';

type Role = 'Essencial' | 'Titular' | 'Rotação' | 'Promessa' | 'Reserva';
interface RenewalTalk {
  response: 'counter' | 'refused';
  date: string;
  until: string;
  irritation: number;
  years: number;
  salary: number;
  counter: number;
  message: string;
}

export interface Contract {
  blocked?:boolean;
  askingPrice?:number;
  requestedMove?:boolean;
  upsetUntil?:string;
  talk?: RenewalTalk;
  bonus?:number;
  joinedYear?:number;
  joinedRound?:number;
  matchesBeforeSigning?:number;
  missedRounds?:number;
  clubId: string;
  expires: string;
  source: 'Publicado' | 'Estimado' | 'Carreira';
  monthly: number; // reais, sem arredondamento para milhões
  clause: number; // milhões, como as propostas do mercado
  role: Role;
  happiness: number;
  interest: number;
}
export interface Payroll {
  limits: Record<string, number>;
  paid: Record<string, number>;
  months: number;
  nextExpiry: string;
}

const initialDates: Record<string,string> = dates;
const targetUsage = { Essencial: .8, Titular: .65, Rotação: .35, Promessa: .15, Reserva: .1 };
const clamp = (n:number) => Math.max(0,Math.min(100,Math.round(n)));
export const reais = (n:number) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');
export const contractDate = (iso:string) => iso.split('-').reverse().join('/');
export const suggestedYears = (p:RosterPlayer) => p.age >= 34 ? 1 : p.age >= 30 ? 2 : p.age <= 22 ? 4 : 3;
export function payroll(roster:RosterPlayer[]) {
  return roster.reduce((sum,p)=>sum+(p.contract?.monthly ?? 0),0);
}
export function salaryAsk(p:RosterPlayer) {
  const age = p.age < 21 ? .66 : p.age >= 35 ? .8 : 1;
  const premium = Math.max(0,60-(p.contract?.interest ?? 80))/300;
  const base = 85000 * Math.pow(1.19,p.ovr-70) * age * (1+premium);
  return Math.max(5000, Math.round(Math.max(base,p.contract?.monthly ?? 0)/1000)*1000);
}
export function roleFor(p:RosterPlayer, roster:RosterPlayer[]):Role {
  const better = roster.filter(q=>q.id!==p.id && q.ovr>p.ovr);
  if (better.length<4) return 'Essencial';
  if (better.length<11 || !better.some(q=>q.position===p.position)) return 'Titular';
  if (better.length<18) return 'Rotação';
  return p.age<=22 ? 'Promessa' : 'Reserva';
}
export function sign(p:RosterPlayer, clubId:string, roster:RosterPlayer[], date:string,
  years=suggestedYears(p), salary=salaryAsk(p)):RosterPlayer {
  const term = Math.min(5,Math.max(1,Math.round(years)));
  const expires = renewalExpiry(date,term);
  const role = roleFor(p,roster);
  const monthly = Math.max(salaryAsk(p),Math.round(salary));
  const multiplier = 1.5 + .15*term + (role==='Essencial' ? .25 : 0);
  const clause = Math.round(computePlayerMarketValue(p)*multiplier*10)/10;
  return {...p,contract:{clubId,expires,source:'Carreira',monthly,clause,role,happiness:78,interest:82}};
}

type Rosters = SeasonState['clubRosters'];
function expiry(rosters:Rosters) {
  let soonest='9999-12-31';
  for (const roster of Object.values(rosters)) for (const p of roster)
    if (p.contract && p.contract.expires<soonest) soonest=p.contract.expires;
  return soonest;
}

export function setupContracts(input:Rosters,date:string,initial:boolean,previous?:Payroll,
  loans:SeasonState['activeLoans']=[]) {
  const owners = new Map([...loans].reverse().map(loan=>[loan.playerId,loan.fromClubId]));
  const clubRosters:Rosters = {};
  const limits:Record<string,number> = {};
  const paid:Record<string,number> = {};
  for (const [id,roster] of Object.entries(input)) {
    clubRosters[id]=roster.map(p=>{
      if (p.contract) return p;
      const owner = owners.get(p.id) ?? id;
      const signed=sign(p,owner,input[owner] ?? roster,date);
      if (!initial) return signed;
      const end = p.id.startsWith(owner+'-') && initialDates[p.id];
      const published = end && end>=date;
      const hash = [...p.id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0);
      const estimated = (+date.slice(0,4)+hash%suggestedYears(p))+'-12-31';
      return {...signed,contract:{...signed.contract!,expires:published?end:estimated,
        source:published?'Publicado' as const:'Estimado' as const}};
    });
    const cost=payroll(clubRosters[id])+loanAdjustment(loans,id,true);
    limits[id]=previous?.limits[id] ? Math.max(cost, Math.round(previous.limits[id]*1.04))
      : Math.round(cost*1.18)+50000;
    paid[id]=0;
  }
  const wages:Payroll={limits,paid,months:+date.slice(5,7)-1,
    nextExpiry:expiry(clubRosters)};
  return {clubRosters,wages};
}

export function fitsPayroll(s:SeasonState,club:string,p:RosterPlayer) {
  return payroll(s.clubRosters[club].filter(q=>q.id!==p.id))+(p.contract?.monthly ?? salaryAsk(p))<=s.wages.limits[club]-wageAdjustment(s,club)-(club===s.userTeamId?commitments(s,p.id).wages:0);
}

const DAY = 86400000;

export function renewalExpiry(date:string, years:number) {
  const year = Number(date.slice(0,4)) + years;
  const leap = year%4===0 && (year%100!==0 || year%400===0);
  return year+'-'+(!leap && date.endsWith('02-29') ? '02-28' : date.slice(5));
}

// Datas civis em UTC. Fechar a tela ou recarregar o save não reduz a irritação.
export function renewalOutlook(p:RosterPlayer, date:string) {
  const c = p.contract!;
  const talk = c.talk;
  const days = talk ? Math.max(0,(Date.parse(date)-Date.parse(talk.date))/DAY) : 0;
  const irritation = Math.max(0,(talk?.irritation ?? 0) - days*5);
  const active = talk && date < talk.until ? talk : undefined;
  const willingness = c.happiness*.45 + c.interest*.55;
  const base = salaryAsk(p);
  const premium = .06 + Math.max(0,75-willingness)*.004 + irritation*.0015;
  const expected = Math.ceil(base*(1+premium)/1000)*1000;
  const minimum = Math.max(base, Math.ceil(expected*(1-Math.max(0,willingness-45)*.0025)/1000)*1000);
  return { irritation, active, willingness, expected, minimum };
}

export function renew(s:SeasonState,id:string,years:number,salary:number):SeasonState {
  const club=s.userTeamId, roster=s.clubRosters[club], p=roster.find(q=>q.id===id);
  const date=s.currentDateIso;
  if (s.incomingOffers.some(o=>o.playerId===id && o.decisionOn) || !p?.contract || p.contract.clubId!==club || p.contract.expires<date ||
      !Number.isSafeInteger(salary) || salary<=0 || !Number.isInteger(years) || years<1 || years>5 ||
      renewalExpiry(date,years)<=p.contract.expires ||
      payroll(roster)-p.contract.monthly+salary>s.wages.limits[club]-wageAdjustment(s,club)-commitments(s).wages) return s;
  const {irritation,active,willingness,expected,minimum}=renewalOutlook(p,date);
  if (active?.response==='refused') return s;

  // O pedido já feito é garantido pelo prazo combinado, inclusive na virada do mês.
  const agreed = active?.response==='counter' && years===active.years && salary>=active.counter;
  const gap = Math.max(0,1-salary/expected);
  const wantsOut = willingness < 30 && salary < expected*1.15;
  const impatient = irritation>=75 && salary<expected;
  if (!agreed && (salary<minimum || wantsOut || impatient)) {
    const anger = clamp(irritation + 12 + gap*65 + (100-willingness)*.14);
    const refusal = wantsOut || gap>.4 || anger>=90 || impatient;
    const counter = active?.response==='counter' && years===active.years
      ? active.counter : expected;
    const until = new Date(Date.parse(date)+7*DAY).toISOString().slice(0,10);
    const message = wantsOut ? 'Não estou feliz no clube. Prefiro avaliar outras opções.'
      : gap>.4 ? 'Esse valor está muito abaixo do que espero. Preciso de um tempo.'
      : refusal ? 'Já discutimos bastante. Vamos parar por enquanto.'
      : 'Por '+reais(counter)+' por mês, aceito renovar por '+years+(years===1?' ano.':' anos.');
    const talk:RenewalTalk = {response:refusal?'refused':'counter',date,until,years,salary,
      irritation:refusal?Math.max(anger,65):anger,counter,message};
    const updated = {...p,contract:{...p.contract,talk}};
    const noticeId='talk-'+id+'-'+date;
    const notice={id:noticeId,round:s.currentRound,date,category:'contracts' as const,
      ...buildContractStory({
        kind: refusal ? 'refused' : 'counter',
        playerName: p.name,
        message,
        untilFormatted: contractDate(until),
        clubId: club,
        counter,
        years,
      })};
    return {...s,clubRosters:{...s.clubRosters,[club]:roster.map(q=>q.id===id?updated:q)},
      newsFeed:limitNews([notice,...s.newsFeed.filter(n=>n.id!==noticeId)],s.incomingOffers)};
  }
  const signed=sign(p,club,roster,date,years,salary);
  signed.contract!.monthly=salary;
  signed.contract!.blocked=p.contract.blocked;
  signed.contract!.askingPrice=p.contract.askingPrice;
  return {...s,clubRosters:{...s.clubRosters,[club]:roster.map(q=>q.id===id?signed:q)},
    newsFeed:limitNews([{id:'renew-'+id+'-'+signed.contract!.expires,round:s.currentRound,date:s.currentDateIso,
      category:'contracts' as const,
      ...buildContractStory({
        kind: 'renewed',
        playerName: p.name,
        role: signed.contract!.role,
        salary,
        expiresFormatted: contractDate(signed.contract!.expires),
        clubId: club,
      })},...s.newsFeed.filter(n=>n.id!=='talk-'+id+'-'+date)],s.incomingOffers)};

}

// Processa apenas viradas de mês e vencimentos, inclusive durante a simulação rápida.
export type SettlementShare = 0 | 0.5 | 1;

export function settlementTerms(p:RosterPlayer,date:string,offer:SettlementShare) {
  const c = p.contract!;
  // Dias restantes proporcionais ao salário de cada mês, incluindo o vencimento.
  const end = Date.parse(c.expires) + DAY;
  let total = 0;
  for (let start = Date.parse(date); start < end;) {
    const d = new Date(start);
    const first = Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
    const next = Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
    total += c.monthly * (Math.min(next,end)-start) / (next-first);
    start = next;
  }
  const attachment = .55*c.interest + .45*c.happiness;
  const minimum:SettlementShare = attachment < 35 ? 0 : attachment < 70 ? .5 : 1;
  const share = Math.max(offer,minimum) as SettlementShare;
  total = Math.round(total);
  return {total,share,cost:Math.round(total*share)};
}

export function releasePlayer(s:SeasonState,id:string,share:SettlementShare):SeasonState {
  const club = s.userTeamId;
  if(inExchange(s,id))return s;
  const player = s.clubRosters[club].find(p=>p.id===id);
  if (!player?.contract || player.contract.clubId!==club || ![0,.5,1].includes(share) ||
      s.activeLoans.some(l=>l.playerId===id)) return s;
  const terms = settlementTerms(player,s.currentDateIso,share);
  const remaining = s.clubRosters[club].filter(p=>p.id!==id);
  const owned = remaining.filter(p=>!s.activeLoans.some(l=>l.playerId===p.id));
  if (s.incomingOffers.some(o=>o.playerId===id && o.decisionOn) || terms.share!==share || terms.cost>commitments(s).available*1e6 || owned.length<18 ||
      !owned.some(p=>p.isGoalkeeper)) return s;
  const clubRosters = {...s.clubRosters,[club]:remaining};
  const userInjuries = {...s.userInjuries};
  const userYellowCards = {...s.userYellowCards};
  delete userInjuries[id];
  delete userYellowCards[id];
  return {...s,clubRosters,userInjuries,userYellowCards,
    userSuspendedIds:s.userSuspendedIds.filter(pid=>pid!==id),
    budget:(Math.round(s.budget*1e6)-terms.cost)/1e6,
    wages:{...s.wages,nextExpiry:expiry(clubRosters)},
    freeAgents:[{...player,contract:undefined,sellOn:undefined},...s.freeAgents.filter(p=>p.id!==id)],
    transferListedIds:s.transferListedIds.filter(pid=>pid!==id),
    loanListedIds:s.loanListedIds?.filter(pid=>pid!==id),
    incomingOffers:s.incomingOffers.filter(o=>o.playerId!==id),
    newsFeed:limitNews([{id:'release-'+id+'-'+s.currentDateIso,date:s.currentDateIso,round:s.currentRound,
      category:'contracts' as const,
      ...buildContractStory({
        kind: 'released',
        playerName: player.name,
        cost: terms.cost,
        clubId: club,
      })},
      ...s.newsFeed],s.incomingOffers)};
}

export function toggleListing(s:SeasonState,id:string,loan:boolean):SeasonState {
  const player = s.clubRosters[s.userTeamId].find(p => p.id===id);
  if (inExchange(s,id)||!player?.contract || player.contract.clubId!==s.userTeamId ||
      s.activeLoans.some(l=>l.playerId===id)) return s;
  if(s.incomingOffers.some(o=>o.playerId===id && (o.decisionOn||loan&&!o.isLoan)))return s;
  const loans = s.loanListedIds ?? [];
  const remove = (loan ? loans : s.transferListedIds).includes(id);
  // O vínculo deve continuar válido na devolução, na virada da temporada.
  if (loan && !remove && player.contract.expires <= s.year+'-12-31') return s;
  const sales = s.transferListedIds.filter(pid=>pid!==id);
  const rentals = loans.filter(pid=>pid!==id);
  if (!remove) (loan ? rentals : sales).push(id);
  const roster=s.clubRosters[s.userTeamId].map(q=>q.id!==id?q:{...q,contract:{...player.contract!,blocked:false,askingPrice:undefined}});
  return {...s,clubRosters:{...s.clubRosters,[s.userTeamId]:roster},transferListedIds:sales,loanListedIds:rentals,
    incomingOffers:s.incomingOffers.filter(o=>o.playerId!==id || (!o.isLoan&&!loan) || (!remove && Boolean(o.isLoan)===loan))};
}

export function acceptOutgoingLoan(s:SeasonState,offerId:string,clubName:string):SeasonState {
  const offer = s.incomingOffers.find(o=>o.id===offerId);
  if (!offer?.isLoan || !s.loanListedIds?.includes(offer.playerId)) return s;
  const {playerId:id,fromClubId:to,amount} = offer;
  const club = s.userTeamId;
  const player = s.clubRosters[club].find(p=>p.id===id);
  const destination = s.clubRosters[to];
  if (!player?.contract || player.contract.clubId!==club || player.contract.expires<=s.year+'-12-31' ||
      !destination || destination.length>=36 || destination.some(p=>p.id===id) ||
      s.activeLoans.some(l=>l.playerId===id) || !(s.aiBudgets[to]>=amount) ||
      !fitsPayroll(s,to,player)) return s;
  const remaining = s.clubRosters[club].filter(p=>p.id!==id);
  const owned = remaining.filter(p=>!s.activeLoans.some(l=>l.playerId===p.id));
  if (owned.length<18 || !owned.some(p=>p.isGoalkeeper)) return s;
  const borrowed = {...player,contract:{...player.contract,talk:undefined}};
  return {...s,budget:s.budget+amount,aiBudgets:{...s.aiBudgets,[to]:s.aiBudgets[to]-amount},
    clubRosters:{...s.clubRosters,[club]:remaining,[to]:[...destination,borrowed].sort((a,b)=>b.ovr-a.ovr)},
    activeLoans:[...s.activeLoans,{id:'loan-'+offer.id,playerId:id,playerName:player.name,
      fromClubId:club,fromClubName:clubName,toClubId:to,seasonYear:s.year}],
    incomingOffers:s.incomingOffers.filter(o=>o.playerId!==id),
    loanListedIds:s.loanListedIds.filter(pid=>pid!==id),
    transferListedIds:s.transferListedIds.filter(pid=>pid!==id)};
}

export function contractExpiryMilestoneNotice(
  s: SeasonState,
  dateIso: string,
  userRoster: RosterPlayer[] = s.clubRosters[s.userTeamId] ?? []
): SeasonState['newsFeed'][number] | null {
  const yearStr = dateIso.slice(0, 4);
  const seasonEnd = `${yearStr}-12-31`;
  const midStart = `${yearStr}-06-25`;
  const midEnd = `${yearStr}-07-15`;
  const endStart = `${yearStr}-11-01`;

  let stage: 'midyear' | 'endyear' | null = null;
  if (dateIso >= midStart && dateIso <= midEnd) stage = 'midyear';
  else if (dateIso >= endStart && dateIso <= seasonEnd) stage = 'endyear';
  if (!stage) return null;

  const id = `expiring-${stage}-${yearStr}`;
  if (s.newsFeed.some((n) => n.id === id)) return null;

  const soon = userRoster.filter(
    (p) =>
      p.contract?.clubId === s.userTeamId &&
      p.contract.expires >= dateIso &&
      p.contract.expires <= seasonEnd
  );
  if (!soon.length) return null;

  return {
    id,
    date: dateIso,
    round: s.currentRound,
    category: 'contracts',
    ...buildContractStory({
      kind: 'expiring',
      stage,
      players: soon.map((p) => ({
        name: p.name,
        expiresFormatted: contractDate(p.contract!.expires),
      })),
      clubId: s.userTeamId,
    }),
  };
}

export function settleContracts(s:SeasonState, through=s.currentDateIso):SeasonState {
  const w=s.wages;
  const months=through.slice(0,4)===String(s.year) ? +through.slice(5,7)-1 : 12;
  const due=months-w.months;
  if (due<=0 && through<=w.nextExpiry) return s;
  const paid={...w.paid}, clubRosters={...s.clubRosters};
  const released:RosterPlayer[]=[];
  for (const [id,roster] of Object.entries(s.clubRosters)) {
    const user=id===s.userTeamId;
    const cost=payroll(roster)+loanAdjustment(s.activeLoans,id);
    if (due>0) paid[id]+=cost*due;
    let room=Math.max(0,w.limits[id]-cost);
    const next:RosterPlayer[]=[];
    for (const p of roster) {
      const c=p.contract;
      if (!c) {next.push(sign(p,id,roster,through));continue;}
      if (c.expires<through) {
        if (user && c.clubId===id) {
          released.push({...p,contract:undefined,sellOn:undefined});
          continue;
        }
        const monthly=Math.min(c.monthly+room,salaryAsk(p));
        room-=monthly-c.monthly;
        const signed=sign(p,c.clubId,roster,c.expires);
        next.push({...signed,contract:{...signed.contract!,monthly}});
      } else if (due>0) {
        const stat=s.playerStats[p.id];
        const newSigning=c.joinedYear===s.year;
        const games=Math.min(38,s.currentRound-1)-(newSigning?(c.joinedRound??1)-1:0)-(c.missedRounds??0);
        const appearances=(stat?.matches??0)-(newSigning?c.matchesBeforeSigning??0:0);
        const usage=stat?.clubId===id ? Math.min(1,Math.max(0,appearances)/Math.max(1,games)) : 0;
        const listed=user && s.transferListedIds.includes(p.id);
        const fair=Math.min(1.25,c.monthly/salaryAsk(p));
        const playingTime = games<=0 || user && (s.userInjuries[p.id] || s.userSuspendedIds.includes(p.id)) ? 0 : (usage-targetUsage[c.role])*48;
        const target=clamp(78-(c.requestedMove?24:c.upsetUntil&&c.upsetUntil>=through?12:0)+playingTime-(1-fair)*30-(listed?20:0));
        const happiness=clamp(c.happiness*.65+target*.35);
        const interest=clamp(happiness*.7+fair*25-(listed?15:0)-(c.requestedMove?28:0));
        next.push({...p,contract:{...c,happiness,interest}});
      } else next.push(p);
    }
    if (user && released.length) {
      const fill=academyReplacements(id+'-'+through,s.year,next,s.clubFacilities[id]?.youthAcademy??2,true);
      for (const p of fill) next.push(sign(p,id,next,through));
    }
    clubRosters[id]=next;
  }
  const lost=new Set(released.map(p=>p.id));
  const notices:SeasonState['newsFeed']=[];
  if (due>0) {
    const cost=payroll(s.clubRosters[s.userTeamId])+loanAdjustment(s.activeLoans,s.userTeamId);
    const left=w.limits[s.userTeamId]-wageAdjustment(s)-payroll(clubRosters[s.userTeamId]);
    notices.push({id:'wages-'+through,date:through,round:s.currentRound,category:'contracts',
      ...buildContractStory({kind:'wages',totalPaid:cost*due,roomLeft:left,clubId:s.userTeamId})});
  }
  const milestone = contractExpiryMilestoneNotice(s, through, clubRosters[s.userTeamId]);
  if (milestone) notices.unshift(milestone);
  if (released.length) notices.unshift({id:'contracts-'+through,date:through,round:s.currentRound,category:'contracts',
    ...buildContractStory({kind:'expired',names:released.map(p=>p.name),clubId:s.userTeamId})});
  return {...s,clubRosters,wages:{...w,paid,months:Math.max(w.months,months),nextExpiry:expiry(clubRosters)},
    freeAgents:released.length?[...released,...s.freeAgents]:s.freeAgents,
    incomingOffers:s.incomingOffers.filter(o=>!lost.has(o.playerId)),
    transferListedIds:s.transferListedIds.filter(id=>!lost.has(id)),
    loanListedIds:s.loanListedIds?.filter(id=>!lost.has(id)),
    newsFeed:notices.length?limitNews([...notices,...s.newsFeed],s.incomingOffers):s.newsFeed};
}

export function signPart(p:RosterPlayer,club:string,team:RosterPlayer[],date:string,round:number,t:import('./negotiations').PersonalTerms,matches:number){
 const signed=sign({...p,sellOn:undefined},club,team,date,t.years,t.salary);
 signed.contract={...signed.contract!,monthly:t.salary,role:t.role,clause:t.clause,bonus:t.bonus,joinedYear:+date.slice(0,4),joinedRound:round,matchesBeforeSigning:matches};
 return signed;
}
