import type {NewsFact, NewsItem, NewsQuote, SeasonState} from './seasonEngine';

export const NEWS_LIMIT = 120;

// Remove primeiro as mais antigas que não exigem ação, sem reordenar o histórico.
export function limitNews(feed:NewsItem[],offers:SeasonState['incomingOffers']):NewsItem[] {
  if (feed.length<=NEWS_LIMIT) return feed;
  const kept=feed.slice();
  const active=new Set(offers.map(o=>o.id));
  let excess=feed.length-NEWS_LIMIT;
  // Reserva as 30 últimas posições de publicação mesmo se houver muitos relatórios antigos.
  for(let i=feed.length-1;i>=30 && excess>0;i--) {
    const n=feed[i];
    if ((n.offerId && active.has(n.offerId)) || ((n.category==='scouting'||n.negotiationId||n.watchId) && !n.read)) continue;
    kept.splice(i,1);
    excess--;
  }
  return excess ? kept.slice(0,NEWS_LIMIT) : kept;
}

export const sections = ['Todas','Mercado','Contratos','Jogos','Clube'] as const;
export type NewsSection = typeof sections[number];

export const topics = {
  match: {label:'Campeonato', section:'Jogos', color:'#93C5FD', action:'Ver tabela', tab:'tabela'},
  cup: {label:'Copa Nacional', section:'Jogos', color:'#FACC15', action:'Ver calendário', tab:'calendario'},
  training: {label:'Treino', section:'Clube', color:'#67E8F9', action:'Ver treino', tab:'treino'},
  board: {label:'Diretoria', section:'Clube', color:'#C4B5FD', action:'Ver diretoria', tab:'diretoria'},
  injury: {label:'Departamento médico', section:'Clube', color:'#FDBA74', action:'Ajustar escalação', tab:'tatica'},
  suspension: {label:'Suspensão', section:'Clube', color:'#FDA4AF', action:'Ajustar escalação', tab:'tatica'},
  market: {label:'Mercado', section:'Mercado', color:'#5CE1B8', action:'Ver mercado', tab:'mercado'},
  scouting: {label:'Olheiros', section:'Mercado', color:'#7DD3FC', action:'Ver relatórios', tab:'relatorios'},
  contracts: {label:'Contratos', section:'Contratos', color:'#FCD34D', action:'Ver contratos', tab:'elenco'},
} as const;

export type NewsDestination = typeof topics[keyof typeof topics]['tab'] | 'olheiros' | 'propostas' | 'historico' | 'emprestimos';

export function newsTopic(item:NewsItem) {
  return topics[item.category] ?? topics.board;
}

export function markRead(news:NewsItem[],id?:string) {
  const unread = (n:NewsItem)=>!n.read && (id===undefined || n.id===id);
  return news.some(unread) ? news.map(n=>unread(n)?{...n,read:true}:n) : news;
}

export type NewsEditorial = Pick<NewsItem, 'kicker'|'source'|'subtitle'|'clubIds'|'facts'|'quote'>;

export function marketNews(
  s:SeasonState,
  title:string,
  body:string,
  marketTab:NewsItem['marketTab']='historico',
  editorial?:NewsEditorial
):NewsItem[] {
  const item:NewsItem={
    id:'deal-'+s.year+'-'+s.currentRound+'-'+Date.now(),
    round:s.currentRound,
    category:'market',
    marketTab,
    date:s.currentDateIso,
    ...editorial,
    title,
    body,
  };
  return limitNews([item,...s.newsFeed],s.incomingOffers);
}

export function newsAction(item:NewsItem) {
  if(item.marketTab==='emprestimos')return {tab:'emprestimos',action:'Ver empréstimos'} as const;
  if(item.watchId && item.marketTab==='buscar') return {tab:'mercado',action:'Ver jogador'} as const;
  if(item.watchId&&item.marketTab==='propostas')return {tab:'propostas',action:'Ver negociações'} as const;
  if(item.negotiationId) return {tab:'propostas',action:'Ver negociação'} as const;
  if (item.scoutPlayerId) return {tab:'relatorios',action:'Abrir relatório'} as const;
  if (item.offerId || item.id.includes('-offer-inc-')) return {tab:'propostas',action:'Ver propostas'} as const;
  if (item.marketTab==='propostas') return {tab:'propostas',action:'Ver empréstimos'} as const;
  if (item.marketTab==='buscar') return {tab:'mercado',action:'Buscar jogadores'} as const;
  if (item.marketTab==='historico') return {tab:'historico',action:'Ver transferências'} as const;
  return newsTopic(item);
}

export type PriorityAlert = {
  kind:'offer'|'report'|'reply'|'watch';
  id:string;
  newsId?:string;
  title:string;
  detail:string;
};

// A Central mantém propostas em aberto. O calendário só interrompe pelo que chegou neste passo.
export function priorityAlerts(s:SeasonState,previous?:SeasonState):PriorityAlert[] {
  if(previous && s.incomingOffers===previous.incomingOffers && s.newsFeed===previous.newsFeed) return [];
  const alerts:PriorityAlert[]=[];
  for(const offer of s.incomingOffers) {
    if(offer.decisionOn&&!offer.clause)continue;
    if(previous?.incomingOffers.some(o=>o.id===offer.id)) continue;
    const item=s.newsFeed.find(n=>n.offerId===offer.id);
    alerts.push({kind:'offer',id:offer.id,newsId:item?.id,
      title:offer.fromClubName+(offer.clause?' acionou a multa de ':offer.isLoan?' pede ':' quer ')+offer.playerName+(offer.isLoan?' por empréstimo':''),
      detail:'R$ '+offer.amount.toFixed(1).replace('.',',')+' mi'+
        (offer.exchanges?.length?' + '+offer.exchanges.map(x=>x.name).join(' e '):'')+
        (offer.isLoan?' · até o fim da temporada':offer.installments>1?' em '+offer.installments+' parcelas':' à vista')});
  }
  if (previous?.newsFeed===s.newsFeed) return alerts;
  const seen=previous && new Set(previous.newsFeed.map(n=>n.id));
  for (const item of s.newsFeed) {
    if((item.category!=='scouting'&&!item.negotiationId&&!item.watchId)||item.read||seen?.has(item.id)) continue;
    alerts.push({kind:item.watchId?'watch':item.negotiationId?'reply':'report',id:item.id,newsId:item.id,title:item.title,detail:item.subtitle || item.body});
  }
  return alerts;
}

// ============================================================================
// PORTAIS ESPORTIVOS — Cada veículo tem identidade e variedade próprias
// ============================================================================

export type OutletId = 'ge' | 'uol' | 'espn' | 'cazetv' | 'lance' | 'tnt';

export interface NewsOutlet {
  id: OutletId | 'sky' | 'bbc' | 'athletic' | 'marca' | 'as' | 'kicker' | 'bild';
  name: string;
  badge: string;
  color: string;
  voice?: OutletId;
}

export const NEWS_OUTLETS: readonly NewsOutlet[] = [
  { id: 'ge', name: 'ge', badge: 'ge', color: '#06AA48' },
  { id: 'uol', name: 'UOL Esporte', badge: 'UOL', color: '#F59E0B' },
  { id: 'espn', name: 'ESPN', badge: 'ESPN', color: '#EF4444' },
  { id: 'cazetv', name: 'CazéTV', badge: 'CazéTV', color: '#A855F7' },
  { id: 'lance', name: 'Lance!', badge: 'L!', color: '#38BDF8' },
  { id: 'tnt', name: 'TNT Sports', badge: 'TNT', color: '#FB923C' },
];

export const EUROPEAN_OUTLETS: readonly NewsOutlet[] = [
  { id: 'sky', name: 'Sky Sports', badge: 'SKY', color: '#0EA5E9', voice: 'espn' },
  { id: 'bbc', name: 'BBC Sport', badge: 'BBC', color: '#FACC15', voice: 'ge' },
  { id: 'athletic', name: 'The Athletic', badge: 'ATH', color: '#E2E8F0', voice: 'uol' },
  { id: 'marca', name: 'Marca', badge: 'MARCA', color: '#EF4444', voice: 'lance' },
  { id: 'as', name: 'Diario AS', badge: 'AS', color: '#F97316', voice: 'tnt' },
  { id: 'kicker', name: 'Kicker', badge: 'KCK', color: '#DC2626', voice: 'ge' },
  { id: 'bild', name: 'Bild Sport', badge: 'BILD', color: '#FB7185', voice: 'cazetv' },
];

const ALL_OUTLETS: readonly NewsOutlet[] = [...NEWS_OUTLETS, ...EUROPEAN_OUTLETS];
const OUTLET_BY_NAME = new Map(ALL_OUTLETS.map(o => [o.name.toLowerCase(), o]));

const LEAGUE_OUTLET_IDS: Record<string, readonly NewsOutlet['id'][]> = {
  'Premier League': ['sky', 'bbc', 'athletic', 'espn'],
  'La Liga': ['marca', 'as', 'espn', 'athletic'],
  'Bundesliga': ['kicker', 'bild', 'sky', 'espn'],
};

function pickOutlet(seed: string, preferred?: readonly OutletId[], leagueName?: string): NewsOutlet {
  if (leagueName && LEAGUE_OUTLET_IDS[leagueName]) {
    const ids = LEAGUE_OUTLET_IDS[leagueName];
    const euPool = ALL_OUTLETS.filter(o => ids.includes(o.id));
    if (euPool.length) return pick(seed, euPool);
  }
  const pool = preferred?.length
    ? NEWS_OUTLETS.filter(o => preferred.includes(o.id as OutletId))
    : NEWS_OUTLETS;
  return pick(seed, pool.length ? pool : NEWS_OUTLETS);
}

function leagueFromCup(cupName?: string): string | undefined {
  if (cupName === 'FA Cup') return 'Premier League';
  if (cupName === 'Copa del Rey') return 'La Liga';
  if (cupName === 'DFB-Pokal') return 'Bundesliga';
  return undefined;
}

export function newsOutlet(item: Pick<NewsItem, 'id' | 'source' | 'category'>): NewsOutlet | undefined {
  if (item.category === 'scouting' || item.category === 'suspension' || item.category === 'training') {
    return undefined;
  }
  if (item.source) {
    const exact = OUTLET_BY_NAME.get(item.source.toLowerCase());
    if (exact) return exact;
    if (item.source.startsWith('Scout') || item.source.startsWith('Departamento')) return undefined;
  }
  return pickOutlet(item.id);
}

function hashText(seed:string):number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick<T>(seed:string, options:readonly T[]):T {
  return options[hashText(seed) % options.length];
}

function pickByOutlet<T>(seed: string, outlet: NewsOutlet, map: Record<OutletId, readonly T[]>): T {
  const voice: OutletId = outlet.voice ?? (outlet.id as OutletId);
  return pick(`${seed}-${outlet.id}-v`, map[voice] ?? map.ge);
}

function fmtMillions(value:number):string {
  return 'R$ ' + value.toFixed(1).replace('.', ',') + ' mi';
}

function fmtMillionsFull(value:number):string {
  return 'R$ ' + value.toFixed(1).replace('.', ',') + ' milhões';
}

function fmtReais(value:number):string {
  return 'R$ ' + Math.round(value).toLocaleString('pt-BR');
}

const POSITION_NOUN: Record<string, string> = {
  GOL: 'goleiro',
  ZAG: 'zagueiro',
  LD: 'lateral-direito',
  LE: 'lateral-esquerdo',
  VOL: 'volante',
  MC: 'meio-campista',
  MEI: 'meia-atacante',
  PE: 'ponta-esquerda',
  PD: 'ponta-direita',
  ATA: 'atacante',
};

const POSITION_SECTOR: Record<string, string> = {
  GOL: 'o gol',
  ZAG: 'a zaga',
  LD: 'a lateral direita',
  LE: 'a lateral esquerda',
  VOL: 'a proteção do meio-campo',
  MC: 'o meio-campo',
  MEI: 'a armação',
  PE: 'o lado esquerdo do ataque',
  PD: 'o lado direito do ataque',
  ATA: 'o comando de ataque',
};

function roleNoun(pos?:string):string {
  return (pos && POSITION_NOUN[pos]) || 'jogador';
}

function sectorLabel(pos?:string):string {
  return (pos && POSITION_SECTOR[pos]) || 'o elenco';
}

function paymentLabel(installments?:number):string {
  return installments && installments > 1
    ? `em ${installments} parcelas`
    : 'à vista';
}

export interface TransferStoryInput {
  kind: 'ai_transfer' | 'user_buy' | 'user_sell' | 'user_loan_in' | 'user_loan_out' | 'free_agent' | 'loan_buyout';
  playerName: string;
  position: string;
  age?: number;
  ovr?: number;
  buyerName: string;
  buyerId?: string;
  sellerName?: string;
  sellerId?: string;
  fee: number;
  installments?: number;
  contractYears?: number;
  monthlySalary?: number;
  round: number;
  year?: number;
}

export interface BuiltStory extends NewsEditorial {
  title: string;
  body: string;
}

