import { leagues } from '../data/world';
import { commitments, offeredInTrade } from '../engine/marketLedger';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { contractDate, reais } from '../engine/contracts';
import { formatMoneyBRL, RosterPlayer } from '../engine/marketEngine';
import { BrowseTab, defaults, filterMarket, Filters, marketIndex, Target } from '../engine/marketSearch';
import { currentTalk } from '../engine/negotiations';
import type { SeasonState } from '../engine/seasonEngine';

type Props = {
  season: SeasonState;
  tab: BrowseTab;
  filters: Filters;
  change: (f: Filters) => void;
  onStar: (id: string) => void;
  onScout: (p: RosterPlayer) => void;
  onOpen: (t: Target) => void;
  onDetail: (t: Target) => void;
};
function Chip({ text, active, action }: { text: string; active?: boolean; action: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={action}
      style={[st.chip, active && st.active]}
    >
      <Text style={[st.bold, active && st.dark]}>{text}</Text>
    </Pressable>
  );
}
const numbers = [
  ['minAge', 'Idade mín.'],
  ['maxAge', 'Idade máx.'],
  ['ovr', 'OVR mín.'],
  ['potential', 'Teto POT mín.'],
  ['value', 'Valor máx. (mi)'],
  ['salary', 'Salário máx. (mil)'],
] as const;