export function buildTransferStory(input:TransferStoryInput):BuiltStory {
  const {
    kind, playerName, position, age, ovr,
    buyerName, buyerId, sellerName, sellerId,
    fee, installments, contractYears, monthlySalary, round,
  } = input;
  const seed = `${kind}-${playerName}-${buyerName}-${sellerName ?? ''}-${round}-${fee}`;
  const noun = roleNoun(position);
  const sector = sectorLabel(position);
  const feeShort = fmtMillions(fee);
  const feeFull = fmtMillionsFull(fee);
  const pay = paymentLabel(installments);
  const clubIds = [buyerId, sellerId].filter((id): id is string => Boolean(id));
  const isBlockbuster = fee >= 35 || (ovr !== undefined && ovr >= 83);
  const isMajor = fee >= 15 || (ovr !== undefined && ovr >= 79);
  const isYoung = age !== undefined && age <= 21;
  const isVeteran = age !== undefined && age >= 33;
  const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'cazetv', 'lance', 'tnt']);
  const origin = sellerName ?? 'clube anterior';

  const profileLine = pickByOutlet(`${seed}-prof`, outlet, {
    ge: [
      isYoung
        ? `Aos ${age} anos, o ${noun} chega tratado como ativo de potencial esportivo e valorização futura.`
        : isVeteran
        ? `Experiente, o ${noun} de ${age} anos agrega liderança e rodagem para ${sector}.`
        : `O ${noun}${age ? ` de ${age} anos` : ''} já se integra ao grupo e disputa espaço imediato em ${sector}.`,
      `Regularizado no elenco, o ${noun} amplia o leque de alternativas da comissão técnica para a sequência do calendário.`,
    ],
    uol: [
      isYoung
        ? `Internamente, a aposta no ${noun} de ${age} anos é vista como movimento estratégico para rejuvenescer o elenco.`
        : isVeteran
        ? `A escolha por um ${noun} rodado de ${age} anos reflete a busca da diretoria por respostas imediatas sob pressão.`
        : `Nos bastidores, o ${noun} desembarca com cobrança por rendimento rápido para resolver carências em ${sector}.`,
      `A movimentação também envia um recado ao grupo atual: ninguém tem cadeira cativa em ${sector} nesta temporada.`,
    ],
    espn: [
      isYoung
        ? `Com apenas ${age} anos, o ${noun} oferece margem clara de progressão técnica e encaixe no médio prazo.`
        : isVeteran
        ? `Aos ${age} anos, o ${noun} entrega leitura de jogo e consistência num setor que pedia estabilidade.`
        : `Tecnicamente, o ${noun} amplia o repertório da equipe e dá novas variações táticas para ${sector}.`,
      `Com a chegada do ${noun}, a comissão técnica ganha mais profundidade para rodar o time sem perda de nível competitivo.`,
    ],
    cazetv: [
      isYoung
        ? `Moleque bom de bola! Com só ${age} anos, o ${noun} chega cheio de gás pra levantar a arquibancada.`
        : isVeteran
        ? `Respeita a história! Aos ${age} anos, o ${noun} traz aquela casca grossa que decide jogo grande.`
        : `O cara chega voando pra tomar conta de ${sector} — a torcida já começou a se empolgar nas redes!`,
      `Se encaixar rápido com o resto do time, vai dar muito trabalho pros adversários nessa temporada. Olho nele!`,
    ],
    lance: [
      isYoung
        ? `Joia de ${age} anos chega com moral alta e promete brigar forte por vaga no time titular.`
        : isVeteran
        ? `Experiência pura! Aos ${age} anos, o ${noun} desembarca pronto para assumir responsabilidade.`
        : `O ${noun} já veste a camisa do clube e chega com sede de jogo para reforçar ${sector}.`,
      `A expectativa nos bastidores é de adaptação rápida para o ${noun} ganhar minutos já nas próximas rodadas.`,
    ],
    tnt: [
      isYoung
        ? `Talento de ${age} anos que pode escrever um capítulo marcante vestindo a camisa do ${buyerName}.`
        : isVeteran
        ? `Peso de camisa e bagagem de sobra: aos ${age} anos, o ${noun} chega pronto para as grandes noites.`
        : `Mais uma peça de peso para transformar ${sector} e alimentar o sonho da torcida na temporada.`,
      `Com o reforço confirmado, o ${buyerName} mostra que não entrou na temporada apenas para cumprir tabela.`,
    ],
  });

  if (kind === 'free_agent') {
    const facts: NewsFact[] = [
      {label:'OPERAÇÃO', value:'Sem custos'},
      {label:'POSIÇÃO', value:position},
      ...(age ? [{label:'IDADE', value:`${age} anos`}] : []),
      ...(contractYears ? [{label:'VÍNCULO', value:`${contractYears} ${contractYears===1?'ano':'anos'}`}] : []),
      ...(monthlySalary ? [{label:'SALÁRIO', value:`${fmtReais(monthlySalary)}/mês`}] : []),
    ];
    const copy = pickByOutlet(seed, outlet, {
      ge: [
        {
          title: `${buyerName} anuncia a contratação de ${playerName}, livre no mercado`,
          subtitle: `${noun[0].toUpperCase()+noun.slice(1)} assina sem custos de transferência e fica à disposição da comissão técnica.`,
          p1: `O ${buyerName} confirmou a contratação de ${playerName} sem taxa de transferência. Livre no mercado, o ${noun} assinou contrato após acerto salarial com a diretoria.`,
        },
        {
          title: `Sem taxa de transferência, ${buyerName} fecha com o ${noun} ${playerName}`,
          subtitle: `Jogador estava sem clube e reforça ${sector} imediatamente.`,
          p1: `O ${buyerName} acertou a chegada de ${playerName} sem necessidade de compensação financeira a outro clube. O ${noun} já integra o elenco profissional.`,
        },
      ],
      uol: [
        {
          title: `Sem gastar na taxa: ${buyerName} fecha com ${playerName} para reforçar ${sector}`,
          subtitle: `Diretoria aproveita brecha do mercado livre para encorpar o grupo sem comprometer o caixa.`,
          p1: `De olho no equilíbrio financeiro, o ${buyerName} se antecipou à concorrência e fechou com ${playerName} sem pagar multa ou taxa de transferência.`,
        },
        {
          title: `Oportunidade aproveitada: ${buyerName} acerta com ${playerName} a custo zero`,
          subtitle: `Clube preserva orçamento da janela ao buscar solução livre no mercado.`,
          p1: `Em movimento pragmático nos bastidores, a diretoria do ${buyerName} fechou com ${playerName}, que estava livre, mirando retorno esportivo sem abalar o caixa.`,
        },
      ],
      espn: [
        {
          title: `Custo zero: ${buyerName} acerta com o ${noun} ${playerName}`,
          subtitle: `Chegada sem taxa de transferência amplia opções táticas para ${sector}.`,
          p1: `Em movimento eficiente de mercado, o ${buyerName} garantiu a assinatura de ${playerName} sem custos de transferência, reforçando ${sector}.`,
        },
        {
          title: `Mercado livre: ${buyerName} soma ${playerName} ao elenco sem pagar taxa`,
          subtitle: `${noun[0].toUpperCase()+noun.slice(1)} encorpa a rotação para a maratona de jogos.`,
          p1: `O ${buyerName} buscou no mercado de agentes livres uma peça funcional para ${sector} e oficializou a contratação de ${playerName}.`,
        },
      ],
      cazetv: [
        {
          title: `DE GRAÇA NO MERCADO! ${buyerName} fecha com ${playerName} e agrada a torcida`,
          subtitle: `Clube não pagou nada pela transferência e já botou o ${noun} pra dentro do elenco!`,
          p1: `Olha a oportunidade que o ${buyerName} agarrou! ${playerName} estava livre no mercado, a diretoria agiu ligeiro e trouxe o ${noun} sem gastar um centavo de taxa.`,
        },
        {
          title: `ACHADO SEM CUSTO! ${playerName} pinta no ${buyerName} pra reforçar ${sector}`,
          subtitle: `Diretoria foi esperta no mercado livre e trouxe opção pronta pro jogo!`,
          p1: `Sem novela e sem gastar na transferência: o ${buyerName} foi lá, conversou com ${playerName} e fechou o contrato do ${noun} pra fortalecer o elenco!`,
        },
      ],
      lance: [
        {
          title: `NEGÓCIO DE OCASIÃO! ${buyerName} anuncia ${playerName} sem custos`,
          subtitle: `Clube age rápido no mercado da bola e garante reforço imediato para ${sector}.`,
          p1: `Sem perder tempo, o ${buyerName} bateu o martelo e oficializou a chegada de ${playerName}, que estava livre no mercado e reforça ${sector} de graça.`,
        },
        {
          title: `LIVRE E ASSINADO! ${buyerName} confirma a chegada de ${playerName}`,
          subtitle: `Clube não paga taxa de transferência e encorpa o plantel.`,
          p1: `Mais uma cara nova no elenco: o ${buyerName} acertou com ${playerName} sem custos de transferência e já coloca o ${noun} no radar do treinador.`,
        },
      ],
      tnt: [
        {
          title: `REFORÇO NA ÁREA! ${buyerName} fecha com ${playerName} a custo zero`,
          subtitle: `Oportunidade aproveitada nos bastidores coloca o ${noun} à disposição para a temporada.`,
          p1: `O ${buyerName} se movimentou com precisão no mercado e anunciou ${playerName} sem custos de transferência, ganhando uma nova arma para ${sector}.`,
        },
        {
          title: `CARTADA CERTEIRA! ${buyerName} anuncia ${playerName} sem taxa`,
          subtitle: `${noun[0].toUpperCase()+noun.slice(1)} livre no mercado reforça ambição do clube no ano.`,
          p1: `Com agilidade nos bastidores, o ${buyerName} garantiu a contratação de ${playerName} sem pagar transferência, fortalecendo ${sector}.`,
        },
      ],
    });
    return {
      kicker: 'OPORTUNIDADE DE MERCADO',
      source: outlet.name,
      clubIds,
      facts,
      title: copy.title,
      subtitle: copy.subtitle,
      body: `${copy.p1}\n\n${profileLine}`,
    };
  }

  if (kind === 'user_loan_in' || kind === 'user_loan_out') {
    const facts: NewsFact[] = [
      {label:'MODELO', value:'Empréstimo'},
      {label:'TAXA', value:fee > 0 ? feeShort : 'Sem taxa'},
      {label:'POSIÇÃO', value:position},
      {label:'DURAÇÃO', value:'Fim da temporada'},
    ];
    const isIncoming = kind === 'user_loan_in';
    const copy = isIncoming
      ? pickByOutlet(seed, outlet, {
          ge: [
            {
              title: `${buyerName} acerta o empréstimo de ${playerName} junto ao ${origin}`,
              subtitle: `Acordo vale até o fim da temporada e envolve taxa de ${feeFull}.`,
              p1: `O ${buyerName} acertou com o ${origin} o empréstimo de ${playerName} até o encerramento da temporada. A negociação foi fechada por ${feeFull}.`,
            },
            {
              title: `Empréstimo confirmado: ${playerName} troca o ${origin} pelo ${buyerName}`,
              subtitle: `${noun[0].toUpperCase()+noun.slice(1)} fica no clube até dezembro por ${feeShort}.`,
              p1: `As diretorias de ${buyerName} e ${origin} oficializaram o empréstimo de ${playerName} até o término da temporada, em acordo de ${feeFull}.`,
            },
          ],
          uol: [
            {
              title: `Solução de curto prazo: ${buyerName} traz ${playerName} emprestado do ${origin}`,
              subtitle: `Operação de ${feeFull} dá fôlego imediato ao elenco sem alto investimento definitivo.`,
              p1: `Para suprir uma necessidade pontual em ${sector}, o ${buyerName} selou o empréstimo de ${playerName} junto ao ${origin} por ${feeFull} até o fim do ano.`,
            },
          ],
          espn: [
            {
              title: `${buyerName} fecha empréstimo de ${playerName} até o fim do ano`,
              subtitle: `Clube desembolsa ${feeFull} ao ${origin} para encorpar ${sector}.`,
              p1: `O ${buyerName} confirmou a chegada por empréstimo de ${playerName}, cedido pelo ${origin} em negócio de ${feeFull} válido até o término da temporada.`,
            },
          ],
          cazetv: [
            {
              title: `CHEGOU POR EMPRÉSTIMO! ${playerName} veste a camisa do ${buyerName} até o fim do ano`,
              subtitle: `Acordo com o ${origin} saiu por ${feeShort} e o ${noun} já tá pronto pro jogo!`,
              p1: `Reforço na área! O ${buyerName} fechou com o ${origin} o empréstimo de ${playerName} por ${feeFull} até o final da temporada.`,
            },
            {
              title: `PINTARAM NO ELENCO! ${buyerName} traz ${playerName} do ${origin} até dezembro`,
              subtitle: `Taxa de ${feeShort} e mais uma opção boa pra rodada!`,
              p1: `O ${buyerName} foi lá no ${origin}, acertou ${feeFull} pelo empréstimo e já botou ${playerName} no vestiário até o fim do ano!`,
            },
          ],
          lance: [
            {
              title: `TÁ FECHADO! ${buyerName} acerta empréstimo de ${playerName} com o ${origin}`,
              subtitle: `Negócio de ${feeShort} reforça ${sector} para a reta decisiva do calendário.`,
              p1: `Em tratativa rápida com o ${origin}, o ${buyerName} garantiu ${playerName} por empréstimo até o fim da temporada mediante pagamento de ${feeFull}.`,
            },
          ],
          tnt: [
            {
              title: `NOVIDADE NO ELENCO! ${playerName} reforça o ${buyerName} por empréstimo`,
              subtitle: `Cedido pelo ${origin} por ${feeShort}, ${noun} chega para brigar por minutos.`,
              p1: `O ${buyerName} anunciou a chegada de ${playerName} por empréstimo junto ao ${origin}. O acordo de ${feeFull} vigora até o encerramento do ano.`,
            },
          ],
        })
      : pickByOutlet(seed, outlet, {
          ge: [
            {
              title: `${origin} empresta ${playerName} ao ${buyerName} até o fim da temporada`,
              subtitle: `${buyerName} paga ${feeFull} e assume integralmente os salários do ${noun}.`,
              p1: `O ${origin} acertou a cessão de ${playerName} por empréstimo ao ${buyerName} até o fim do ano. O clube recebe ${feeFull} e economiza 100% dos salários no período.`,
            },
          ],
          uol: [
            {
              title: `Alívio na folha: ${origin} libera ${playerName} por empréstimo ao ${buyerName}`,
              subtitle: `Clube embolsa ${feeFull} e repassa salários integrais até o fim da temporada.`,
              p1: `Em movimento voltado a abrir espaço na folha e dar rodagem ao atleta, o ${origin} cedeu ${playerName} ao ${buyerName} por ${feeFull}, com vencimentos bancados pelo destino.`,
            },
          ],
          espn: [
            {
              title: `${playerName} deixa o ${origin} por empréstimo e reforça o ${buyerName}`,
              subtitle: `Taxa de ${feeShort} e pagamento integral dos salários selam o acordo.`,
              p1: `${origin} e ${buyerName} oficializaram o empréstimo de ${playerName} até o término da temporada. O negócio rende ${feeFull} ao clube de origem.`,
            },
          ],
          cazetv: [
            {
              title: `VAI GANHAR MINUTOS! ${origin} empresta ${playerName} pro ${buyerName}`,
              subtitle: `Negócio bom pros dois lados: ${feeShort} no caixa e salário pago pelo ${buyerName}.`,
              p1: `Pra não ficar encostado no banco, ${playerName} vai defender o ${buyerName} por empréstimo até o fim do ano. O ${origin} ainda fatura ${feeFull} e alivia a folha!`,
            },
          ],
          lance: [
            {
              title: `ACORDO SELADO! ${origin} empresta ${playerName} ao ${buyerName}`,
              subtitle: `Clube fatura ${feeShort} e garante vitrine para o ${noun} até dezembro.`,
              p1: `O ${origin} bateu o martelo e emprestou ${playerName} ao ${buyerName} por ${feeFull}. O clube comprador assume toda a parte salarial até o fim do ano.`,
            },
          ],
          tnt: [
            {
              title: `NOVO DESAFIO! ${playerName} acerta empréstimo com o ${buyerName}`,
              subtitle: `${origin} recebe ${feeShort} e acompanha evolução do atleta na temporada.`,
              p1: `${playerName} terá novos ares até o fim do ano: o ${origin} selou o empréstimo ao ${buyerName} por ${feeFull}, com salários arcados pelo novo clube.`,
            },
          ],
        });
    return {
      kicker: 'EMPRÉSTIMO FECHADO',
      source: outlet.name,
      clubIds,
      facts,
      title: copy.title,
      subtitle: copy.subtitle,
      body: isIncoming
        ? `${copy.p1}\n\n${profileLine}`
        : `${copy.p1}\n\nO ${noun} retorna ao clube de origem na virada da temporada, mais rodado para a sequência da carreira.`,
    };
  }

  if (kind === 'loan_buyout') {
    const copy = pickByOutlet(seed, outlet, {
      ge: [
        {
          title: `${buyerName} exerce opção de compra e fica com ${playerName} em definitivo`,
          subtitle: `Clube paga ${feeFull} ao ${origin} e assegura a permanência do ${noun}.`,
          p1: `Aprovado dentro de campo, ${playerName} agora pertence em definitivo ao ${buyerName}. A diretoria acionou a cláusula de compra junto ao ${origin} por ${feeFull}.`,
        },
      ],
      uol: [
        {
          title: `Convenceu: ${buyerName} paga ${feeShort} ao ${origin} e compra ${playerName}`,
          subtitle: `Rendimento em campo pesou na decisão da diretoria de ativar a cláusula.`,
          p1: `Depois de se firmar no elenco durante o empréstimo, ${playerName} teve os direitos adquiridos pelo ${buyerName}, que desembolsou ${feeFull} ao ${origin}.`,
        },
      ],
      espn: [
        {
          title: `Em definitivo: ${buyerName} investe ${feeShort} para manter ${playerName}`,
          subtitle: `Clube exerce opção prevista em contrato junto ao ${origin}.`,
          p1: `O ${buyerName} oficializou a compra definitiva de ${playerName} junto ao ${origin} por ${feeFull}, garantindo continuidade ao projeto esportivo em ${sector}.`,
        },
      ],
      cazetv: [
        {
          title: `ELE FICA! ${buyerName} paga ${feeShort} e compra ${playerName} em definitivo`,
          subtitle: `A torcida pediu, a diretoria atendeu: o ${noun} agora é 100% do clube!`,
          p1: `Não tinha como deixar escapar! O ${buyerName} exerceu a opção de compra, pagou ${feeFull} ao ${origin} e garantiu ${playerName} em definitivo no elenco!`,
        },
      ],
      lance: [
        {
          title: `CRAVADO! ${buyerName} ativa cláusula e compra ${playerName} por ${feeShort}`,
          subtitle: `Destaque no empréstimo faz clube fechar acordo definitivo com o ${origin}.`,
          p1: `O ${buyerName} abriu o cofre e comprou ${playerName} em definitivo junto ao ${origin} por ${feeFull}, encerrando qualquer dúvida sobre o futuro do ${noun}.`,
        },
      ],
      tnt: [
        {
          title: `PERMANÊNCIA GARANTIDA! ${buyerName} compra ${playerName} em definitivo`,
          subtitle: `Operação de ${feeShort} com o ${origin} consolida peça importante do elenco.`,
          p1: `História que continua! O ${buyerName} exerceu a opção de compra por ${feeFull} junto ao ${origin} e assegurou ${playerName} em definitivo para ${sector}.`,
        },
      ],
    });
    return {
      kicker: 'COMPRA DEFINITIVA',
      source: outlet.name,
      clubIds,
      facts: [
        {label:'OPERAÇÃO', value:feeShort},
        {label:'CLUBE ANTERIOR', value:origin},
        {label:'POSIÇÃO', value:position},
        ...(ovr ? [{label:'NÍVEL', value:`OVR ${ovr}`}] : []),
      ],
      title: copy.title,
      subtitle: copy.subtitle,
      body: `${copy.p1}\n\n${profileLine}`,
    };
  }

  // Compra definitiva (user_buy, user_sell ou ai_transfer)
  const kicker = isBlockbuster
    ? 'BOMBA NO MERCADO'
    : isMajor
    ? 'REFORÇO DE PESO'
    : isYoung
    ? 'APOSTA NO MERCADO'
    : 'MERCADO DA BOLA';

  const copy = kind === 'user_sell'
    ? pickByOutlet(seed, outlet, {
        ge: [
          {
            title: `${origin} acerta a venda de ${playerName} para o ${buyerName} por ${feeShort}`,
            subtitle: `Negócio fechado ${pay} reforça o caixa do ${origin} na janela.`,
            p1: `${origin} e ${buyerName} concluíram a transferência em definitivo de ${playerName}. O acordo foi fechado em ${feeFull}, pagos ${pay}.`,
            p2: `O ${noun} se despede do elenco e já segue para se apresentar ao novo clube, onde chega para reforçar ${sector}.`,
          },
          {
            title: `Venda confirmada: ${playerName} deixa o ${origin} rumo ao ${buyerName}`,
            subtitle: `Transferência rende ${feeFull} (${pay}) aos cofres do clube.`,
            p1: `O ${origin} oficializou a negociação em definitivo de ${playerName} com o ${buyerName}. Os valores chegam a ${feeFull}, acertados ${pay}.`,
            p2: `Com a saída definida, a comissão técnica já estuda reposição interna ou nova investida na janela.`,
          },
        ],
        uol: [
          {
            title: `Negócio fechado: ${origin} vende ${playerName} ao ${buyerName} em acordo de ${feeShort}`,
            subtitle: `Diretoria aceita investida (${pay}) e garante fôlego financeiro para novas buscas.`,
            p1: `Após avaliar o cenário financeiro e o interesse do ${buyerName}, o ${origin} bateu o martelo pela venda de ${playerName} por ${feeFull} (${pay}).`,
            p2: `A saída abre espaço na folha e dá margem para a diretoria voltar ao mercado em busca de reposição para ${sector}.`,
          },
        ],
        espn: [
          {
            title: `${buyerName} fecha a compra de ${playerName} junto ao ${origin} por ${feeShort}`,
            subtitle: `Transferência concluída ${pay} movimenta o elenco das duas equipes.`,
            p1: `Em operação avaliada em ${feeFull} (${pay}), o ${origin} negociou ${playerName} em definitivo com o ${buyerName}.`,
            p2: `Enquanto o ${buyerName} ganha qualidade imediata para ${sector}, o ${origin} capitaliza e reorganiza sua rotação.`,
          },
        ],
        cazetv: [
          {
            title: `FOI PRO ${buyerName.toUpperCase()}! ${origin} vende ${playerName} por ${feeShort}`,
            subtitle: `Negócio fechado ${pay} — entrou uma bolada no caixa, mas a saída dá o que falar!`,
            p1: `Pintou despedida no vestiário! O ${origin} aceitou a proposta do ${buyerName} e fechou a venda de ${playerName} por ${feeFull}, pagos ${pay}.`,
            p2: `Agora fica a expectativa na torcida: a grana entrou, será que a diretoria já tem um substituto engatilhado pra ${sector}?`,
          },
        ],
        lance: [
          {
            title: `MARTELO BATIDO! ${buyerName} compra ${playerName} do ${origin} por ${feeShort}`,
            subtitle: `Acordo selado ${pay} encerra passagem do ${noun} pelo clube.`,
            p1: `Está oficializado: ${playerName} deixa o ${origin} e é o novo jogador do ${buyerName}. A transferência saiu por ${feeFull}, ${pay}.`,
            p2: `Com o dinheiro em caixa, o ${origin} já observa alternativas no mercado para não perder força em ${sector}.`,
          },
        ],
        tnt: [
          {
            title: `DESPEDIDA CONFIRMADA! ${playerName} deixa o ${origin} e reforça o ${buyerName}`,
            subtitle: `Operação de ${feeFull} (${pay}) encerra ciclo do ${noun} no clube.`,
            p1: `O ciclo de ${playerName} no ${origin} chegou ao fim. O clube acertou a venda definitiva ao ${buyerName} por ${feeFull}, acertados ${pay}.`,
            p2: `O ${noun} parte para um novo desafio enquanto o ${origin} reforça o caixa para a sequência da temporada.`,
          },
        ],
      })
    : pickByOutlet(seed, outlet, {
        ge: [
          {
            title: isBlockbuster
              ? `${buyerName} acerta a contratação de ${playerName} junto ao ${origin} por ${feeShort}`
              : `${buyerName} anuncia ${playerName}, ex-${origin}; veja valores`,
            subtitle: `Acordo de ${feeFull} (${pay}) reforça ${sector} para a sequência da temporada.`,
            p1: `O ${buyerName} oficializou a contratação de ${playerName} junto ao ${origin}. Segundo apuração do ge, o negócio foi fechado em ${feeFull}, com pagamento ${pay}.`,
            p2: profileLine,
          },
          {
            title: `${buyerName} fecha compra definitiva de ${playerName} por ${feeShort}`,
            subtitle: `${noun[0].toUpperCase()+noun.slice(1)} deixa o ${origin} e assina para reforçar ${sector}.`,
            p1: `As diretorias de ${buyerName} e ${origin} concluíram os últimos trâmites pela venda de ${playerName}. O acordo envolve ${feeFull} (${pay}).`,
            p2: profileLine,
          },
        ],
        uol: [
          {
            title: isBlockbuster
              ? `${buyerName} abre os cofres por ${playerName} e paga ${feeShort} ao ${origin}`
              : `Bastidores: ${buyerName} supera concorrência e fecha com ${playerName} por ${feeShort}`,
            subtitle: `Investimento ${pay} mostra ambição da diretoria e aumenta a cobrança por resultado.`,
            p1: `Em uma cartada forte nos bastidores, o ${buyerName} acertou a compra de ${playerName} junto ao ${origin} por ${feeFull}, pagos ${pay}.`,
            p2: `${profileLine} A diretoria aposta alto no impacto do reforço dentro e fora de campo.`,
          },
          {
            title: `Aposta alta: ${buyerName} tira ${playerName} do ${origin} em negócio de ${feeShort}`,
            subtitle: `Clube investe forte (${pay}) e eleva a régua de exigência na temporada.`,
            p1: `Depois de dias de costura nos bastidores, o ${buyerName} convenceu o ${origin} a liberar ${playerName} por ${feeFull} (${pay}).`,
            p2: profileLine,
          },
        ],
        espn: [
          {
            title: isBlockbuster
              ? `Mercado em alta: ${buyerName} investe ${feeShort} e tira ${playerName} do ${origin}`
              : `${buyerName} reforça ${sector} com a contratação de ${playerName}`,
            subtitle: `Operação de ${feeFull} (${pay}) eleva o nível técnico da equipe no campeonato.`,
            p1: `O ${buyerName} concluiu a contratação em definitivo de ${playerName}, ex-${origin}, em acordo firmado por ${feeFull} (${pay}).`,
            p2: `${profileLine} A movimentação altera o patamar competitivo do elenco para o restante da temporada.`,
          },
          {
            title: `Reforço técnico: ${buyerName} acerta compra de ${playerName} por ${feeShort}`,
            subtitle: `Ex-${origin} chega para qualificar ${sector} na sequência do ano.`,
            p1: `O ${buyerName} confirmou a chegada de ${playerName} junto ao ${origin} por ${feeFull} (${pay}), atendendo a um pedido direto por mais qualidade em ${sector}.`,
            p2: profileLine,
          },
        ],
        cazetv: [
          {
            title: isBlockbuster
              ? `ALÔ, TORCEDOR! ${buyerName} fecha com ${playerName} por ${feeShort} e incendeia o mercado`
              : `É OFICIAL, RAPAZIADA! ${buyerName} fecha com ${playerName} junto ao ${origin}`,
            subtitle: `Negócio de ${feeFull} (${pay}) já faz a arquibancada sonhar alto nesta temporada!`,
            p1: isBlockbuster
              ? `PARA TUDO! O ${buyerName} não brincou em serviço, botou ${feeFull} na mesa (${pay}) e arrancou ${playerName} do ${origin}!`
              : `Reforço confirmado na área! O ${buyerName} se acertou com o ${origin} por ${feeFull} (${pay}) e anunciou ${playerName} pro restante da temporada.`,
            p2: profileLine,
          },
          {
            title: isBlockbuster
              ? `QUE CONTRATAÇÃO! ${buyerName} tira ${playerName} do ${origin} por ${feeShort}`
              : `TÁ NO ELENCO! ${buyerName} anuncia ${playerName} e agita a janela`,
            subtitle: `Acordo selado em ${feeFull} (${pay}) — a torcida já tá contando os dias pra estreia!`,
            p1: `O mercado da bola pegou fogo! ${buyerName} e ${origin} apertaram as mãos por ${feeFull} (${pay}) e ${playerName} é a nova cara de ${sector}!`,
            p2: profileLine,
          },
        ],
        lance: [
          {
            title: isBlockbuster
              ? `BOMBA! ${buyerName} fecha com ${playerName} em negócio de ${feeShort}`
              : `FECHOU! ${buyerName} contrata ${playerName} junto ao ${origin} por ${feeShort}`,
            subtitle: `Clube vence queda de braço, paga ${feeFull} (${pay}) e agita o mercado da bola.`,
            p1: `Martelo batido no mercado da bola! O ${buyerName} anunciou ${playerName}, tirando o ${noun} do ${origin} por ${feeFull}, acertados ${pay}.`,
            p2: profileLine,
          },
          {
            title: `NOVO REFORÇO! ${buyerName} paga ${feeShort} ao ${origin} por ${playerName}`,
            subtitle: `Diretoria acelera na janela (${pay}) e entrega opção de peso para ${sector}.`,
            p1: `Está assinado! O ${buyerName} acertou a compra de ${playerName} com o ${origin} por ${feeFull} (${pay}) e já prepara a apresentação do ${noun}.`,
            p2: profileLine,
          },
        ],
        tnt: [
          {
            title: isBlockbuster
              ? `MERCADO EM CHAMAS! ${buyerName} anuncia ${playerName} por ${feeShort}`
              : `REFORÇO DE PESO! ${buyerName} acerta a chegada de ${playerName}`,
            subtitle: `Operação de ${feeFull} (${pay}) com o ${origin} manda recado claro aos rivais.`,
            p1: `O ${buyerName} deu um passo grandioso na janela e oficializou a contratação de ${playerName}, ex-${origin}, por ${feeFull} (${pay}).`,
            p2: profileLine,
          },
          {
            title: `CHEGOU PRA DECIDIR! ${buyerName} fecha com ${playerName} por ${feeShort}`,
            subtitle: `Ex-${origin} desembarca após acordo de ${feeFull} (${pay}) para elevar o nível do grupo.`,
            p1: `A janela ganhou um novo protagonista: o ${buyerName} fechou com ${playerName} junto ao ${origin} por ${feeFull} (${pay}).`,
            p2: profileLine,
          },
        ],
      });

  const facts: NewsFact[] = [
    {label:'VALOR', value:feeShort},
    {label:'PAGAMENTO', value:installments && installments > 1 ? `${installments}x parcelas` : 'À vista'},
    {label:'POSIÇÃO', value:position},
    ...(age ? [{label:'IDADE', value:`${age} anos`}] : []),
    {label:kind === 'user_sell' ? 'DESTINO' : 'ORIGEM', value:kind === 'user_sell' ? buyerName : origin},
  ];

  const quote: NewsQuote | undefined = (kind === 'user_buy' || isBlockbuster)
    ? {
        text: outlet.id === 'cazetv'
          ? pick(seed, [
              `Tô feliz demais de chegar ao ${buyerName}! Já senti o calor da torcida e quero entrar em campo logo pra corresponder.`,
              `Quando o ${buyerName} chamou, nem pensei duas vezes. Quero retribuir esse carinho dentro de campo!`,
            ])
          : isBlockbuster
          ? pick(seed, [
              `Chego ao ${buyerName} muito motivado pelo projeto. Sei do peso desta camisa e quero corresponder dentro de campo desde o primeiro jogo.`,
              `É um desafio enorme defender o ${buyerName}. Venho com fome de títulos e pronto para assumir responsabilidade.`,
            ])
          : pick(seed, [
              `Agradeço a confiança da diretoria do ${buyerName}. Venho trabalhar forte para ajudar o grupo nos objetivos da temporada.`,
              `Estou muito feliz com o acerto e ansioso para trabalhar com meus novos companheiros no ${buyerName}.`,
            ]),
        author: `${playerName}, novo reforço do ${buyerName}`,
      }
    : undefined;

  return {
    kicker,
    source: outlet.name,
    clubIds,
    facts,
    quote,
    title: copy.title,
    subtitle: copy.subtitle,
    body: `${copy.p1}\n\n${copy.p2}`,
  };
}

export function buildIncomingOfferStory(input:{
  fromClubName: string;
  fromClubId: string;
  userTeamId: string;
  playerName: string;
  position: string;
  ovr: number;
  amount: number;
  installments: number;
  isLoan?: boolean;
  round: number;
}):BuiltStory {
  const {fromClubName, fromClubId, userTeamId, playerName, position, ovr, amount, installments, isLoan, round} = input;
  const seed = `offer-${fromClubId}-${playerName}-${round}-${amount}`;
  const noun = roleNoun(position);
  const feeShort = fmtMillions(amount);
  const feeFull = fmtMillionsFull(amount);
  const pay = paymentLabel(installments);
  const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'lance', 'tnt', 'cazetv']);

  if (isLoan) {
    const copy = pickByOutlet(seed, outlet, {
      ge: [{
        title: `${fromClubName} faz proposta de empréstimo por ${playerName}`,
        subtitle: `Clube interessado oferece ${feeFull} até o fim da temporada e assume 100% dos salários.`,
        p1: `O ${fromClubName} formalizou uma proposta pelo empréstimo de ${playerName} até o fim do ano, com compensação de ${feeFull} e pagamento integral dos salários.`,
      }],
      uol: [{
        title: `Proposta na mesa: ${fromClubName} tenta empréstimo de ${playerName}`,
        subtitle: `Oferta de ${feeShort} com salários pagos pelo interessado coloca diretoria para decidir.`,
        p1: `De olho em reforçar o elenco sem grande desembolso, o ${fromClubName} procurou o clube com proposta de ${feeFull} pelo empréstimo de ${playerName} até dezembro.`,
      }],
      espn: [{
        title: `${fromClubName} envia oferta de empréstimo pelo ${noun} ${playerName}`,
        subtitle: `Pacote prevê ${feeShort} de taxa e cobertura total dos vencimentos.`,
        p1: `O ${fromClubName} apresentou proposta oficial de empréstimo por ${playerName} (OVR ${ovr}), oferecendo ${feeFull} e assumindo integralmente a folha do atleta.`,
      }],
      cazetv: [{
        title: `PINTARAM NO PEDAÇO! ${fromClubName} quer levar ${playerName} por empréstimo`,
        subtitle: `Os caras ofereceram ${feeShort} e ainda pagam o salário inteiro até o fim do ano!`,
        p1: `Chegou mensagem na diretoria! O ${fromClubName} tá de olho em ${playerName} e mandou oferta de ${feeFull} pelo empréstimo até o encerramento da temporada, bancando 100% do salário.`,
      }],
      lance: [{
        title: `DE OLHO! ${fromClubName} oferece ${feeShort} pelo empréstimo de ${playerName}`,
        subtitle: `Interessado assume folha integral do ${noun} e aguarda resposta.`,
        p1: `O ${fromClubName} avançou pelo empréstimo de ${playerName} e colocou ${feeFull} na mesa, além de arcar com todo o salário até o fim do ano.`,
      }],
      tnt: [{
        title: `INVESTIDA NO MERCADO! ${fromClubName} tenta empréstimo de ${playerName}`,
        subtitle: `Proposta de ${feeFull} com salário pago pelo destino aguarda aval da diretoria.`,
        p1: `O ${fromClubName} oficializou o interesse em ${playerName} com oferta de empréstimo por ${feeFull} até o término da temporada.`,
      }],
    });
    return {
      kicker: 'PROPOSTA DE EMPRÉSTIMO',
      source: outlet.name,
      clubIds: [fromClubId, userTeamId],
      facts: [
        {label:'INTERESSADO', value:fromClubName},
        {label:'TAXA', value:feeShort},
        {label:'SALÁRIOS', value:'100% comprador'},
        {label:'POSIÇÃO', value:position},
      ],
      title: copy.title,
      subtitle: copy.subtitle,
      body: `${copy.p1}\n\nAgora cabe a você decidir se libera o ${noun} (OVR ${ovr}) para ganhar rodagem e aliviar a folha ou se segura o atleta no grupo.`,
    };
  }

  const copy = pickByOutlet(seed, outlet, {
    ge: [
      {
        title: `${fromClubName} faz proposta de ${feeShort} para contratar ${playerName}`,
        subtitle: `Oferta oficial (${pay}) já está nas mãos da diretoria aguardando resposta.`,
        p1: `O ${fromClubName} oficializou uma proposta de ${feeFull}, com pagamento ${pay}, pela contratação definitiva de ${playerName}.`,
      },
      {
        title: `${fromClubName} formaliza oferta por ${playerName}; valores chegam a ${feeShort}`,
        subtitle: `Negócio (${pay}) agora depende da resposta do clube na janela.`,
        p1: `O ${fromClubName} enviou proposta oficial à diretoria para tirar ${playerName} em definitivo por ${feeFull} (${pay}).`,
      },
    ],
    uol: [{
      title: `Assédio no mercado: ${fromClubName} coloca ${feeShort} na mesa por ${playerName}`,
      subtitle: `Investida (${pay}) testa o poder de retenção da diretoria na janela.`,
      p1: `Disposto a tirar ${playerName} do elenco, o ${fromClubName} enviou oferta oficial de ${feeFull} (${pay}) e aguarda posicionamento da diretoria.`,
    }],
    espn: [{
      title: `${fromClubName} formaliza oferta de ${feeShort} pelo ${noun} ${playerName}`,
      subtitle: `Proposta definitiva (${pay}) pressiona o planejamento do elenco.`,
      p1: `O ${fromClubName} apresentou proposta oficial de ${feeFull}, pagos ${pay}, para adquirir os direitos de ${playerName} (OVR ${ovr}).`,
    }],
    cazetv: [
      {
        title: `OLHA A PROPOSTA! ${fromClubName} oferece ${feeShort} pra levar ${playerName}`,
        subtitle: `Oferta de ${feeFull} (${pay}) chegou quente na mesa — vende ou segura?`,
        p1: `O telefone tocou forte na diretoria! O ${fromClubName} veio com tudo por ${playerName} e colocou ${feeFull} (${pay}) na mesa pra levar o ${noun} em definitivo.`,
      },
      {
        title: `TÃO DE OLHO NO ELENCO! ${fromClubName} oferece ${feeShort} por ${playerName}`,
        subtitle: `Chegou proposta (${pay}) e a decisão tá nas suas mãos!`,
        p1: `O ${fromClubName} resolveu abrir a carteira e mandou ${feeFull} (${pay}) pra tentar tirar ${playerName} agora mesmo.`,
      },
    ],
    lance: [{
      title: `OFERTA NA MESA! ${fromClubName} oferece ${feeShort} por ${playerName}`,
      subtitle: `Clube rival tenta contratação definitiva (${pay}) e espera resposta.`,
      p1: `O ${fromClubName} abriu a carteira e mandou proposta oficial de ${feeFull} (${pay}) para tirar ${playerName} nesta janela.`,
    }],
    tnt: [{
      title: `PROPOSTA PESADA! ${fromClubName} quer ${playerName} e oferece ${feeShort}`,
      subtitle: `Negociação definitiva (${pay}) pode mexer diretamente com a base titular.`,
      p1: `O ${fromClubName} fez uma investida firme por ${playerName}, apresentando oferta de ${feeFull} (${pay}) para fechar em definitivo.`,
    }],
  });

  return {
    kicker: amount >= 25 ? 'PROPOSTA MILIONÁRIA' : 'PROPOSTA NA MESA',
    source: outlet.name,
    clubIds: [fromClubId, userTeamId],
    facts: [
      {label:'INTERESSADO', value:fromClubName},
      {label:'OFERTA', value:feeShort},
      {label:'PAGAMENTO', value:installments > 1 ? `${installments}x parcelas` : 'À vista'},
      {label:'ATLETA', value:`${position} · OVR ${ovr}`},
    ],
    title: copy.title,
    subtitle: copy.subtitle,
    body: `${copy.p1}\n\nAvalie se o pacote compensa a perda do ${noun} (OVR ${ovr}) neste momento ou se vale recusar para manter o time competitivo.`,
  };
}