function FiltersPanel({
  tab,
  season,
  filters,
  change,
  close,
}: Pick<Props, 'tab' | 'season' | 'filters' | 'change'> & { close: () => void }) {
  const [f, set] = useState(filters);
  const options = (
    label: string,
    key: 'position' | 'sector' | 'division' | 'status' | 'months' | 'sort',
    values: string[],
  ) => (
    <View style={st.wrap}>
      <Text style={st.legend}>{label}</Text>
      {values.map((v) => (
        <Chip
          key={v}
          text={v}
          active={v === f[key]}
          action={() =>
            set({
              ...f,
              ...(key === 'sector' || key === 'position' ? { position: 'Todas', sector: 'Todos' } : {}),
              [key]: v,
            })
          }
        />
      ))}
    </View>
  );
  const missions = season.scoutAssignments.filter((a) => a.completed);
  const invalid = !!(f.minAge && f.maxAge && +f.minAge > +f.maxAge);
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View style={st.shade}>
        <View style={st.sheet}>
          <View style={st.line}>
            <Text style={[st.name, st.grow]}>Filtros e ordenação</Text>
            <Chip text="Limpar" action={() => set({ ...defaults, group: f.group })} />
            <Chip text="Cancelar" action={close} />
            <Chip
              text="Aplicar"
              active={!invalid}
              action={() => {
                if (!invalid) {
                  change(f);
                  close();
                }
              }}
            />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={st.settings}>
            {options('Ordenar', 'sort', [
              'Padrão',
              'Nome',
              'Idade',
              'OVR',
              'Potencial',
              'Valor',
              ...(tab === 'relatorios' ? ['Vencimento'] : []),
            ])}
            {tab !== 'livres' && options('Origem', 'division', ['Todas', ...leagues, 'Livres'])}
            {tab !== 'relatorios' &&
              options('Situação', 'status', [
                'Todos',
                'Sem análise',
                'Em análise',
                'Observados',
                'Interesses',
              ])}
            {options('Setor', 'sector', ['Todos', 'GOL', 'DEF', 'MEI', 'ATA'])}
            {options('Posição', 'position', [
              'Todas',
              'GOL',
              'LD',
              'ZAG',
              'LE',
              'VOL',
              'MC',
              'MEI',
              'PE',
              'PD',
              'ATA',
            ])}
            <View style={st.wrap}>
              {numbers.map(([k, title]) =>
                tab === 'livres' && (k === 'salary' || k === 'value') ? null : (
                  <View key={k} style={st.number}>
                    <Text style={st.sub}>{title}</Text>
                    <TextInput
                      accessibilityLabel={title}
                      placeholder="Sem limite"
                      placeholderTextColor="#7890AA"
                      keyboardType={k === 'value' ? 'decimal-pad' : 'number-pad'}
                      style={st.input}
                      value={f[k]}
                      maxLength={7}
                      onChangeText={(v) => {
                        if (k !== 'value' || /^\d+([.,]\d*)?$/.test(v) || !v)
                          set({ ...f, [k]: k === 'value' ? v : v.replace(/\D/g, '') });
                      }}
                    />
                  </View>
                ),
              )}
            </View>
            {invalid && <Text style={st.warn}>A idade mínima deve ser menor ou igual à máxima.</Text>}
            {tab !== 'livres' && (
              <>
                {options('Fim do vínculo', 'months', [
                  'Qualquer',
                  '6 meses',
                  '12 meses',
                  '18 meses',
                  '24 meses',
                ])}
                <View style={st.wrap}>
                  <Chip
                    text="Cabe no caixa"
                    active={f.affordable}
                    action={() => set({ ...f, affordable: !f.affordable })}
                  />
                  <Text style={st.sub}>Até {formatMoneyBRL(commitments(season).available)} em valor de mercado</Text>
                </View>
              </>
            )}
            <Text style={st.sub}>
              Filtros técnicos e financeiros usam apenas informações conhecidas. POT considera o limite
              superior da estimativa.
            </Text>
            {tab === 'relatorios' && f.group === 'Válidos' && missions.length > 0 && (
              <View style={st.wrap}>
                <Chip text="Todas as missões" active={!f.mission} action={() => set({ ...f, mission: '' })} />
                {missions.map((a) => (
                  <Chip
                    key={a.id}
                    text={a.scoutName + ' · ' + a.criteria.sector + ' · ' + a.foundPlayers.length}
                    active={f.mission === a.id}
                    action={() => set({ ...f, mission: a.id })}
                  />
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function MarketBrowser({
  season: s,
  tab,
  filters: f,
  change,
  onStar,
  onScout,
  onOpen,
  onDetail,
}: Props) {
  const [show, setShow] = useState(false);
  const reports = tab === 'relatorios';
  const compact = useWindowDimensions().width < 710;
  const {
    clubRosters,
    freeAgents,
    standings,
    otherStandings,
    leagueName,
    userTeamId,
    scoutReports,
    interestIds,
    scoutAssignments,
    currentDateIso,
  } = s;
  const budget=useMemo(()=>commitments(s).available,[s]);
  const list=React.useRef<FlatList<ReturnType<typeof marketIndex>[number]>>(null);
  const filterKey=JSON.stringify(f);
  React.useEffect(()=>{
    list.current?.scrollToOffset({offset:0,animated:false});
  },[filterKey,tab]);
  const rows = useMemo(
    () =>
      marketIndex(
        clubRosters,
        freeAgents,
        (leagueName === 'Série A' ? standings : otherStandings).map((r) => r.clubId),
        userTeamId,
        scoutReports,s.activeLoans,
      ),
    [clubRosters, freeAgents, standings, otherStandings, leagueName, userTeamId, scoutReports,s.activeLoans],
  );
  const stars = useMemo(() => new Set(interestIds), [interestIds]);
  const results = useMemo(() => {
    const job = scoutAssignments.find((a) => a.id === f.mission);
    return filterMarket(
      rows,
      tab,
      f,
      stars,
      currentDateIso,
      budget,
      job ? new Set(job.foundPlayers.map((p) => p.playerId)) : undefined,
    );
  }, [rows, tab, f, stars, currentDateIso, budget, scoutAssignments]);
  const count = (Object.keys(defaults) as (keyof Filters)[]).filter(
    (k) => k !== 'group' && k !== 'query' && defaults[k] !== f[k],
  ).length;
  const empty =
    reports && !count && !f.query
      ? f.group === 'Interesses'
        ? 'Marque a estrela ao lado de um jogador para acompanhar sua carreira.'
        : f.group === 'Em análise'
          ? 'Nenhuma observação em andamento.'
          : 'Use Observar na busca ou envie um olheiro em missão. Os relatórios valem por um ano.'
      : 'Nenhum resultado. Experimente limpar os filtros.';
  return (
    <View style={[st.grow, { gap: 5 }]}>
      <View style={st.line}>
        <TextInput
          style={[st.input, st.grow]}
          placeholder="Jogador, clube ou nacionalidade"
          accessibilityLabel="Buscar no mercado"
          placeholderTextColor="#8CA1B8"
          autoCorrect={false}
          returnKeyType="search"
          value={f.query}
          onChangeText={(query) => change({ ...f, query })}
        />
        <Chip
          text={count ? 'Filtros (' + count + ')' : 'Filtros'}
          active={!!count}
          action={() => {
            Keyboard.dismiss();
            setShow(true);
          }}
        />
        {(!!count || !!f.query) && (
          <Chip text="Limpar" action={() => change({ ...defaults, group: f.group })} />
        )}
      </View>
      <View style={st.line}>
        {reports &&
          ['Válidos', 'Interesses', 'Em análise'].map((group) => (
            <Chip
              key={group}
              text={group === 'Interesses' ? '★ Interesses' : group}
              active={f.group === group}
              action={() => change({ ...defaults, group })}
            />
          ))}
        <Text numberOfLines={1} style={[st.sub, st.grow]}>
          {results.length} {results.length === 1 ? 'jogador' : 'jogadores'}
          {!reports ? '   ·   ★ Lista de interesses em Relatórios' : ''}
        </Text>
      </View>
      <FlatList
        ref={list}
        style={st.grow}
        data={results}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        windowSize={5}
        keyExtractor={(item) => item.player.id}
        ListEmptyComponent={<Text style={[st.sub, { padding: 15 }]}>{empty}</Text>}
        renderItem={({ item }) => {
          const { player: p, report: r, clubId, clubName, known } = item;
          const star = stars.has(p.id);
          const talk = currentTalk(s, p, clubId);
          const canOpen = !!talk || !!r?.completed;
          const busy = !!r && !r.completed && !talk;
          const reserved=offeredInTrade(s,p.id);
          const label = reserved?'Em troca':!item.available
            ? 'Emprestado'
            : talk
              ? 'Retomar'
              : busy
                ? r.daysLeft + ' dias'
                : canOpen
                  ? 'Relatório'
                  : 'Observar';
          return (
            <View style={st.row}>
              <Pressable
                style={st.star}
                accessibilityRole="button"
                accessibilityState={{ selected: star }}
                accessibilityLabel={(star ? 'Remover dos interesses ' : 'Adicionar aos interesses ') + p.name}
                onPress={() => onStar(p.id)}
              >
                <Text style={[st.icon, star && st.warn]}>{star ? '★' : '☆'}</Text>
              </Pressable>
              {!compact && <Text style={st.pos}>{p.position}</Text>}
              <Pressable
                style={st.grow}
                onPress={() => (known ? onDetail(item) : item.available && !busy && onScout(p))}
              >
                <Text numberOfLines={1} style={st.name}>
                  {compact ? p.position + ' · ' : ''}
                  {p.name}
                </Text>
                <Text numberOfLines={1} style={st.sub}>
                  {s.competitions?.[p.id]?'Em disputa · ':''}{p.age} anos · {clubName} · {p.nationality}
                </Text>
                {compact && known && (
                  <Text style={st.sub}>
                    {clubId === 'free-agent' ? 'Livre' : formatMoneyBRL(item.fee)}
                    {r?.completed && p.contract ? ' · ' + reais(p.contract.monthly) + '/mês' : ''}
                  </Text>
                )}
                {reports && (
                  <Text numberOfLines={1} style={st.sub}>
                    {r?.completed
                      ? 'Válido até ' + contractDate(r.expiresOn!) + ' · ' + r.scoutName
                      : r
                        ? r.scoutName
                        : 'Sem relatório válido'}
                  </Text>
                )}
              </Pressable>
              <View style={st.metric}>
                <Text style={st.sub}>OVR</Text>
                <Text style={st.ovr}>{known ? p.ovr : '—'}</Text>
              </View>
              <View style={st.metric}>
                <Text style={st.sub}>POT</Text>
                <Text style={st.bold}>{r?.completed ? r.estPotMin + '–' + r.estPotMax : '—'}</Text>
              </View>
              {!compact && (
                <View style={{ width: 82, alignItems: 'flex-end' }}>
                  <Text style={st.bold}>
                    {clubId === 'free-agent' ? 'Livre' : known ? formatMoneyBRL(item.fee) : '—'}
                  </Text>
                  {r?.completed && p.contract && (
                    <Text numberOfLines={1} style={st.sub}>
                      {reais(p.contract.monthly)}/mês
                    </Text>
                  )}
                </View>
              )}
              <Pressable
                disabled={reserved||!item.available || busy}
                style={[st.btn, canOpen && !reserved && item.available && st.active]}
                onPress={() => (canOpen ? onOpen(item) : onScout(p))}
              >
                <Text style={[st.bold, canOpen && !reserved && item.available && st.dark]}>{label}</Text>
              </Pressable>
            </View>
          );
        }}
      />
      {show && <FiltersPanel tab={tab} season={s} filters={f} change={change} close={() => setShow(false)} />}
    </View>
  );
}

const st = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, minHeight: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  chip: {
    backgroundColor: '#20334C',
    borderRadius: 6,
    paddingHorizontal: 10,
    minHeight: 32,
    justifyContent: 'center',
  },
  active: { backgroundColor: '#5CE1B8' },
  dark: { color: '#06201A' },
  input: {
    minHeight: 35,
    backgroundColor: '#0C1524',
    borderRadius: 7,
    color: '#F3F7FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
  },
  bold: { fontFamily: 'Outfit_700Bold', fontSize: 11, color: '#E4EEF9' },
  sub: { fontFamily: 'Outfit_500Medium', fontSize: 10, color: '#A6BBD2' },
  name: { fontFamily: 'Outfit_700Bold', fontSize: 13, color: '#F3F7FF' },
  warn: { color: '#FFD36F' },
  icon: { fontSize: 22, color: '#8AA2BD' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 6,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderColor: '#243850',
    backgroundColor: '#111D2E',
  },
  star: { width: 34, minHeight: 39, alignItems: 'center', justifyContent: 'center' },
  pos: { width: 27, color: '#BED4ED', fontFamily: 'Outfit_700Bold', fontSize: 10 },
  metric: { alignItems: 'center', minWidth: 33 },
  ovr: { fontFamily: 'Outfit_800ExtraBold', fontSize: 13, color: '#5CE1B8' },
  btn: {
    minWidth: 76,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#213A53',
    borderRadius: 7,
    paddingHorizontal: 4,
  },
  shade: {
    flex: 1,
    backgroundColor: 'rgba(3,9,17,.84)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    maxHeight: '100%',
    width: '100%',
    maxWidth: 710,
    backgroundColor: '#14233A',
    padding: 12,
    borderRadius: 12,
    gap: 9,
  },
  settings: { gap: 9, paddingBottom: 16 },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  legend: { fontFamily: 'Outfit_700Bold', color: '#ABBDD7', fontSize: 11, width: 86 },
  number: { flexGrow: 1, minWidth: 90, gap: 4 },
});