export function buildMatchStory(input:{
  userTeamName: string;
  userTeamId: string;
  opponentName: string;
  opponentShort: string;
  opponentId?: string;
  isHome: boolean;
  result: 'V' | 'E' | 'D';
  score: string;
  userGoals: number;
  oppGoals: number;
  round: number;
  leagueName: string;
  points?: number;
  position: number;
  goalScorers: string[];
}):BuiltStory {
  const {
    userTeamName, userTeamId, opponentName, opponentShort, opponentId,
    isHome, result, score, userGoals, oppGoals, round, leagueName, points, position, goalScorers,
  } = input;
  const seed = `match-${round}-${userTeamId}-${opponentShort}-${score}`;
  const outlet = pickOutlet(seed, ['ge', 'cazetv', 'espn', 'uol', 'tnt', 'lance'], leagueName);
  const diff = Math.abs(userGoals - oppGoals);
  const venue = isHome ? 'em casa' : 'fora de casa';
  const clubIds = opponentId
    ? (isHome ? [userTeamId, opponentId] : [opponentId, userTeamId])
    : [userTeamId];

  let kicker = 'PÓS-JOGO';
  let title = '';
  let lead = '';

  if (result === 'V') {
    if (diff >= 3) {
      kicker = 'GOLEADA NA RODADA';
      const c = pickByOutlet(seed, outlet, {
        ge: [
          {
            title: `${userTeamName} goleia o ${opponentName} por ${score} pela ${round}ª rodada`,
            lead: `Com superioridade do início ao fim ${venue}, o ${userTeamName} construiu um placar elástico diante do ${opponentName} e confirmou os três pontos.`,
          },
          {
            title: `Sem sustos, ${userTeamName} aplica ${score} no ${opponentName}`,
            lead: `Dominante ${venue}, o ${userTeamName} controlou o ritmo da partida e não deu chance de reação ao ${opponentName}.`,
          },
        ],
        uol: [
          {
            title: `${userTeamName} atropela o ${opponentName} por ${score} e dá resposta forte na ${leagueName}`,
            lead: `Sem dar margem para reação do ${opponentName}, o ${userTeamName} dominou as ações ${venue} e aplicou uma goleada contundente na ${round}ª rodada.`,
          },
          {
            title: `Superioridade incontestável: ${userTeamName} passa por cima do ${opponentName} (${score})`,
            lead: `A atuação de autoridade ${venue} reforça a confiança do trabalho e amplia a margem de tranquilidade no clube.`,
          },
        ],
        espn: [
          {
            title: `Domínio total: ${userTeamName} aplica ${score} sobre o ${opponentName}`,
            lead: `Com volume ofensivo alto e eficiência nas finalizações ${venue}, o ${userTeamName} não deu chances ao ${opponentName} pela ${round}ª rodada.`,
          },
          {
            title: `Atuação de manual: ${userTeamName} goleia o ${opponentName} por ${score}`,
            lead: `Impondo ritmo intenso e transições rápidas ${venue}, o ${userTeamName} transformou superioridade em placar dilatado.`,
          },
        ],
        cazetv: [
          {
            title: `QUE PASSADA DE CARRO! ${userTeamName} amassa o ${opponentName} por ${score}`,
            lead: `Não deu nem pro cheiro! Jogando ${venue}, o ${userTeamName} sobrou em campo, fez a festa da torcida e aplicou um ${score} categórico no ${opponentName}!`,
          },
          {
            title: `VIROU PASSEIO! ${userTeamName} mete ${score} no ${opponentName} e dá show`,
            lead: `Quem viu, viu! O ${userTeamName} entrou ligado no 220V ${venue} e não tomou conhecimento do ${opponentName} na ${round}ª rodada!`,
          },
          {
            title: `BAILE EM CAMPO! ${userTeamName} atropela o ${opponentName} (${score})`,
            lead: `Foi um verdadeiro recital ${venue}: o ${userTeamName} sobrou demais e saiu de campo sob aplausos da torcida!`,
          },
        ],
        lance: [
          {
            title: `ATROPELO! ${userTeamName} não toma conhecimento do ${opponentName} e faz ${score}`,
            lead: `Atuação de gala ${venue}: o ${userTeamName} passou por cima do ${opponentName} sem piedade e saiu ovacionado na ${round}ª rodada.`,
          },
          {
            title: `CHUVA DE GOLS! ${userTeamName} goleia o ${opponentName} por ${score}`,
            lead: `Com ataque inspirado ${venue}, o ${userTeamName} resolveu o jogo com autoridade e empolgou a torcida.`,
          },
        ],
        tnt: [
          {
            title: `NOITE DE GALA! ${userTeamName} dá espetáculo e goleia o ${opponentName} por ${score}`,
            lead: `Em apresentação memorável ${venue}, o ${userTeamName} impôs sua força sobre o ${opponentName} e deixou um recado claro para toda a ${leagueName}.`,
          },
          {
            title: `ESPETÁCULO! ${userTeamName} passa como um trator pelo ${opponentName} (${score})`,
            lead: `Uma atuação para ficar na memória do torcedor: ${venue}, o ${userTeamName} mostrou por que é temido na ${leagueName}.`,
          },
        ],
      });
      title = c.title; lead = c.lead;
    } else if (!isHome) {
      kicker = 'VITÓRIA FORA DE CASA';
      const c = pickByOutlet(seed, outlet, {
        ge: [
          {
            title: `${userTeamName} vence o ${opponentName} fora de casa por ${score}`,
            lead: `Eficiente longe dos seus domínios, o ${userTeamName} superou o ${opponentName} por ${score} pela ${round}ª rodada da ${leagueName}.`,
          },
          {
            title: `Visitante indigesto: ${userTeamName} bate o ${opponentName} (${score})`,
            lead: `Com atuação segura fora de casa, o ${userTeamName} soube neutralizar o ${opponentName} e garantiu mais três pontos.`,
          },
        ],
        uol: [
          {
            title: `Força como visitante: ${userTeamName} supera o ${opponentName} (${score}) fora de casa`,
            lead: `Mesmo sob pressão da torcida rival, o ${userTeamName} soube controlar o ritmo do jogo e arrancou três pontos valiosos diante do ${opponentName}.`,
          },
          {
            title: `Maturidade fora de casa: ${userTeamName} segura pressão e vence o ${opponentName}`,
            lead: `O triunfo por ${score} longe dos seus domínios mostra consistência competitiva do ${userTeamName} na ${leagueName}.`,
          },
        ],
        espn: [
          {
            title: `Eficiência fora de casa: ${userTeamName} bate o ${opponentName} por ${score}`,
            lead: `Com boa organização sem a bola e precisão nos momentos decisivos, o ${userTeamName} venceu o ${opponentName} como visitante na ${round}ª rodada.`,
          },
          {
            title: `Estratégia funciona e ${userTeamName} vence o ${opponentName} como visitante (${score})`,
            lead: `Controlando os espaços e aproveitando as chances criadas, o ${userTeamName} saiu de campo com vitória importante fora de casa.`,
          },
        ],
        cazetv: [
          {
            title: `JOGOU MUITO FORA! ${userTeamName} silencia o ${opponentName} e vence por ${score}`,
            lead: `Sem medo da pressão fora de casa! O ${userTeamName} bateu no peito, derrotou o ${opponentName} por ${score} e volta pra casa com três pontos na bagagem!`,
          },
          {
            title: `VISITANTE CHATO! ${userTeamName} vai à casa do ${opponentName} e leva o ${score}`,
            lead: `Que personalidade! Jogando fora, o ${userTeamName} não se intimidou, segurou o tranco e saiu comemorando os três pontos!`,
          },
        ],
        lance: [
          {
            title: `VITÓRIA DE PESO! ${userTeamName} derruba o ${opponentName} fora por ${score}`,
            lead: `Personalidade de sobra como visitante: o ${userTeamName} foi até a casa do ${opponentName} e saiu com triunfo importante por ${score}.`,
          },
          {
            title: `BRILHOU FORA! ${userTeamName} supera o ${opponentName} (${score})`,
            lead: `Com postura firme longe de seus domínios, o ${userTeamName} arrancou três pontos preciosos na ${round}ª rodada.`,
          },
        ],
        tnt: [
          {
            title: `TRIUNFO GIGANTE! ${userTeamName} vence o ${opponentName} fora de casa (${score})`,
            lead: `Em batalha intensa longe de seus domínios, o ${userTeamName} mostrou maturidade para bater o ${opponentName} por ${score}.`,
          },
          {
            title: `PERSONALIDADE DE CAMPEÃO! ${userTeamName} derrota o ${opponentName} fora (${score})`,
            lead: `Superando a atmosfera adversária, o ${userTeamName} fez grande jogo fora de casa e somou três pontos de ouro.`,
          },
        ],
      });
      title = c.title; lead = c.lead;
    } else {
      kicker = 'VITÓRIA EM CASA';
      const c = pickByOutlet(seed, outlet, {
        ge: [
          {
            title: `${userTeamName} vence o ${opponentName} por ${score} e soma três pontos`,
            lead: `Fazendo valer o mando de campo, o ${userTeamName} superou o ${opponentName} por ${score} na ${round}ª rodada da ${leagueName}.`,
          },
          {
            title: `Em casa, ${userTeamName} supera o ${opponentName} (${score}) pela ${round}ª rodada`,
            lead: `Com apoio da torcida, o ${userTeamName} construiu a vitória sobre o ${opponentName} e manteve o ritmo na competição.`,
          },
        ],
        uol: [
          {
            title: `${userTeamName} faz o dever de casa, bate o ${opponentName} (${score}) e ganha fôlego`,
            lead: `Diante de sua torcida, o ${userTeamName} confirmou o favoritismo como mandante e venceu o ${opponentName} por ${score}.`,
          },
          {
            title: `Mando respeitado: ${userTeamName} derrota o ${opponentName} por ${score}`,
            lead: `Sem desperdiçar pontos diante de sua torcida, o ${userTeamName} entregou o resultado esperado na ${round}ª rodada.`,
          },
        ],
        espn: [
          {
            title: `${userTeamName} controla o ${opponentName} em casa e vence por ${score}`,
            lead: `Sustentado por boa atuação coletiva em casa, o ${userTeamName} superou o ${opponentName} por ${score} na ${round}ª rodada.`,
          },
          {
            title: `Consistência em casa: ${userTeamName} supera o ${opponentName} (${score})`,
            lead: `Com domínio das ações na maior parte do confronto, o ${userTeamName} confirmou os três pontos diante do ${opponentName}.`,
          },
        ],
        cazetv: [
          {
            title: `DEVER DE CASA FEITO! ${userTeamName} bate o ${opponentName} por ${score}`,
            lead: `Com a arquibancada empurrando, o ${userTeamName} não vacilou, venceu o ${opponentName} por ${score} e garantiu mais três pontos na conta!`,
          },
          {
            title: `AQUI MANDA O ${userTeamName.toUpperCase()}! Vitória firme por ${score} sobre o ${opponentName}`,
            lead: `Em casa o recado tá dado! O ${userTeamName} fez a torcida sorrir e despacho o ${opponentName} na ${round}ª rodada!`,
          },
        ],
        lance: [
          {
            title: `MANDOU NO JOGO! ${userTeamName} vence o ${opponentName} por ${score}`,
            lead: `Forte diante da sua torcida, o ${userTeamName} superou o ${opponentName} por ${score} e sai em alta da ${round}ª rodada.`,
          },
          {
            title: `MAIS TRÊS NA CONTA! ${userTeamName} derrota o ${opponentName} (${score})`,
            lead: `Empurrado pela torcida, o ${userTeamName} fez boa partida e garantiu o triunfo sobre o ${opponentName}.`,
          },
        ],
        tnt: [
          {
            title: `FORÇA EM CASA! ${userTeamName} derrota o ${opponentName} por ${score}`,
            lead: `Com apoio da torcida do início ao fim, o ${userTeamName} se impôs sobre o ${opponentName} e comemorou grande vitória por ${score}.`,
          },
          {
            title: `FESTA NA ARQUIBANCADA! ${userTeamName} supera o ${opponentName} por ${score}`,
            lead: `Em noite inspirada diante do seu torcedor, o ${userTeamName} venceu o ${opponentName} e embalou na ${leagueName}.`,
          },
        ],
      });
      title = c.title; lead = c.lead;
    }
  } else if (result === 'E') {
    kicker = userGoals === 0 ? 'DUELO TRUNCADO' : 'TUDO IGUAL';
    const c = pickByOutlet(seed, outlet, {
      ge: [
        {
          title: userGoals === 0
            ? `${userTeamName} e ${opponentName} empatam sem gols pela ${round}ª rodada`
            : `${userTeamName} e ${opponentName} empatam por ${score} na ${leagueName}`,
          lead: userGoals === 0
            ? `Em partida fechada e de poucas brechas ${venue}, ${userTeamName} e ${opponentName} ficaram no ${score}.`
            : `Em duelo equilibrado ${venue}, ${userTeamName} e ${opponentName} dividiram os pontos com o placar de ${score}.`,
        },
        {
          title: `Um ponto para cada lado: ${userTeamName} e ${opponentName} ficam no ${score}`,
          lead: `Equipes alternaram bons momentos ${venue}, mas não conseguiram desempatar o confronto da ${round}ª rodada.`,
        },
      ],
      uol: [
        {
          title: `${userTeamName} fica no ${score} com o ${opponentName} e deixa pontos pelo caminho`,
          lead: `Com altos e baixos ao longo dos 90 minutos ${venue}, ${userTeamName} e ${opponentName} não saíram da igualdade em ${score}.`,
        },
        {
          title: `Empate amargo? ${userTeamName} e ${opponentName} ficam no ${score} pela ${round}ª rodada`,
          lead: `Mesmo buscando o resultado ${venue}, o ${userTeamName} esbarrou no ${opponentName} e somou apenas um ponto.`,
        },
      ],
      espn: [
        {
          title: `Equilíbrio marca empate por ${score} entre ${userTeamName} e ${opponentName}`,
          lead: `As duas equipes se alternaram no controle do jogo ${venue} e fecharam a ${round}ª rodada empatadas em ${score}.`,
        },
        {
          title: `Duelo parelho: ${userTeamName} e ${opponentName} dividem pontos (${score})`,
          lead: `Sem que nenhum dos lados conseguisse sustentar domínio pleno ${venue}, o empate por ${score} refletiu o equilíbrio em campo.`,
        },
      ],
      cazetv: [
        {
          title: userGoals === 0
            ? `FICOU NO ZERO! ${userTeamName} e ${opponentName} travam batalha sem gols`
            : `TUDO IGUAL NA RESENHA! ${userTeamName} e ${opponentName} empatam por ${score}`,
          lead: userGoals === 0
            ? `Jogo pegado, muita disputa e bola na rede que é bom, nada! ${userTeamName} e ${opponentName} ficaram no ${score} ${venue}.`
            : `Jogaço disputado ${venue}! Teve emoção dos dois lados, mas ${userTeamName} e ${opponentName} terminaram empatados em ${score}.`,
        },
        {
          title: `NINGUÉM CEDEU! ${userTeamName} e ${opponentName} fecham a conta no ${score}`,
          lead: `Partida truncada e cheia de briga por cada bola ${venue} termina com um pontinho pra cada lado.`,
        },
      ],
      lance: [
        {
          title: `TUDO IGUAL! ${userTeamName} e ${opponentName} empatam por ${score}`,
          lead: `Confronto quente pela ${round}ª rodada termina com um ponto para cada lado após o ${score} ${venue}.`,
        },
        {
          title: `EMPATE PEGADO! ${userTeamName} e ${opponentName} não saem do ${score}`,
          lead: `Os dois times lutaram pela vitória ${venue}, mas o placar teimou em ficar igualado na ${round}ª rodada.`,
        },
      ],
      tnt: [
        {
          title: `BATALHA SEM VENCEDOR! ${userTeamName} e ${opponentName} ficam no ${score}`,
          lead: `Em um embate intenso ${venue}, ${userTeamName} e ${opponentName} lutaram até o apito final e dividiram os pontos.`,
        },
        {
          title: `JOGO DURO! ${userTeamName} e ${opponentName} empatam por ${score}`,
          lead: `Ninguém baixou a guarda ${venue}: ${userTeamName} e ${opponentName} entregaram intensidade e ficaram na igualdade.`,
        },
      ],
    });
    title = c.title; lead = c.lead;
  } else {
    kicker = diff >= 3 ? 'NOITE PARA ESQUECER' : 'TROPEÇO NA RODADA';
    const c = pickByOutlet(seed, outlet, {
      ge: [
        {
          title: diff >= 3
            ? `${userTeamName} sofre goleada para o ${opponentName} (${score})`
            : `${userTeamName} perde para o ${opponentName} por ${score} na ${round}ª rodada`,
          lead: `Jogando ${venue}, o ${userTeamName} não conseguiu conter o ${opponentName} e saiu derrotado por ${score}.`,
        },
        {
          title: `${opponentName} vence o ${userTeamName} por ${score} pela ${leagueName}`,
          lead: `O ${userTeamName} teve dificuldades para criar chances claras ${venue} e acabou superado pelo ${opponentName}.`,
        },
      ],
      uol: [
        {
          title: diff >= 3
            ? `Vexame na rodada: ${userTeamName} cai por ${score} diante do ${opponentName}`
            : `Sinal de alerta: ${userTeamName} tropeça diante do ${opponentName} (${score})`,
          lead: `A derrota por ${score} ${venue} aumenta a pressão sobre o elenco do ${userTeamName}, que precisará reagir rapidamente na ${leagueName}.`,
        },
        {
          title: `Cobrança à vista: ${userTeamName} perde para o ${opponentName} (${score})`,
          lead: `A atuação abaixo do esperado ${venue} acende debate sobre ajustes táticos e rendimento do grupo.`,
        },
      ],
      espn: [
        {
          title: `${userTeamName} tem atuação abaixo e perde para o ${opponentName} por ${score}`,
          lead: `Sem conseguir impor seu plano de jogo ${venue}, o ${userTeamName} foi superado pelo ${opponentName} na ${round}ª rodada.`,
        },
        {
          title: `Falhas custam caro e ${userTeamName} cai diante do ${opponentName} (${score})`,
          lead: `O ${opponentName} aproveitou melhor os espaços concedidos ${venue} e impôs derrota ao ${userTeamName}.`,
        },
      ],
      cazetv: [
        {
          title: diff >= 3
            ? `DEU MUITO RUIM! ${userTeamName} leva ${score} do ${opponentName} em noite pra esquecer`
            : `TROPEÇOU! ${userTeamName} perde pro ${opponentName} (${score}) e liga o alerta`,
          lead: `Dia difícil pro torcedor! Jogando ${venue}, o ${userTeamName} não se encontrou em campo e acabou derrotado pelo ${opponentName} por ${score}.`,
        },
        {
          title: `NÃO ENCAIXOU! ${userTeamName} sai derrotado pelo ${opponentName} (${score})`,
          lead: `Hoje não foi o dia do ${userTeamName}: ${venue}, o ${opponentName} levou a melhor e deixou o clima mais tenso pra próxima rodada.`,
        },
      ],
      lance: [
        {
          title: diff >= 3
            ? `NOITE PARA ESQUECER! ${userTeamName} é goleado pelo ${opponentName} (${score})`
            : `REVÉS! ${userTeamName} cai diante do ${opponentName} por ${score}`,
          lead: `O ${userTeamName} bem que tentou ${venue}, mas esbarrou no ${opponentName} e saiu sem pontos da ${round}ª rodada.`,
        },
        {
          title: `TROPEÇO! ${userTeamName} perde para o ${opponentName} (${score})`,
          lead: `Sem conseguir furar a marcação adversária ${venue}, o ${userTeamName} saiu derrotado e precisa virar a página rápido.`,
        },
      ],
      tnt: [
        {
          title: `DERROTA DURA! ${userTeamName} é superado pelo ${opponentName} por ${score}`,
          lead: `Em noite complicada ${venue}, o ${userTeamName} sofreu o revés diante do ${opponentName} e precisa juntar os cacos para a próxima rodada.`,
        },
        {
          title: `GOLPE NA RODADA! ${opponentName} bate o ${userTeamName} por ${score}`,
          lead: `O ${userTeamName} lutou ${venue}, mas não conseguiu evitar a derrota diante do ${opponentName} na ${round}ª rodada.`,
        },
      ],
    });
    title = c.title; lead = c.lead;
  }

  const zoneNote = position === 1
    ? (outlet.id === 'cazetv' ? 'Mesmo com a maratona de jogos, o time segue firme na ponta da tabela!' : 'A equipe sustenta a liderança isolada da competição.')
    : position <= 4
    ? 'O resultado mantém o clube dentro do G4.'
    : position >= 17 && leagueName === 'Série A'
    ? 'A situação na tabela acende o sinal de alerta na luta contra o Z4.'
    : 'A comissão técnica já vira a chave de olho no próximo compromisso.';

  const tableParagraph = points !== undefined
    ? `Após a ${round}ª rodada, o clube soma ${points} ${points === 1 ? 'ponto' : 'pontos'} e ocupa a ${position}ª posição na ${leagueName}. ${zoneNote}`
    : zoneNote;

  const goalsParagraph = goalScorers.length
    ? `\n\nGols da partida · ${goalScorers.join(', ')}.`
    : '';

  const facts: NewsFact[] = [
    {label:'PLACAR', value:score},
    {label:'RODADA', value:`${round}ª · ${leagueName}`},
    {label:'POSIÇÃO', value:`${position}º lugar`},
    ...(points !== undefined ? [{label:'PONTOS', value:`${points} pts`}] : []),
  ];

  return {
    kicker,
    source: outlet.name,
    clubIds,
    facts,
    title,
    subtitle: `${leagueName} · ${isHome ? 'Mandante' : 'Visitante'} contra ${opponentName} · ${position}º colocado`,
    body: `${lead}\n\n${tableParagraph}${goalsParagraph}`,
  };
}

// ============================================================================
// NOVAS COBERTURAS DA LIGA — Giro da rodada, sequências e artilharia
// ============================================================================

export function buildRoundSpotlightStory(input:{
  homeName: string;
  homeId: string;
  awayName: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
  homePos: number;
  awayPos: number;
  round: number;
  leagueName: string;
}):BuiltStory {
  const {homeName, homeId, awayName, awayId, homeGoals, awayGoals, homePos, awayPos, round, leagueName} = input;
  const score = `${homeGoals}-${awayGoals}`;
  const diff = Math.abs(homeGoals - awayGoals);
  const seed = `spot-${round}-${homeId}-${awayId}-${score}`;
  const outlet = pickOutlet(seed, ['ge', 'cazetv', 'espn', 'uol', 'lance', 'tnt'], leagueName);
  const homeWon = homeGoals > awayGoals;
  const awayWon = awayGoals > homeGoals;
  const winner = homeWon ? homeName : awayName;
  const loser = homeWon ? awayName : homeName;
  const isTopClash = homePos <= 6 && awayPos <= 6;
  const isBlowout = diff >= 3;

  const kicker = isBlowout
    ? 'GIRO DA RODADA'
    : isTopClash
    ? 'DUELO DE TOPO'
    : 'DESTAQUE DA LIGA';

  const copy = isBlowout
    ? pickByOutlet(seed, outlet, {
        ge: [{
          title: `Giro da ${leagueName}: ${winner} goleia o ${loser} (${score}) na ${round}ª rodada`,
          p1: `Um dos placares mais chamativos da ${round}ª rodada veio do confronto entre ${homeName} e ${awayName}. Com domínio amplo, o ${winner} aplicou ${score} sobre o ${loser}.`,
        }],
        uol: [{
          title: `Recado aos rivais: ${winner} passa por cima do ${loser} (${score}) na ${leagueName}`,
          p1: `A goleada por ${score} no duelo entre ${homeName} e ${awayName} mexeu com o saldo de gols e acendeu o alerta entre os concorrentes diretos na ${leagueName}.`,
        }],
        espn: [{
          title: `Placar elástico na rodada: ${winner} impõe ${score} sobre o ${loser}`,
          p1: `No destaque estatístico da ${round}ª rodada da ${leagueName}, o ${winner} teve atuação contundente diante do ${loser} e fechou o duelo em ${score}.`,
        }],
        cazetv: [{
          title: `OLHA O QUE ROLOU NA RODADA! ${winner} aplica ${score} no ${loser}`,
          p1: `Se você piscou, perdeu! Na ${round}ª rodada da ${leagueName}, o ${winner} não teve dó do ${loser} e meteu um ${score} de respeito!`,
        }],
        lance: [{
          title: `CHUVA DE GOLS NA RODADA! ${winner} goleia o ${loser} por ${score}`,
          p1: `O ${winner} roubou a cena na ${round}ª rodada da ${leagueName} ao bater o ${loser} com placar elástico (${score}).`,
        }],
        tnt: [{
          title: `SHOW NA RODADA! ${winner} atropela o ${loser} (${score}) pela ${leagueName}`,
          p1: `Atuação de impacto no giro da ${round}ª rodada: o ${winner} não deu margem ao ${loser} e saiu de campo com um ${score} incontestável.`,
        }],
      })
    : isTopClash
    ? pickByOutlet(seed, outlet, {
        ge: [{
          title: homeWon || awayWon
            ? `Briga no topo: ${winner} bate o ${loser} (${score}) em confronto direto`
            : `Confronto direto no G6: ${homeName} e ${awayName} empatam por ${score}`,
          p1: `No duelo entre dois postulantes às primeiras posições da ${leagueName}, ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) protagonizaram um dos jogos mais aguardados da ${round}ª rodada.`,
        }],
        uol: [{
          title: homeWon || awayWon
            ? `Peso de seis pontos: ${winner} supera o ${loser} (${score}) na parte de cima`
            : `Tudo embolado no topo: ${homeName} e ${awayName} ficam no ${score}`,
          p1: `Em jogo com cara de decisão antecipada pela parte superior da tabela, ${homeName} e ${awayName} movimentaram diretamente a briga pelos primeiros lugares.`,
        }],
        espn: [{
          title: `Jogo grande na ${leagueName}: ${homeName} ${score} ${awayName} mexe com o G6`,
          p1: `O encontro entre ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) teve impacto direto na classificação da ${round}ª rodada.`,
        }],
        cazetv: [{
          title: homeWon || awayWon
            ? `JOGO DE SEIS PONTOS! ${winner} leva a melhor sobre o ${loser} (${score})`
            : `PEGOU FOGO NO TOPO! ${homeName} e ${awayName} empatam por ${score}`,
          p1: `Confronto de gente grande na ${leagueName}! ${homeName} e ${awayName} se enfrentaram valendo moral lá em cima e fecharam a conta em ${score}.`,
        }],
        lance: [{
          title: homeWon || awayWon
            ? `CHOQUE DE GIGANTES! ${winner} derrota o ${loser} (${score}) na briga pelo topo`
            : `TUDO IGUAL NO CLÁSSICO DO TOPO! ${homeName} e ${awayName} ficam no ${score}`,
          p1: `Valendo posição nobre na ${leagueName}, ${homeName} e ${awayName} fizeram duelo intenso pela ${round}ª rodada.`,
        }],
        tnt: [{
          title: `CONFRONTO DE ELITE! ${homeName} ${score} ${awayName} agita a ${leagueName}`,
          p1: `Clima de decisão na ${round}ª rodada: ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) mediram forças em duelo direto na parte de cima.`,
        }],
      })
    : pickByOutlet(seed, outlet, {
        ge: [{
          title: `Giro da ${round}ª rodada: ${homeName} ${score} ${awayName} movimenta a ${leagueName}`,
          p1: `Pela ${round}ª rodada da ${leagueName}, ${homeName} e ${awayName} protagonizaram duelo movimentado que terminou em ${score}.`,
        }],
        uol: [{
          title: `Pelo campeonato: ${homeName} ${score} ${awayName} mexe na tabela da ${leagueName}`,
          p1: `O placar de ${score} entre ${homeName} e ${awayName} trouxe reflexos diretos na classificação após a ${round}ª rodada.`,
        }],
        espn: [{
          title: `Resumo da rodada: ${homeName} e ${awayName} fecham em ${score}`,
          p1: `Em partida disputada pela ${round}ª rodada da ${leagueName}, ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) ficaram no ${score}.`,
        }],
        cazetv: [{
          title: `GIRO DA RODADA! ${homeName} ${score} ${awayName} agitou a ${leagueName}`,
          p1: `Enquanto a rodada pegava fogo, ${homeName} e ${awayName} entregaram um jogo movimentado com placar final de ${score}!`,
        }],
        lance: [{
          title: `NA RODADA: ${homeName} ${score} ${awayName} mexe com a ${leagueName}`,
          p1: `O encontro entre ${homeName} e ${awayName} na ${round}ª rodada terminou em ${score} e mexeu na classificação.`,
        }],
        tnt: [{
          title: `DESTAQUE DA ${round}ª RODADA! ${homeName} ${score} ${awayName}`,
          p1: `Muita disputa na ${leagueName}: ${homeName} e ${awayName} mediram forças em confronto que acabou em ${score}.`,
        }],
      });

  return {
    kicker,
    source: outlet.name,
    clubIds: [homeId, awayId],
    title: copy.title,
    subtitle: `${leagueName} · ${homeName} (${homePos}º) ${score} ${awayName} (${awayPos}º)`,
    body: `${copy.p1}\n\nCom o encerramento da ${round}ª rodada, o ${homeName} aparece na ${homePos}ª colocação, enquanto o ${awayName} ocupa o ${awayPos}º lugar.`,
  };
}

export function buildStreakStory(input:{
  clubName: string;
  clubId: string;
  kind: 'hot' | 'cold';
  count: number;
  position: number;
  leagueName: string;
  round: number;
}):BuiltStory {
  const {clubName, clubId, kind, count, position, leagueName, round} = input;
  const seed = `streak-${kind}-${clubId}-${round}-${count}`;
  const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'cazetv', 'lance', 'tnt'], leagueName);
  const hot = kind === 'hot';

  const copy = hot
    ? pickByOutlet(seed, outlet, {
        ge: [{
          title: `Embalado: ${clubName} chega a ${count} vitórias seguidas na ${leagueName}`,
          p1: `O ${clubName} atravessa grande fase na temporada. Com o resultado desta rodada, a equipe alcançou ${count} vitórias consecutivas e ocupa a ${position}ª posição.`,
        }],
        uol: [{
          title: `Momento de ouro: sequência de ${count} vitórias coloca o ${clubName} em evidência`,
          p1: `A arrancada de ${count} triunfos seguidos mudou o ambiente no ${clubName}, que hoje aparece em ${position}º lugar na ${leagueName} com confiança em alta.`,
        }],
        espn: [{
          title: `Consistência em números: ${clubName} emenda ${count} vitórias seguidas`,
          p1: `O aproveitamento recente coloca o ${clubName} entre os times mais regulares da ${leagueName}, com ${count} vitórias consecutivas e presença no ${position}º posto.`,
        }],
        cazetv: [{
          title: `NINGUÉM SEGURA! ${clubName} emenda ${count} vitórias seguidas e voa na tabela`,
          p1: `Alguém anota a placa! O ${clubName} chegou à ${count}ª vitória seguida na ${leagueName}, subiu a moral lá no teto e tá dando gosto de ver jogar!`,
        }],
        lance: [{
          title: `TÁ VOANDO! ${clubName} chega a ${count} vitórias consecutivas`,
          p1: `Em fase iluminada, o ${clubName} engatou ${count} triunfos seguidos na ${leagueName} e já aparece em ${position}º lugar.`,
        }],
        tnt: [{
          title: `ARRANCADA DE RESPEITO! ${clubName} soma ${count} vitórias seguidas`,
          p1: `O ${clubName} vive seu melhor momento no campeonato: são ${count} vitórias em sequência que colocam o clube em ${position}º na ${leagueName}.`,
        }],
      })
    : pickByOutlet(seed, outlet, {
        ge: [{
          title: `Jejum preocupa: ${clubName} completa ${count} jogos sem vencer na ${leagueName}`,
          p1: `O ${clubName} tenta reencontrar o caminho das vitórias após chegar a ${count} partidas consecutivas sem triunfar na ${leagueName}.`,
        }],
        uol: [{
          title: `Pressão nos bastidores: ${clubName} soma ${count} jogos sem vitória`,
          p1: `A sequência de ${count} rodadas sem vencer aumentou a cobrança interna no ${clubName}, atualmente na ${position}ª colocação da ${leagueName}.`,
        }],
        espn: [{
          title: `Queda de rendimento: ${clubName} chega a ${count} partidas sem vencer`,
          p1: `A oscilação recente custou posições ao ${clubName}, que ocupa o ${position}º lugar e busca ajustes para encerrar o jejum de ${count} jogos.`,
        }],
        cazetv: [{
          title: `SINAL AMARELO! ${clubName} chega a ${count} jogos sem vencer e torcida cobra`,
          p1: `O clima esquentou! Já são ${count} rodadas sem saber o que é vitória na ${leagueName} e a arquibancada começa a perder a paciência.`,
        }],
        lance: [{
          title: `ALERTA LIGADO! ${clubName} amarga jejum de ${count} jogos na ${leagueName}`,
          p1: `Sem vencer há ${count} partidas, o ${clubName} precisa reagir rápido para não se complicar na tabela.`,
        }],
        tnt: [{
          title: `MOMENTO DELICADO! ${clubName} busca resposta após ${count} jogos sem vitória`,
          p1: `A fase turbulenta já dura ${count} rodadas e coloca à prova a força mental do elenco do ${clubName}.`,
        }],
      });

  return {
    kicker: hot ? 'FASE ILUMINADA' : 'PRESSÃO NO CLUBE',
    source: outlet.name,
    clubIds: [clubId],
    title: copy.title,
    subtitle: hot
      ? `Sequência positiva consolida o time na ${position}ª colocação da ${leagueName}.`
      : `Jejum recente aumenta cobrança por reação imediata na ${leagueName}.`,
    body: `${copy.p1}\n\n${hot ? 'A comissão técnica trabalha para manter os pés no chão e sustentar a intensidade física nas próximas rodadas.' : 'Ajustes na escalação, gestão de cansaço e foco nos treinos serão fundamentais para virar a chave.'}`,
  };
}

export function buildTopScorerStory(input:{
  playerName: string;
  clubName: string;
  clubId: string;
  goals: number;
  matches: number;
  runnerUpName?: string;
  runnerUpGoals?: number;
  leagueName: string;
  round: number;
}):BuiltStory {
  const {playerName, clubName, clubId, goals, matches, runnerUpName, runnerUpGoals, leagueName, round} = input;
  const seed = `top-${round}-${clubId}-${playerName}-${goals}`;
  const outlet = pickOutlet(seed, ['ge', 'espn', 'cazetv', 'lance', 'tnt', 'uol'], leagueName);
  const avg = (goals / Math.max(1, matches)).toFixed(2).replace('.', ',');
  const chase = runnerUpName && runnerUpGoals !== undefined
    ? `Na perseguição direta aparece ${runnerUpName}, com ${runnerUpGoals} ${runnerUpGoals === 1 ? 'gol' : 'gols'}.`
    : 'A disputa pela chuteira de ouro promete esquentar nas próximas rodadas.';

  const copy = pickByOutlet(seed, outlet, {
    ge: [{
      title: `Artilharia da ${leagueName}: ${playerName}, do ${clubName}, lidera com ${goals} gols`,
      p1: `Com ${goals} gols em ${matches} partidas (média de ${avg} por jogo), ${playerName} é o principal goleador da ${leagueName} após a ${round}ª rodada.`,
    }],
    uol: [{
      title: `Faro de gol em alta: ${playerName} puxa a artilharia da ${leagueName} pelo ${clubName}`,
      p1: `Peça decisiva na campanha do ${clubName}, ${playerName} chegou a ${goals} gols em ${matches} jogos e dita o ritmo da corrida pela artilharia.`,
    }],
    espn: [{
      title: `Raio-X da artilharia: ${playerName} soma ${goals} gols e média de ${avg} por jogo`,
      p1: `Os números de ${playerName} pelo ${clubName} impressionam na ${leagueName}: são ${goals} bolas na rede em ${matches} atuações até a ${round}ª rodada.`,
    }],
    cazetv: [{
      title: `TÁ BROCANDO DEMAIS! ${playerName} comanda a artilharia da ${leagueName} com ${goals} gols`,
      p1: `Não pode dar espaço pro homem! ${playerName}, do ${clubName}, já meteu ${goals} gols em ${matches} jogos e lidera a artilharia com sobras!`,
    }],
    lance: [{
      title: `MATADOR! ${playerName} brilha pelo ${clubName} e lidera artilharia com ${goals} gols`,
      p1: `Em grande fase diante das redes, ${playerName} chegou à marca de ${goals} gols na ${leagueName} e puxa a fila dos goleadores.`,
    }],
    tnt: [{
      title: `HOMEM-GOL DA LIGA! ${playerName} soma ${goals} gols pelo ${clubName}`,
      p1: `Com faro apurado dentro da área, ${playerName} é o grande nome da artilharia da ${leagueName} após ${round} rodadas, somando ${goals} gols.`,
    }],
  });

  return {
    kicker: 'CORRIDA PELA ARTILHARIA',
    source: outlet.name,
    clubIds: [clubId],
    title: copy.title,
    subtitle: `${clubName} · ${goals} gols em ${matches} jogos (${avg}/partida)`,
    body: `${copy.p1}\n\n${chase}`,
  };
}

export function buildCupPreviewStory(stage:string, isFirst:boolean, userTeamId:string, opponentId?:string, opponentName?:string, cupName = 'Copa do Brasil'):BuiltStory {
  const clubIds = opponentId ? [userTeamId, opponentId] : [userTeamId];
  const seed = `cup-prev-${stage}-${userTeamId}-${opponentId ?? ''}`;
  const outlet = pickOutlet(seed, ['ge', 'cazetv', 'espn', 'uol', 'tnt', 'lance'], leagueFromCup(cupName));
  const opp = opponentName ? ` contra o ${opponentName}` : '';
  const copy = pickByOutlet(seed, outlet, {
    ge: [{
      title: `${cupName}: ${stage}${opp} abre semana decisiva no clube`,
      p1: `O foco se volta para a ${cupName} com o duelo da fase ${stage}${opp}.`,
    }],
    uol: [{
      title: `Clima de decisão: clube vira a chave para a ${cupName} (${stage})`,
      p1: `Com premiação alta e peso esportivo em jogo, o clube concentra forças no confronto da fase ${stage}${opp}.`,
    }],
    espn: [{
      title: `Pré-jogo ${cupName}: tudo pronto para a fase ${stage}${opp}`,
      p1: `A comissão técnica ajusta os últimos detalhes táticos para o encontro da fase ${stage}${opp} pela ${cupName}.`,
    }],
    cazetv: [{
      title: `CHEIRO DE MATA-MATA! Semana de ${cupName} (${stage}) promete pegar fogo`,
      p1: `Esquece o resto por um segundo: chegou a hora da ${cupName}! A fase ${stage}${opp} promete clima quente dentro e fora de campo.`,
    }],
    lance: [{
      title: `HORA DA VERDADE! ${cupName} agita bastidores para a fase ${stage}`,
      p1: `Atenção total no mata-mata nacional: o clube encara a fase ${stage}${opp} de olho na vaga e na premiação.`,
    }],
    tnt: [{
      title: `NOITE DE COPA À VISTA! Fase ${stage}${opp} coloca tudo em jogo`,
      p1: `O torneio mais democrático e emocionante volta ao centro das atenções com a fase ${stage}${opp} da ${cupName}.`,
    }],
  });
  return {
    kicker: 'CLIMA DE MATA-MATA',
    source: outlet.name,
    clubIds,
    facts: [
      {label:'FASE', value:stage},
      {label:'FORMATO', value:isFirst ? 'Jogo de ida' : 'Jogo decisivo'},
      ...(opponentName ? [{label:'ADVERSÁRIO', value:opponentName}] : []),
    ],
    title: copy.title,
    subtitle: isFirst
      ? 'Primeiro duelo da série eliminatória; vantagem construída agora pode pesar na volta.'
      : 'Vale vaga na próxima fase — qualquer detalhe pode definir a classificação.',
    body: [
      copy.p1,
      isFirst
        ? 'O confronto será decidido na volta, mas abrir vantagem ou segurar um bom placar logo na ida é prioridade da comissão técnica.'
        : 'Vale a classificação. Confira a condição física dos titulares, os suspensos e ajuste a escalação antes de ir a campo.',
    ].join('\n\n'),
  };
}

export function buildCupResultStory(input:{
  stage: string;
  firstLeg: boolean;
  advanced: boolean;
  summary: string;
  prize: number;
  userTeamId: string;
  opponentId?: string;
  cupName?: string;
}):BuiltStory {
  const {stage, firstLeg, advanced, summary, prize, userTeamId, opponentId, cupName = 'Copa do Brasil'} = input;
  const clubIds = opponentId ? [userTeamId, opponentId] : [userTeamId];
  const seed = `cup-res-${stage}-${userTeamId}-${opponentId ?? ''}`;
  const outlet = pickOutlet(seed, ['ge', 'cazetv', 'espn', 'uol', 'tnt', 'lance'], leagueFromCup(cupName));
  const title = firstLeg
    ? (outlet.id === 'cazetv'
        ? `PRIMEIRO ROUND FECHADO! Tudo aberto pra volta na ${cupName} (${stage})`
        : `Ida concluída na ${cupName} (${stage}): definição fica para a volta`)
    : advanced
    ? pickByOutlet(seed, outlet, {
        ge: [`Classificado: equipe avança na ${cupName} (${stage})`],
        uol: [`Vaga garantida e caixa reforçado: clube avança na ${cupName} (${stage})`],
        espn: [`Classificação confirmada na ${cupName} (${stage})`],
        cazetv: [`PASSOU DE FASE! Torcida faz a festa com classificação na ${cupName} (${stage})`],
        lance: [`VAGA CARIMBADA! Equipe avança na ${cupName} (${stage})`],
        tnt: [`CLASSIFICAÇÃO ÉPICA! Equipe segue viva na ${cupName} (${stage})`],
      })
    : pickByOutlet(seed, outlet, {
        ge: [`Eliminado: campanha termina na ${cupName} (${stage})`],
        uol: [`Queda na ${cupName} (${stage}) frustra planejamento e aumenta pressão`],
        espn: [`Fim de linha na ${cupName} (${stage})`],
        cazetv: [`FIM DO SONHO NA COPA! Equipe cai na fase ${stage} e foca no campeonato`],
        lance: [`ELIMINADO! Campanha na ${cupName} se encerra na fase ${stage}`],
        tnt: [`ADEUS À COPA! Equipe cai na fase ${stage} em noite dramática`],
      });
  const facts: NewsFact[] = [
    {label:'FASE', value:stage},
    {label:'SITUAÇÃO', value:firstLeg ? 'Aberto para a volta' : advanced ? 'Classificado' : 'Eliminado'},
    ...(prize > 0 ? [{label:'PREMIAÇÃO', value:fmtMillions(prize)}] : []),
  ];
  return {
    kicker: firstLeg ? `${cupName.toUpperCase()} · IDA` : advanced ? 'CLASSIFICAÇÃO NA COPA' : 'FIM DA LINHA NA COPA',
    source: outlet.name,
    clubIds,
    facts,
    title,
    subtitle: firstLeg
      ? 'Primeiros 90 minutos encerrados; vaga será decidida no jogo de volta.'
      : advanced
      ? (prize > 0 ? `Classificação garantida com premiação de ${fmtMillionsFull(prize)} nos cofres.` : 'Equipe segue viva na briga pelo título nacional.')
      : 'Equipe se despede do mata-mata e volta atenções para os pontos corridos.',
    body: [
      summary || `Confronto encerrado na ${cupName}.`,
      prize > 0
        ? `Pela campanha na fase, o clube embolsa uma premiação de ${fmtMillionsFull(prize)}, valor já creditado no orçamento da temporada.`
        : firstLeg
        ? 'A comissão técnica agora prepara o elenco para administrar o placar agregado na partida decisiva.'
        : 'Com o encerramento da participação na Copa, o foco total se volta à recuperação física e à campanha na liga.',
    ].join('\n\n'),
  };
}

export function buildInjuryStory(players:{name:string; position:string; reason:string; roundsLeft:number}[], userTeamId:string):BuiltStory {
  const single = players.length === 1;
  const first = players[0];
  const seed = `dm-${userTeamId}-${first.name}-${first.roundsLeft}`;
  const outlet = pickOutlet(seed, ['ge', 'uol', 'lance', 'espn']);
  const title = single
    ? pickByOutlet(seed, outlet, {
        ge: [`Departamento médico: ${first.name} sofre lesão e desfalca a equipe`],
        uol: [`Problema no elenco: ${first.name} vai ao DM e preocupa comissão técnica`],
        espn: [`Baixa médica: ${first.name} está fora por ${first.roundsLeft} ${first.roundsLeft===1?'rodada':'rodadas'}`],
        cazetv: [`QUE AZAR! ${first.name} se machuca e desfalca o time`],
        lance: [`BAIXA NO ELENCO! ${first.name} sofre lesão e vira desfalque`],
        tnt: [`ALERTA MÉDICO! ${first.name} desfalca o time nas próximas rodadas`],
      })
    : `Alerta no DM: ${players.length} jogadores entram no departamento médico`;
  return {
    kicker: 'BOLETIM MÉDICO',
    source: outlet.name,
    clubIds: [userTeamId],
    facts: single
      ? [
          {label:'ATLETA', value:first.name},
          {label:'DIAGNÓSTICO', value:first.reason},
          {label:'PREVISÃO', value:`${first.roundsLeft} ${first.roundsLeft===1?'rodada':'rodadas'}`},
        ]
      : [
          {label:'BAIXAS', value:`${players.length} atletas`},
          {label:'PRINCIPAL', value:first.name},
        ],
    title,
    subtitle: single
      ? `${first.reason} tira o ${roleNoun(first.position)} de combate por ${first.roundsLeft} ${first.roundsLeft===1?'rodada':'rodadas'}.`
      : 'Comissão técnica precisará reorganizar a escalação para os próximos compromissos.',
    body: [
      single
        ? `O departamento médico confirmou que ${first.name} (${first.position}) apresentou ${first.reason.toLowerCase()} e já iniciou tratamento no clube.`
        : `O departamento médico divulgou um boletim atualizado com ${players.length} novas baixas no elenco profissional:`,
      players.map(p => `• ${p.name} (${p.position}) · ${p.reason} · ${p.roundsLeft} ${p.roundsLeft===1?'rodada':'rodadas'} de recuperação.`).join('\n'),
      'Verifique as opções no banco e ajuste a equipe titular em Táticas antes da próxima partida.',
    ].join('\n\n'),
  };
}

export function buildSuspensionStory(banned:{name:string; position:string}[], userTeamId:string):BuiltStory {
  const single = banned.length === 1;
  const first = banned[0];
  return {
    kicker: 'SUSPENSÃO AUTOMÁTICA',
    source: 'Departamento de Futebol',
    clubIds: [userTeamId],
    facts: [
      {label:'SUSPENSOS', value:`${banned.length} ${single?'atleta':'atletas'}`},
      {label:'IMPACTO', value:'Fora do próximo jogo'},
    ],
    title: single
      ? `Desfalque disciplinar: ${first.name} cumpre suspensão na próxima rodada`
      : `Dor de cabeça na escalação: ${banned.length} jogadores estão suspensos`,
    subtitle: single
      ? `${roleNoun(first.position)[0].toUpperCase()+roleNoun(first.position).slice(1)} está fora do próximo compromisso e obriga mudança no time.`
      : 'Cartões acumulados ou expulsão tiram peças importantes da próxima partida.',
    body: [
      `Por questões disciplinares, ${banned.map(p => `${p.name} (${p.position})`).join(', ')} ${single ? 'está suspenso e não poderá atuar' : 'estão suspensos e não poderão atuar'} no próximo jogo.`,
      'Confira as opções de substituição em Táticas para manter o equilíbrio do time.',
    ].join('\n\n'),
  };
}

export function buildScoutReportStory(input:{
  playerName?: string;
  position?: string;
  age?: number;
  salary?:number;
  value?:number;
  expires?:string;
  knownOvr: number;
  estPotMin: number;
  estPotMax: number;
  scoutName: string;
  clubId?: string;
}):BuiltStory {
  const {playerName, position, age, knownOvr, estPotMin, estPotMax, scoutName, clubId} = input;
  const range = estPotMin === estPotMax ? String(estPotMin) : `${estPotMin}–${estPotMax}`;
  const highPot = estPotMax >= 84;
  return {
    kicker: highPot ? 'DESTAQUE OBSERVADO' : 'DOSSIÊ DE SCOUT',
    source: `Scout · ${scoutName}`,
    clubIds: clubId ? [clubId] : undefined,
    facts: [
      ...(position ? [{label:'POSIÇÃO', value:position}] : []),
      ...(age ? [{label:'IDADE', value:`${age} anos`}] : []),
      {label:'ATUAL', value:`OVR ${knownOvr}`},
      {label:'POTENCIAL', value:range},
      ...(input.salary?[{label:'SALÁRIO MENSAL',value:'R$ '+input.salary.toLocaleString('pt-BR')}]:[]),
    ],
    title: playerName
      ? `Relatório concluído: ${scoutName} avalia ${playerName}`
      : `Relatório individual de ${scoutName} está pronto`,
    subtitle: playerName
      ? `Observação técnica detalha o momento do ${roleNoun(position)} e projeta potencial entre ${range}.`
      : `Análise concluída com avaliação atual de OVR ${knownOvr} e potencial ${range}.`,
    body: [
      `O olheiro ${scoutName} finalizou o acompanhamento${playerName ? ` de ${playerName}` : ''} e entregou o parecer completo à diretoria de futebol.`,
      `${position && age ? `${position} · ${age} anos · ` : ''}OVR ${knownOvr} · Potencial ${range}. ${highPot ? 'O relatório aponta teto elevado e recomenda monitoramento prioritário na janela.' : 'Os números já estão liberados na tela de mercado para balizar uma eventual investida.'}`,
      [input.salary?'Salário mensal de R$ '+input.salary.toLocaleString('pt-BR'):'Sem contrato',
        input.expires?'Vínculo até '+input.expires.split('-').reverse().join('/'):null,
        input.value?'Valor de mercado de R$ '+input.value.toFixed(1).replace('.',',')+' mi':null].filter(Boolean).join(' · '),
    ].join('\n\n'),
  };
}

export function buildScoutAssignmentStory(scoutName:string, count:number):BuiltStory {
  return {
    kicker: 'MAPEAMENTO DE MERCADO',
    source: `Scout · ${scoutName}`,
    facts: [
      {label:'OLHEIRO', value:scoutName},
      {label:'ENCONTRADOS', value:`${count} ${count===1?'atleta':'atletas'}`},
    ],
    title: count > 0
      ? `Olheiro ${scoutName} entrega lista com ${count} ${count===1?'alvo mapeado':'alvos mapeados'}`
      : `Busca encerrada: ${scoutName} não encontrou nomes dentro do filtro`,
    subtitle: count > 0
      ? 'Relatório de observação já está disponível com perfis filtrados pelos critérios da comissão técnica.'
      : 'Os critérios solicitados ficaram restritos demais para o mercado atual.',
    body: count > 0
      ? `O olheiro ${scoutName} concluiu a missão de observação e reuniu ${count} ${count===1?'jogador que atende':'jogadores que atendem'} aos critérios da busca.\n\nAcesse a aba Relatórios para conferir os nomes, faixas de potencial e valores estimados.`
      : `O olheiro ${scoutName} encerrou a varredura sem encontrar jogadores que cumprissem todos os filtros pedidos.\n\nTente ampliar a faixa etária, o orçamento ou as posições para abrir novas possibilidades no mercado.`,
  };
}

export function buildTrainingStory(playerName:string, change:string, detail:string, userTeamId:string):BuiltStory {
  const positive = !change.startsWith('-');
  const seed = `tr-int-${userTeamId}-${playerName}-${change}-${detail}`;
  const title = positive
    ? pick(seed, [
        `Relatório do CT: ${playerName} evolui (${change} OVR) na semana`,
        `Progresso técnico: ${playerName} sobe ${change} OVR nos treinos`,
        `Destaque interno: ${playerName} registra ganho de ${change} OVR no CT`,
      ])
    : pick(seed, [
        `Relatório do CT: ${playerName} registra queda (${change} OVR)`,
        `Oscilação nos treinos: ${playerName} recua ${change} OVR na semana`,
        `Alerta físico interno: ${playerName} apresenta baixa (${change} OVR)`,
      ]);
  const lead = positive
    ? pick(seed, [
        `A comissão técnica registrou evolução clara de ${playerName} nas avaliações da semana no centro de treinamento (${change} OVR).`,
        `Os indicadores internos de desempenho apontaram salto técnico de ${playerName}, que ganhou ${change} OVR nas atividades recentes.`,
      ])
    : pick(seed, [
        `O departamento de desempenho sinalizou queda de rendimento de ${playerName} (${change} OVR) na última bateria de treinos.`,
        `As avaliações físicas e técnicas do CT apontaram recuo de ${playerName} (${change} OVR), exigindo atenção na carga de trabalho.`,
      ]);
  return {
    kicker: positive ? 'EVOLUÇÃO NO CT' : 'INVOLUÇÃO NO CT',
    source: 'Departamento de Desempenho',
    clubIds: [userTeamId],
    facts: [
      {label:'ATLETA', value:playerName},
      {label:'VARIAÇÃO', value:`${change} OVR`},
    ],
    title,
    subtitle: detail,
    body: `${lead}\n\nParecer da preparação: ${detail}.`,
  };
}

export function buildContractStory(input:
  | {kind:'renewed'; playerName:string; role:string; salary:number; expiresFormatted:string; clubId:string}
  | {kind:'counter'|'refused'; playerName:string; message:string; untilFormatted:string; clubId:string; counter?:number; years?:number}
  | {kind:'released'; playerName:string; cost:number; clubId:string}
  | {kind:'wages'; totalPaid:number; roomLeft:number; clubId:string}
  | {kind:'expiring'; players:{name:string; expiresFormatted:string}[]; clubId:string; stage?:'midyear'|'endyear'}
  | {kind:'expired'; names:string[]; clubId:string}
):BuiltStory {
  if (input.kind === 'renewed') {
    const seed = `renew-${input.clubId}-${input.playerName}-${input.expiresFormatted}`;
    const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'lance', 'tnt', 'cazetv']);
    const title = pickByOutlet(seed, outlet, {
      ge: [`${input.playerName} renova contrato até ${input.expiresFormatted}`],
      uol: [`Permanência assegurada: clube renova com ${input.playerName} até ${input.expiresFormatted}`],
      espn: [`Renovação fechada: ${input.playerName} estende vínculo até ${input.expiresFormatted}`],
      cazetv: [`ELE FICA! ${input.playerName} renova até ${input.expiresFormatted} e tranquiliza a torcida`],
      lance: [`RENOVOU! ${input.playerName} assina novo contrato até ${input.expiresFormatted}`],
      tnt: [`CONTRATO RENOVADO! ${input.playerName} segue no clube até ${input.expiresFormatted}`],
    });
    return {
      kicker: 'RENOVAÇÃO OFICIAL',
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'NOVO PRAZO', value:input.expiresFormatted},
        {label:'SALÁRIO', value:`${fmtReais(input.salary)}/mês`},
        {label:'PAPEL', value:input.role},
      ],
      title,
      subtitle: `Diretoria assegura permanência do atleta com status de ${input.role} no elenco.`,
      body: [
        `A diretoria chegou a um acordo com o estafe de ${input.playerName} e oficializou a renovação contratual até ${input.expiresFormatted}.`,
        `Com vencimentos ajustados para ${fmtReais(input.salary)} mensais, o atleta seguirá integrado ao projeto com papel de ${input.role} no grupo profissional.`,
      ].join('\n\n'),
    };
  }

  if (input.kind === 'counter' || input.kind === 'refused') {
    const refused = input.kind === 'refused';
    const seed = `talk-${input.clubId}-${input.playerName}-${input.untilFormatted}`;
    const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'lance']);
    const title = refused
      ? pickByOutlet(seed, outlet, {
          ge: [`${input.playerName} recusa oferta de renovação e conversas são pausadas`],
          uol: [`Impasse nos bastidores: ${input.playerName} rejeita proposta e esfria renovação`],
          espn: [`Sem acordo: ${input.playerName} recusa termos de renovação`],
          cazetv: [`TRAVOU A RENOVAÇÃO! ${input.playerName} não aceitou a proposta`],
          lance: [`IMPASSE! ${input.playerName} recusa proposta e paralisa renovação`],
          tnt: [`NEGOCIAÇÃO CONGELADA! ${input.playerName} rejeita proposta de renovação`],
        })
      : pickByOutlet(seed, outlet, {
          ge: [`${input.playerName} apresenta contraproposta para renovar contrato`],
          uol: [`Negociação em aberto: estafe de ${input.playerName} envia contraproposta à diretoria`],
          espn: [`Renovação em curso: ${input.playerName} responde com contraproposta`],
          cazetv: [`FAZ O PIX? ${input.playerName} mandou contraproposta pra renovar`],
          lance: [`CONTRAPROPOSTA! ${input.playerName} impõe condições para renovar`],
          tnt: [`CONVERSAS QUENTES! ${input.playerName} envia contraproposta à diretoria`],
        });
    return {
      kicker: refused ? 'IMPASSE CONTRATUAL' : 'NEGOCIAÇÃO EM CURSO',
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'STATUS', value:refused ? 'Conversas pausadas' : 'Contraproposta'},
        ...(input.counter && !refused ? [{label:'PEDIDA', value:`${fmtReais(input.counter)}/mês`}] : []),
        {label:refused ? 'RETOMADA' : 'PRAZO', value:input.untilFormatted},
      ],
      quote: {text: input.message, author: input.playerName},
      title,
      subtitle: refused
        ? `Negociações ficam congeladas até ${input.untilFormatted} após desgaste nas tratativas.`
        : `Estafe do jogador sinalizou condições para fechar acordo até ${input.untilFormatted}.`,
      body: [
        refused
          ? `As conversas pela renovação de ${input.playerName} esfriaram após a última oferta apresentada pelo clube.`
          : `O representante de ${input.playerName} respondeu à investida da diretoria com uma contraproposta oficial.`,
        `“${input.message}”`,
        refused
          ? `As conversas voltam a ser liberadas a partir de ${input.untilFormatted}.`
          : `Responda antes de ${input.untilFormatted} em Elenco › Contratos para concluir a renovação.`,
      ].join('\n\n'),
    };
  }

  if (input.kind === 'released') {
    const outlet = pickOutlet(`rel-${input.clubId}-${input.playerName}`, ['ge', 'uol', 'lance', 'espn']);
    return {
      kicker: 'RESCISÃO CONTRATUAL',
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'ATLETA', value:input.playerName},
        {label:'CUSTO', value:input.cost > 0 ? fmtReais(input.cost) : 'Sem custo'},
        {label:'SITUAÇÃO', value:'Livre no mercado'},
      ],
      title: outlet.id === 'lance'
        ? `RESCISÃO CONFIRMADA! ${input.playerName} deixa o clube e fica livre`
        : `Rescisão: ${input.playerName} encerra vínculo e fica livre no mercado`,
      subtitle: `Acordo de desligamento encerra o vínculo e libera o jogador no mercado.`,
      body: [
        `Clube e jogador assinaram a rescisão contratual de ${input.playerName}, que agora está livre no mercado para negociar com qualquer equipe.`,
        `O custo total do acerto rescisório foi de ${fmtReais(input.cost)}, abrindo espaço imediato na folha salarial do elenco.`,
      ].join('\n\n'),
    };
  }

  if (input.kind === 'wages') {
    return {
      kicker: 'FINANÇAS DO CLUBE',
      source: 'Departamento Financeiro',
      clubIds: [input.clubId],
      facts: [
        {label:'FOLHA PAGA', value:fmtReais(input.totalPaid)},
        {label:'MARGEM LIVRE', value:`${fmtReais(input.roomLeft)}/mês`},
      ],
      title: `Folha salarial quitada: clube paga ${fmtReais(input.totalPaid)}`,
      subtitle: `Compromissos mensais em dia; margem disponível para novos salários é de ${fmtReais(input.roomLeft)}/mês.`,
      body: [
        `O departamento financeiro concluiu o pagamento da folha salarial do elenco profissional no valor de ${fmtReais(input.totalPaid)}.`,
        `Dentro do teto orçamentário atual, ainda restam ${fmtReais(input.roomLeft)}/mês disponíveis para renovações ou novas contratações.`,
      ].join('\n\n'),
    };
  }

  if (input.kind === 'expiring') {
    const count = input.players.length;
    const listStr = input.players.map(p => `${p.name} (${p.expiresFormatted})`).join(', ');
    if (input.stage === 'midyear') {
      return {
        kicker: 'CONTRATOS · PRÉ-JANELA',
        source: 'Departamento Jurídico',
        clubIds: [input.clubId],
        facts: [
          {label:'VENCEM NO FIM DO ANO', value:`${count} ${count===1?'atleta':'atletas'}`},
          {label:'MOMENTO', value:'Pré-janela de julho'},
        ],
        title: `Mercado do meio do ano chegando: ${count} ${count===1?'contrato vence':'contratos vencem'} no fim da temporada`,
        subtitle: 'Renove ou negocie antes da abertura da janela para evitar perder jogadores de graça.',
        body: [
          `Com a aproximação da janela de transferências do meio do ano, o departamento jurídico alertou sobre ${count} ${count===1?'vínculo que se encerra':'vínculos que se encerram'} ao fim desta temporada: ${listStr}.`,
          'Acesse Elenco › Contratos para iniciar renovações ou planejar vendas antes da abertura do mercado.',
        ].join('\n\n'),
      };
    }
    if (input.stage === 'endyear') {
      return {
        kicker: 'ÚLTIMO AVISO · FIM DO ANO',
        source: 'Departamento Jurídico',
        clubIds: [input.clubId],
        facts: [
          {label:'EM VENCIMENTO', value:`${count} ${count===1?'atleta':'atletas'}`},
          {label:'PRAZO', value:'Fim da temporada'},
        ],
        title: `Último aviso de fim de ano: ${count} ${count===1?'contrato vence':'contratos vencem'} em dezembro`,
        subtitle: 'Sem renovação até o encerramento do vínculo, os atletas deixarão o clube gratuitamente.',
        body: [
          `Na reta final da temporada, ainda há ${count} ${count===1?'contrato prestes a vencer':'contratos prestes a vencer'} no fim do ano: ${listStr}.`,
          'Toque no nome do atleta em Elenco › Contratos para renovar imediatamente antes da virada de temporada.',
        ].join('\n\n'),
      };
    }
    return {
      kicker: 'ALERTA DE CONTRATOS',
      source: 'Departamento Jurídico',
      clubIds: [input.clubId],
      facts: [
        {label:'EM VENCIMENTO', value:`${count} ${count===1?'atleta':'atletas'}`},
        {label:'JANELA', value:'Fim da temporada'},
      ],
      title: `Atenção no elenco: ${count} ${count===1?'contrato vence':'contratos vencem'} ao fim da temporada`,
      subtitle: 'Sem renovação, atletas deixarão o clube gratuitamente ao término do vínculo.',
      body: [
        `O departamento jurídico sinalizou os vínculos próximos do encerramento: ${listStr}.`,
        'Toque no nome do atleta em Elenco › Contratos para abrir negociação de renovação antes do vencimento.',
      ].join('\n\n'),
    };
  }

  if (input.kind === 'expired') {
    const outlet = pickOutlet(`exp-${input.clubId}-${input.names[0] ?? ''}`, ['ge', 'uol', 'lance', 'espn']);
    return {
      kicker: 'FIM DE VÍNCULO',
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'SAÍDAS LIVRES', value:`${input.names.length} ${input.names.length===1?'atleta':'atletas'}`},
      ],
      title: `Fim de contrato: ${input.names.length === 1 ? `${input.names[0]} se despede do clube` : `${input.names.length} jogadores deixam o clube livres`}`,
      subtitle: 'Vínculos encerrados sem renovação; atletas passam a integrar a lista de agentes livres.',
      body: [
        `Encerraram seus contratos com o clube e ficaram livres no mercado: ${input.names.join(', ')}.`,
        'A comissão técnica pode repor as baixas utilizando a base ou buscando oportunidades na janela de transferências.',
      ].join('\n\n'),
    };
  }

  return {
    kicker: 'CONTRATOS',
    source: 'Departamento de Futebol',
    clubIds: [input.clubId],
    title: 'Atualização contratual',
    body: 'Situação contratual atualizada no elenco.',
  };
}

export function buildBoardStory(input:
  | {kind:'season_open'; year:number; clubName:string; clubId:string; leagueName:string; objective:string}
  | {kind:'new_season'; year:number; clubName:string; clubId:string; leagueName:string; objective:string}
  | {kind:'facility'; label:string; stars:string; level:number; cost:number; clubId:string}
  | {kind:'youth_depth'; names:string[]; clubId:string}
  | {kind:'retirement'; year:number; names:string[]; clubId:string}
):BuiltStory {
  if (input.kind === 'season_open' || input.kind === 'new_season') {
    const seed = `season-${input.clubId}-${input.year}`;
    const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'cazetv'], input.leagueName);
    const title = pickByOutlet(seed, outlet, {
      ge: [`Temporada ${input.year}: ${input.clubName} define metas para a ${input.leagueName}`],
      uol: [`Planejamento ${input.year}: diretoria do ${input.clubName} crava objetivo na ${input.leagueName}`],
      espn: [`Guia ${input.year}: o que a diretoria espera do ${input.clubName} na ${input.leagueName}`],
      cazetv: [`COMEÇOU ${input.year}! ${input.clubName} já tem meta definida na ${input.leagueName}`],
      lance: [`NOVO ANO! ${input.clubName} define meta e abre temporada ${input.year}`],
      tnt: [`TEMPORADA ${input.year} NO AR! ${input.clubName} projeta campanha na ${input.leagueName}`],
    });
    return {
      kicker: `TEMPORADA ${input.year}`,
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'DIVISÃO', value:input.leagueName},
        {label:'META DO ANO', value:input.objective},
      ],
      title,
      subtitle: `Conselho esportivo estabelece como prioridade "${input.objective}" ao longo do calendário.`,
      body: input.kind === 'season_open'
        ? [
            `A diretoria do ${input.clubName} reuniu-se com a comissão técnica para oficializar o planejamento da temporada ${input.year} na ${input.leagueName}.`,
            `A meta definida para o ano é clara: ${input.objective}. O desempenho nas competições e a gestão do elenco serão avaliados rodada a rodada.`,
          ].join('\n\n')
        : [
            `A temporada ${input.year} começou oficialmente no ${input.clubName}. A diretoria atualizou o planejamento esportivo e definiu a nova meta: ${input.objective}.`,
            'Além da preparação do elenco profissional, quatro novos jovens da base foram integrados ao grupo Sub-20 para observação.',
          ].join('\n\n'),
    };
  }

  if (input.kind === 'facility') {
    const outlet = pickOutlet(`fac-${input.clubId}-${input.label}-${input.level}`, ['ge', 'uol', 'lance']);
    return {
      kicker: 'INFRAESTRUTURA',
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'OBRA', value:input.label},
        {label:'NÍVEL', value:`${input.stars}★ (${input.level}/10)`},
        {label:'INVESTIMENTO', value:fmtMillions(input.cost)},
      ],
      title: `Modernização concluída: ${input.label} alcança ${input.stars}★`,
      subtitle: `Clube investe ${fmtMillionsFull(input.cost)} para elevar o padrão estrutural da temporada.`,
      body: [
        `A diretoria inaugurou as obras de expansão do ${input.label}, agora classificado em ${input.stars}★ (nível ${input.level}/10).`,
        `O investimento total de ${fmtMillionsFull(input.cost)} reforça a estrutura de trabalho do clube e traz ganhos diretos no desenvolvimento de atletas.`,
      ].join('\n\n'),
    };
  }

  if (input.kind === 'youth_depth') {
    const outlet = pickOutlet(`youth-${input.clubId}-${input.names[0] ?? ''}`, ['ge', 'uol', 'cazetv', 'lance']);
    return {
      kicker: 'CATEGORIAS DE BASE',
      source: outlet.name,
      clubIds: [input.clubId],
      facts: [
        {label:'PROMOVIDOS', value:`${input.names.length} ${input.names.length===1?'jovem':'jovens'}`},
      ],
      title: outlet.id === 'cazetv'
        ? 'A BASE VEM FORTE! Jovens sobem para reforçar o profissional'
        : 'Reforço caseiro: base supre vagas no elenco profissional',
      subtitle: 'Jovens da academia sobem para garantir profundidade mínima na virada da temporada.',
      body: [
        `Para manter o mínimo regulamentar de 18 atletas próprios e ao menos um goleiro no grupo, a diretoria promoveu da base: ${input.names.join(', ')}.`,
        'Os recém-promovidos já estão disponíveis para treinos, elenco e futuras negociações.',
      ].join('\n\n'),
    };
  }

  const outlet = pickOutlet(`retire-${input.clubId}-${input.year}`, ['ge', 'espn', 'cazetv', 'uol', 'tnt']);
  return {
    kicker: 'DESPEDIDA DOS GRAMADOS',
    source: outlet.name,
    clubIds: [input.clubId],
    facts: [
      {label:'APOSENTADORIAS', value:`${input.names.length} ${input.names.length===1?'atleta':'atletas'}`},
      {label:'TEMPORADA', value:String(input.year)},
    ],
    title: input.names.length === 1
      ? (outlet.id === 'cazetv'
          ? `OBRIGADO POR TUDO! ${input.names[0]} pendura as chuteiras após ${input.year}`
          : `Fim de ciclo: ${input.names[0]} anuncia aposentadoria dos gramados`)
      : `Despedida no elenco: ${input.names.length} atletas penduram as chuteiras`,
    subtitle: `Jogadores encerram a trajetória profissional ao fim da temporada ${input.year}.`,
    body: [
      `Encerraram oficialmente suas carreiras ao fim da temporada ${input.year}: ${input.names.join(', ')}.`,
      'O clube agradece pelos serviços prestados e abre espaço no elenco para novas peças no planejamento do próximo ano.',
    ].join('\n\n'),
  };
}

// ============================================================================
// MOMENTOS-CHAVE — Janela de transferências, definições matemáticas e clássicos
// ============================================================================

const CLASSIC_DERBIES: readonly [string, string, string][] = [
  ['flamengo', 'fluminense', 'Fla-Flu'],
  ['flamengo', 'vasco', 'Clássico dos Milhões'],
  ['flamengo', 'botafogo', 'Clássico da Rivalidade'],
  ['fluminense', 'botafogo', 'Clássico Vovô'],
  ['fluminense', 'vasco', 'Clássico dos Gigantes'],
  ['botafogo', 'vasco', 'Clássico da Amizade'],
  ['corinthians', 'palmeiras', 'Derby Paulista'],
  ['corinthians', 'sao-paulo', 'Majestoso'],
  ['palmeiras', 'sao-paulo', 'Choque-Rei'],
  ['corinthians', 'santos', 'Clássico Alvinegro'],
  ['palmeiras', 'santos', 'Clássico da Saudade'],
  ['sao-paulo', 'santos', 'San-São'],
  ['gremio', 'internacional', 'Gre-Nal'],
  ['atletico-mg', 'cruzeiro', 'Clássico Mineiro'],
  ['bahia', 'vitoria', 'Ba-Vi'],
  ['athletico-pr', 'coritiba', 'Atletiba'],
  ['fortaleza', 'ceara', 'Clássico-Rei'],
  ['sport', 'nautico', 'Clássico dos Clássicos'],
  ['sport', 'santa-cruz', 'Clássico das Multidões'],
  ['nautico', 'santa-cruz', 'Clássico das Emoções'],
  ['goias', 'atletico-go', 'Clássico Goiano'],
  ['goias', 'vila-nova', 'Derby do Cerrado'],
  // Premier League
  ['arsenal', 'tottenham', 'North London Derby'],
  ['manchester-city', 'manchester-united', 'Manchester Derby'],
  ['liverpool', 'manchester-united', 'North-West Derby'],
  ['liverpool', 'everton', 'Merseyside Derby'],
  ['arsenal', 'chelsea', 'London Derby'],
  ['chelsea', 'tottenham', 'London Derby'],
  ['newcastle', 'sunderland', 'Tyne-Wear Derby'],
  ['manchester-united', 'leeds-united', 'Roses Derby'],
  ['chelsea', 'fulham', 'West London Derby'],
  ['crystal-palace', 'brighton', 'M23 Derby'],
  // La Liga
  ['barcelona', 'real-madrid', 'El Clásico'],
  ['real-madrid', 'atletico-de-madrid', 'Derbi Madrileño'],
  ['barcelona', 'espanyol', 'Derbi Barceloní'],
  ['real-betis', 'sevilla', 'El Gran Derbi'],
  ['athletic-bilbao', 'real-sociedad', 'Derbi Vasco'],
  ['valencia', 'levante', 'Derbi del Turia'],
  // Bundesliga
  ['bayern-de-munique', 'borussia-dortmund', 'Der Klassiker'],
  ['borussia-dortmund', 'schalke-04', 'Revierderby'],
  ['hamburgo', 'werder-bremen', 'Nordderby'],
  ['colonia', 'borussia-monchengladbach', 'Rheinderby'],
  ['bayer-leverkusen', 'colonia', 'Rheinderby'],
];

export function getDerbyName(clubA: string, clubB: string): string | undefined {
  for (const [a, b, label] of CLASSIC_DERBIES) {
    if ((a === clubA && b === clubB) || (a === clubB && b === clubA)) return label;
  }
  return undefined;
}

export function buildTransferWindowStory(input:{
  opened: boolean;
  windowLabel: string;
  nextWindowLabel: string;
  dateIso: string;
  leagueName?: string;
}):BuiltStory {
  const {opened, windowLabel, nextWindowLabel, dateIso, leagueName} = input;
  const seed = `win-${opened ? 'open' : 'close'}-${dateIso}`;
  const outlet = pickOutlet(seed, ['ge', 'uol', 'espn', 'cazetv', 'lance', 'tnt'], leagueName);

  const copy = opened
    ? pickByOutlet(seed, outlet, {
        ge: [{
          title: 'Janela de transferências aberta: clubes já podem registrar reforços',
          p1: `A janela de transferências está oficialmente aberta (${windowLabel}). Os clubes já podem fechar compras, vendas e empréstimos até o prazo limite.`,
        }],
        uol: [{
          title: 'Mercado liberado: janela abre com disputa por reforços e pressão por caixa',
          p1: `Com a abertura oficial do período de inscrições (${windowLabel}), as diretorias aceleram conversas nos bastidores para corrigir carências de elenco.`,
        }],
        espn: [{
          title: 'Janela aberta no futebol brasileiro: período oficial de movimentações começa hoje',
          p1: `O mercado entra em operação plena (${windowLabel}), permitindo registro imediato de contratações definitivas e empréstimos.`,
        }],
        cazetv: [{
          title: 'TÁ LIBERADO O MERCADO! Janela de transferências abre e promete novela boa',
          p1: `Prepara o café que o telefone não vai parar! A janela abriu oficialmente (${windowLabel}) e os clubes já podem ir às compras!`,
        }],
        lance: [{
          title: 'JANELA ABERTA! Mercado da bola começa a ferver no Brasil',
          p1: `A partir de hoje (${windowLabel}), os clubes estão liberados para registrar reforços e negociar atletas no mercado nacional.`,
        }],
        tnt: [{
          title: 'MERCADO EM AÇÃO! Janela de transferências está oficialmente aberta',
          p1: `Chegou a hora de reforçar os elencos: o período de registros (${windowLabel}) foi aberto e promete grandes movimentos.`,
        }],
      })
    : pickByOutlet(seed, outlet, {
        ge: [{
          title: 'Janela de transferências encerrada: elencos fechados até a próxima abertura',
          p1: `O prazo oficial de registros chegou ao fim. Agora os clubes seguem a temporada com os grupos atuais até a próxima janela (${nextWindowLabel}).`,
        }],
        uol: [{
          title: 'Portas fechadas: fim da janela congela negociações entre clubes',
          p1: `Com o encerramento do período de transferências, diretorias e treinadores terão de trabalhar com o que montaram (${nextWindowLabel}).`,
        }],
        espn: [{
          title: 'Fim da janela: mercado fecha e elencos ficam definidos para a sequência',
          p1: `Encerrada a janela de transferências, as equipes focam exclusivamente no rendimento em campo (${nextWindowLabel}).`,
        }],
        cazetv: [{
          title: 'ACABOU A JANELA! Quem contratou, contratou — agora é no campo!',
          p1: `Bateu o sino no mercado da bola! As transferências estão pausadas (${nextWindowLabel}) e agora é hora de mostrar serviço com o elenco fechado.`,
        }],
        lance: [{
          title: 'JANELA FECHADA! Clubes encerram movimentações no mercado',
          p1: `Chegou ao fim o período de contratações entre clubes. Propostas pendentes foram encerradas (${nextWindowLabel}).`,
        }],
        tnt: [{
          title: 'FIM DO MERCADO! Elencos definidos para a sequência da temporada',
          p1: `A janela de transferências fechou oficialmente. Agora toda a atenção se volta para os jogos decisivos (${nextWindowLabel}).`,
        }],
      });

  return {
    kicker: opened ? 'JANELA ABERTA' : 'JANELA FECHADA',
    source: outlet.name,
    title: copy.title,
    subtitle: opened
      ? `${windowLabel} · ${nextWindowLabel}.`
      : `Negociações entre clubes suspensas · ${nextWindowLabel}.`,
    body: `${copy.p1}\n\n${opened ? 'Aproveite os relatórios dos olheiros e fique atento às propostas que podem chegar pelos seus jogadores.' : 'Agentes livres e renovações internas continuam disponíveis para ajustes pontuais no elenco.'}`,
  };
}

export function buildClinchStory(input:{
  kind: 'title' | 'promotion' | 'relegation';
  clubName: string;
  clubId: string;
  leagueName: string;
  round: number;
  points: number;
}):BuiltStory {
  const {kind, clubName, clubId, leagueName, round, points} = input;
  const seed = `clinch-${kind}-${clubId}-${round}-${points}`;
  const outlet = pickOutlet(seed, ['ge', 'cazetv', 'espn', 'uol', 'lance', 'tnt'], leagueName);

  if (kind === 'title') {
    const copy = pickByOutlet(seed, outlet, {
      ge: [{
        title: `É campeão! ${clubName} conquista a ${leagueName} de forma antecipada`,
        p1: `Com ${points} pontos na ${round}ª rodada, o ${clubName} não pode mais ser alcançado na tabela e confirma matematicamente o título da ${leagueName}.`,
      }],
      uol: [{
        title: `Campanha impecável: ${clubName} confirma o título da ${leagueName} na ${round}ª rodada`,
        p1: `Somando ${points} pontos, o ${clubName} liquidou a disputa com antecedência e coroa o trabalho da temporada com a taça da ${leagueName}.`,
      }],
      espn: [{
        title: `Título confirmado: ${clubName} é campeão da ${leagueName} com ${points} pontos`,
        p1: `A regularidade ao longo da campanha garantiu ao ${clubName} a conquista matemática da ${leagueName} ainda na ${round}ª rodada.`,
      }],
      cazetv: [{
        title: `É CAMPEÃO, PODE SOLTAR O GRITO! ${clubName} leva a ${leagueName} antecipado!`,
        p1: `Acabou a matemática, pode entregar a taça! Com ${points} pontos na ${round}ª rodada, o ${clubName} é oficialmente o grande campeão da ${leagueName}!`,
      }],
      lance: [{
        title: `CAMPEÃO ANTECIPADO! ${clubName} garante a taça da ${leagueName}`,
        p1: `Não dá mais para ninguém: com ${points} pontos na ${round}ª rodada, o ${clubName} faz a festa e levanta o troféu da ${leagueName}!`,
      }],
      tnt: [{
        title: `SOLTA O GRITO DE CAMPEÃO! ${clubName} conquista a ${leagueName}!`,
        p1: `História escrita com autoridade! Ao alcançar ${points} pontos na ${round}ª rodada, o ${clubName} confirma o título da ${leagueName}.`,
      }],
    });
    return {
      kicker: 'CAMPEÃO CONFIRMADO',
      source: outlet.name,
      clubIds: [clubId],
      title: copy.title,
      subtitle: `${clubName} chega a ${points} pontos na ${round}ª rodada e não pode mais ser alcançado.`,
      body: `${copy.p1}\n\nA torcida já comemora uma campanha histórica na temporada.`,
    };
  }

  if (kind === 'promotion') {
    const copy = pickByOutlet(seed, outlet, {
      ge: [{
        title: `Acesso confirmado: ${clubName} garante vaga na Série A`,
        p1: `Com ${points} pontos na ${round}ª rodada, o ${clubName} assegurou matematicamente o acesso direto à elite do futebol brasileiro.`,
      }],
      uol: [{
        title: `De volta à elite: ${clubName} confirma o acesso na ${round}ª rodada`,
        p1: `A campanha sólida de ${points} pontos carimbou o retorno do ${clubName} à Série A antes mesmo do encerramento da Série B.`,
      }],
      espn: [{
        title: `Acesso matemático: ${clubName} está garantido na Série A`,
        p1: `Chegando a ${points} pontos na ${round}ª rodada, o ${clubName} garantiu vaga entre os dois primeiros e selou a subida.`,
      }],
      cazetv: [{
        title: `SUBIU! ${clubName} carimba o passaporte pra Série A!`,
        p1: `Pode comemorar, torcedor! Com ${points} pontos na ${round}ª rodada, o ${clubName} garantiu o acesso direto e vai jogar a Série A no ano que vem!`,
      }],
      lance: [{
        title: `ACESSO GARANTIDO! ${clubName} confirma vaga na Série A`,
        p1: `Missão cumprida com antecedência: o ${clubName} atingiu ${points} pontos na ${round}ª rodada e subiu para a primeira divisão.`,
      }],
      tnt: [{
        title: `A ELITE ESPERA! ${clubName} conquista o acesso à Série A!`,
        p1: `Em campanha marcante de ${points} pontos, o ${clubName} garantiu matematicamente o acesso na ${round}ª rodada.`,
      }],
    });
    return {
      kicker: 'ACESSO GARANTIDO',
      source: outlet.name,
      clubIds: [clubId],
      title: copy.title,
      subtitle: `${clubName} alcança ${points} pontos e assegura vaga na próxima Série A.`,
      body: `${copy.p1}\n\nO clube agora pode mirar a taça da Série B e planejar o elenco para a elite.`,
    };
  }

  const copy = pickByOutlet(seed, outlet, {
    ge: [{
      title: `Rebaixamento confirmado: ${clubName} cai para a Série B`,
      p1: `Com ${points} pontos na ${round}ª rodada, o ${clubName} não tem mais chances matemáticas de deixar o Z4 e disputará a Série B na próxima temporada.`,
    }],
    uol: [{
      title: `Queda decretada: ${clubName} confirma rebaixamento na ${round}ª rodada`,
      p1: `A campanha irregular culminou na queda matemática do ${clubName} (${points} pontos), ampliando a pressão por reformulação.`,
    }],
    espn: [{
      title: `Sem chances matemáticas: ${clubName} está rebaixado à Série B`,
      p1: `Estacionado nos ${points} pontos na ${round}ª rodada, o ${clubName} teve o descenso confirmado na Série A.`,
    }],
    cazetv: [{
      title: `CAIU! ${clubName} tem rebaixamento confirmado pra Série B`,
      p1: `Fim de linha na Série A: com ${points} pontos na ${round}ª rodada, não tem mais conta que salve o ${clubName} do rebaixamento.`,
    }],
    lance: [{
      title: `REBAIXADO! ${clubName} confirma queda para a Série B`,
      p1: `Matematicamente fora da briga pela permanência com ${points} pontos, o ${clubName} cai para a segunda divisão.`,
    }],
    tnt: [{
      title: `DIA DURO: ${clubName} está rebaixado para a Série B`,
      p1: `A luta chegou ao fim na ${round}ª rodada: com ${points} pontos, o ${clubName} não escapa mais do Z4.`,
    }],
  });
  return {
    kicker: 'REBAIXAMENTO CONFIRMADO',
    source: outlet.name,
    clubIds: [clubId],
    title: copy.title,
    subtitle: `Com ${points} pontos na ${round}ª rodada, clube não pode mais alcançar o 16º colocado.`,
    body: `${copy.p1}\n\nO foco passa a ser a reconstrução do elenco para buscar o retorno imediato no próximo ano.`,
  };
}

export function buildDerbyPreviewStory(input:{
  derbyName?: string;
  homeName: string;
  homeId: string;
  awayName: string;
  awayId: string;
  homePos: number;
  awayPos: number;
  round: number;
  leagueName: string;
}):BuiltStory {
  const {derbyName, homeName, homeId, awayName, awayId, homePos, awayPos, round, leagueName} = input;
  const seed = `prev-${round}-${homeId}-${awayId}`;
  const outlet = pickOutlet(seed, ['ge', 'cazetv', 'espn', 'uol', 'lance', 'tnt'], leagueName);
  const isDerby = Boolean(derbyName);

  const copy = isDerby
    ? pickByOutlet(seed, outlet, {
        ge: [{
          title: `Semana de ${derbyName}: ${homeName} e ${awayName} medem forças na ${round}ª rodada`,
          p1: `A ${round}ª rodada da ${leagueName} reserva o encontro entre ${homeName} (${homePos}º) e ${awayName} (${awayPos}º), em mais um capítulo do ${derbyName}.`,
        }],
        uol: [{
          title: `Clima quente para o ${derbyName}: ${homeName} recebe o ${awayName} sob alta expectativa`,
          p1: `Mais do que três pontos, o ${derbyName} entre ${homeName} e ${awayName} vale moral no vestiário e peso direto na sequência da ${leagueName}.`,
        }],
        espn: [{
          title: `Pré-jogo ${derbyName}: ${homeName} (${homePos}º) × ${awayName} (${awayPos}º)`,
          p1: `Rivais históricos se reencontram pela ${round}ª rodada da ${leagueName} em duelo que promete intensidade desde o apito inicial.`,
        }],
        cazetv: [{
          title: `SEMANA DE ${derbyName!.toUpperCase()}! ${homeName} × ${awayName} vai parar tudo!`,
          p1: `Esquece a tabela, clássico é campeonato à parte! ${homeName} e ${awayName} se encaram na ${round}ª rodada e a resenha já começou quente!`,
        }],
        lance: [{
          title: `CLÁSSICO À VISTA! ${derbyName} agita a ${round}ª rodada da ${leagueName}`,
          p1: `${homeName} e ${awayName} entram em campo na próxima rodada valendo prestígio e pontos preciosos na ${leagueName}.`,
        }],
        tnt: [{
          title: `DIA DE ${derbyName!.toUpperCase()}! ${homeName} e ${awayName} prometem batalha épica`,
          p1: `Rivalidade máxima na ${round}ª rodada: ${homeName} (${homePos}º) recebe o ${awayName} (${awayPos}º) em clima de decisão.`,
        }],
      })
    : pickByOutlet(seed, outlet, {
        ge: [{
          title: `Confronto direto no G4: ${homeName} recebe o ${awayName} pela ${round}ª rodada`,
          p1: `Na briga pelas primeiras posições da ${leagueName}, ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) fazem duelo direto de seis pontos.`,
        }],
        uol: [{
          title: `Teste de fogo na parte de cima: ${homeName} × ${awayName} vale ponta da tabela`,
          p1: `Separados por poucos passos no topo da ${leagueName}, ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) se enfrentam na ${round}ª rodada.`,
        }],
        espn: [{
          title: `Duelo de líderes na ${leagueName}: ${homeName} (${homePos}º) × ${awayName} (${awayPos}º)`,
          p1: `Duas das melhores campanhas da competição medem forças na ${round}ª rodada em jogo com impacto direto na liderança.`,
        }],
        cazetv: [{
          title: `JOGÃO NO TOPO! ${homeName} × ${awayName} vale seis pontos na ${leagueName}!`,
          p1: `Se prepara que vem pedreira boa! ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) fazem confronto direto lá em cima na ${round}ª rodada!`,
        }],
        lance: [{
          title: `CHOQUE NO G4! ${homeName} e ${awayName} duelam na ${round}ª rodada`,
          p1: `Clima de decisão antecipada na ${leagueName}: ${homeName} e ${awayName} brigam ponto a ponto no topo.`,
        }],
        tnt: [{
          title: `DUELO DE GIGANTES NO TOPO! ${homeName} × ${awayName} agita a ${round}ª rodada`,
          p1: `Frente a frente no G4: ${homeName} (${homePos}º) e ${awayName} (${awayPos}º) prometem grande espetáculo pela ${leagueName}.`,
        }],
      });

  return {
    kicker: isDerby ? `CLÁSSICO · ${derbyName!.toUpperCase()}` : 'CONFRONTO DIRETO · G4',
    source: outlet.name,
    clubIds: [homeId, awayId],
    title: copy.title,
    subtitle: `${leagueName} · ${round}ª rodada · ${homeName} (${homePos}º) × ${awayName} (${awayPos}º)`,
    body: `${copy.p1}\n\nFique atento à condição física dos titulares e ajuste sua tática antes da bola rolar.`,
  };
}
