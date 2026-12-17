import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';
import { reais, contractDate, renewalOutlook } from '../engine/contracts';
import { ContractSignal, ContractSummary } from './ContractsView';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  computePlayerMarketValue,
  formatMoneyBRL,
  getPotentialRange,
  RosterPlayer,
} from '../engine/marketEngine';
import { PlayerSeasonStat } from '../engine/seasonEngine';
import { CompareIcon } from './Icons';

export interface PlayerWithMeta {
  player: RosterPlayer;
  clubName?: string;
  condition?: number;
  stats?: PlayerSeasonStat;
}

interface PlayerDetailModalProps {
  profile?: {team:Team; status:string; date:string};
  visible: boolean;
  target: PlayerWithMeta | null;
  comparePool: PlayerWithMeta[];
  onClose: () => void;
}

function getAvgRating(st?: PlayerSeasonStat): number {
  if (!st || !st.ratingCount || !st.ratingSum) return 0;
  return st.ratingSum / st.ratingCount;
}

export function PlayerDetailModal({
  visible,
  target,
  comparePool,
  onClose,
  profile,
}: PlayerDetailModalProps) {
  const [pickingCompare, setPickingCompare] = useState(false);
  const [compareSearch, setCompareSearch] = useState('');
  const [compareTarget, setCompareTarget] = useState<PlayerWithMeta | null>(
    null
  );

  const handleClose = () => {
    setPickingCompare(false);
    setCompareTarget(null);
    setCompareSearch('');
    onClose();
  };

  const filteredPool = useMemo(() => {
    if (!target) return [];
    const q = compareSearch.trim().toLowerCase();
    return comparePool
      .filter((item) => {
        if (item.player.id === target.player.id) return false;
        if (!q) return true;
        return (
          item.player.name.toLowerCase().includes(q) ||
          item.player.position.toLowerCase().includes(q) ||
          (item.clubName ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.player.ovr - a.player.ovr)
      .slice(0, 40);
  }, [comparePool, target, compareSearch]);

  if (!target) return null;

  const p1 = target.player;
  const val1 = computePlayerMarketValue(p1);
  const potRange1 = getPotentialRange(p1);
  const p2 = compareTarget?.player ?? null;
  const val2 = p2 ? computePlayerMarketValue(p2) : 0;
  const potRange2 = p2 ? getPotentialRange(p2) : null;

  const content = (
        <View style={profile ? styles.page : styles.card}>
          {/* Topo */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              {profile && <TeamCrest team={profile.team} size={32}/>}
              <View style={styles.posPill}>
                <Text style={styles.posPillTxt}>{p1.position}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {p2 ? `${p1.name}  ×  ${p2.name}` : p1.name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {p2
                    ? `Comparação direta (${p1.position} × ${p2.position})`
                    : profile ? [target.clubName,p1.nationality,p1.age+' anos',p1.number!=null?'#'+p1.number:null].filter(Boolean).join(' · ')
                    : `${target.clubName ?? 'Elenco'} · ${p1.age} anos · Posições: ${p1.positions.join(', ')}`}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {!p2 ? (
                <Pressable
                  onPress={() => setPickingCompare((v) => !v)}
                  style={[
                    styles.compareBtn,
                    pickingCompare && styles.compareBtnActive,
                  ]}
                >
                  <CompareIcon
                    size={13}
                    color={pickingCompare ? '#0A111B' : '#5CE1B8'}
                  />
                  <Text
                    style={[
                      styles.compareBtnTxt,
                      pickingCompare && styles.compareBtnTxtActive,
                    ]}
                  >
                    {pickingCompare ? 'Voltar' : 'Comparar'}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    setCompareTarget(null);
                    setPickingCompare(false);
                  }}
                  style={styles.compareBtn}
                >
                  <Text style={styles.compareBtnTxt}>Limpar</Text>
                </Pressable>
              )}

              <Pressable onPress={handleClose} style={styles.closeBtn}>
                <Text style={styles.closeTxt}>{profile?'Voltar':'Fechar'}</Text>
              </Pressable>
            </View>
          </View>

          {pickingCompare && !p2 ? (
            <View style={styles.pickerWrap}>
              <TextInput
                value={compareSearch}
                onChangeText={setCompareSearch}
                placeholder="Buscar jogador ou clube para comparar..."
                placeholderTextColor="#64748B"
                style={styles.searchInput}
              />
              <ScrollView
                style={styles.pickerList}
                contentContainerStyle={{ gap: 5 }}
                showsVerticalScrollIndicator={false}
              >
                {filteredPool.map((item) => (
                  <Pressable
                    key={item.player.id}
                    onPress={() => {
                      setCompareTarget(item);
                      setPickingCompare(false);
                    }}
                    style={styles.pickerRow}
                  >
                    <View style={styles.miniPos}>
                      <Text style={styles.miniPosTxt}>
                        {item.player.position}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.pickerName} numberOfLines={1}>
                        {item.player.name}
                      </Text>
                      <Text style={styles.pickerSub} numberOfLines={1}>
                        {item.clubName ?? 'Elenco'} · {item.player.age} anos
                      </Text>
                    </View>
                    <Text style={styles.pickerOvr}>{item.player.ovr}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : p2 ? (
            /* Modo Comparação Lado a Lado */
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.compHeaderRow}>
                <View style={styles.compSide}>
                  <Text style={styles.compName} numberOfLines={1}>
                    {p1.name}
                  </Text>
                  <Text style={styles.compSub}>
                    {p1.position} · {p1.age}a · Pot. {potRange1.label}
                  </Text>
                  <Text style={styles.compOvr}>{p1.ovr}</Text>
                </View>

                <View style={styles.compMid}>
                  <Text style={styles.compVs}>OVR</Text>
                  <Text
                    style={[
                      styles.compDiff,
                      p1.ovr > p2.ovr
                        ? styles.diffPos
                        : p1.ovr < p2.ovr
                        ? styles.diffNeg
                        : styles.diffZero,
                    ]}
                  >
                    {p1.ovr - p2.ovr > 0
                      ? `+${p1.ovr - p2.ovr}`
                      : `${p1.ovr - p2.ovr}`}
                  </Text>
                </View>

                <View style={[styles.compSide, { alignItems: 'flex-end' }]}>
                  <Text style={styles.compName} numberOfLines={1}>
                    {p2.name}
                  </Text>
                  <Text style={styles.compSub}>
                    {p2.position} · {p2.age}a · Pot. {potRange2?.label}
                  </Text>
                  <Text style={[styles.compOvr, { color: '#38BDF8' }]}>
                    {p2.ovr}
                  </Text>
                </View>
              </View>

              <View style={styles.attrsBox}>
                {(() => {
                  const r1 = getAvgRating(target.stats);
                  const r2 = getAvgRating(compareTarget?.stats);
                  const rows: {
                    label: string;
                    v1Text: string;
                    v2Text: string;
                    n1: number;
                    n2: number;
                    max: number;
                    lowerBetter?: boolean;
                  }[] = [
                    {
                      label: 'OVR',
                      v1Text: `${p1.ovr}`,
                      v2Text: `${p2.ovr}`,
                      n1: p1.ovr,
                      n2: p2.ovr,
                      max: 99,
                    },
                    {
                      label: 'Potencial Est.',
                      v1Text: potRange1.label.replace(' (No auge)', ''),
                      v2Text: (potRange2?.label ?? `${p2.ovr}`).replace(' (No auge)', ''),
                      n1: potRange1.max,
                      n2: potRange2?.max ?? p2.ovr,
                      max: 99,
                    },
                    {
                      label: 'Idade',
                      v1Text: `${p1.age}a`,
                      v2Text: `${p2.age}a`,
                      n1: p1.age,
                      n2: p2.age,
                      max: 42,
                      lowerBetter: true,
                    },
                    {
                      label: 'Valor (R$M)',
                      v1Text: formatMoneyBRL(val1),
                      v2Text: formatMoneyBRL(val2),
                      n1: val1,
                      n2: val2,
                      max: Math.max(10, val1, val2),
                    },
                    {
                      label: 'Gols',
                      v1Text: `${target.stats?.goals ?? 0}`,
                      v2Text: `${compareTarget?.stats?.goals ?? 0}`,
                      n1: target.stats?.goals ?? 0,
                      n2: compareTarget?.stats?.goals ?? 0,
                      max: Math.max(10, target.stats?.goals ?? 0, compareTarget?.stats?.goals ?? 0),
                    },
                    {
                      label: 'Assistências',
                      v1Text: `${target.stats?.assists ?? 0}`,
                      v2Text: `${compareTarget?.stats?.assists ?? 0}`,
                      n1: target.stats?.assists ?? 0,
                      n2: compareTarget?.stats?.assists ?? 0,
                      max: Math.max(10, target.stats?.assists ?? 0, compareTarget?.stats?.assists ?? 0),
                    },
                    {
                      label: 'Nota Média',
                      v1Text: r1 > 0 ? r1.toFixed(1) : '–',
                      v2Text: r2 > 0 ? r2.toFixed(1) : '–',
                      n1: r1,
                      n2: r2,
                      max: 10,
                    },
                  ];
                  return rows.map((row) => {
                    const diff = row.lowerBetter ? row.n2 - row.n1 : row.n1 - row.n2;
                    return (
                      <View key={row.label} style={styles.compAttrRow}>
                        <Text
                          style={[
                            styles.compAttrVal,
                            diff > 0 && styles.diffPos,
                            diff < 0 && styles.diffNeg,
                          ]}
                          numberOfLines={1}
                        >
                          {row.v1Text}
                        </Text>
                        <View style={styles.compBarLeft}>
                          <View
                            style={[
                              styles.compBarFill,
                              {
                                width: `${Math.min(100, (row.n1 / Math.max(1, row.max)) * 100)}%`,
                                backgroundColor: '#5CE1B8',
                              },
                            ]}
                          />
                        </View>
                        <Text style={styles.compAttrLabel}>{row.label}</Text>
                        <View style={styles.compBarRight}>
                          <View
                            style={[
                              styles.compBarFill,
                              {
                                width: `${Math.min(100, (row.n2 / Math.max(1, row.max)) * 100)}%`,
                                backgroundColor: '#38BDF8',
                              },
                            ]}
                          />
                        </View>
                        <Text
                          style={[
                            styles.compAttrVal,
                            { textAlign: 'right' },
                            diff < 0 && styles.diffPos,
                            diff > 0 && styles.diffNeg,
                          ]}
                          numberOfLines={1}
                        >
                          {row.v2Text}
                        </Text>
                      </View>
                    );
                  });
                })()}
              </View>
            </ScrollView>
          ) : profile ? (
            <PerformanceProfile target={target} profile={profile}/>
          ) : (
            /* Modo Detalhes Individuais */
            <ScrollView showsVerticalScrollIndicator={false}>
              <ContractSummary player={p1}/>
              <View style={styles.kpiRow}>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>OVR</Text>
                  <Text style={[styles.kpiVal, { color: '#5CE1B8' }]}>
                    {p1.ovr}
                  </Text>
                </View>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>POTENCIAL EST.</Text>
                  <Text style={[styles.kpiVal, { color: '#FACC15' }]}>
                    {potRange1.label}
                  </Text>
                </View>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>VALOR</Text>
                  <Text style={styles.kpiVal}>{formatMoneyBRL(val1)}</Text>
                </View>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>GOLS / ASS</Text>
                  <Text style={styles.kpiVal}>
                    {target.stats?.goals ?? 0} / {target.stats?.assists ?? 0}
                  </Text>
                </View>
              </View>

              <View style={styles.attrsBox}>
                {[
                  { label: 'Nome Completo', value: p1.fullName ?? p1.name },
                  { label: 'Camisa', value: p1.number ? `#${p1.number}` : '–' },
                  { label: 'Nacionalidade', value: p1.nationality || 'Brasil' },
                  {
                    label: 'Nascimento',
                    value: p1.birthDate ? `${p1.birthDate} (${p1.age} anos)` : `${p1.age} anos`,
                  },
                  {
                    label: 'Condição Física',
                    value: `${Math.round(target.condition ?? 100)}%`,
                  },
                  {
                    label: 'Nota Média',
                    value:
                      getAvgRating(target.stats) > 0
                        ? getAvgRating(target.stats).toFixed(1)
                        : 'Sem jogos',
                  },
                ].map((info) => (
                  <View key={info.label} style={styles.attrRow}>
                    <Text style={styles.attrLabel}>{info.label}</Text>
                    <Text
                      style={[
                        styles.attrNum,
                        { flex: 1, textAlign: 'right', color: '#E2E8F0' },
                      ]}
                      numberOfLines={1}
                    >
                      {info.value}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
  );
  if (profile) return content;
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        {content}
      </View>
    </Modal>
  );
}

function PerformanceProfile({target,profile}:{target:PlayerWithMeta;profile:NonNullable<PlayerDetailModalProps['profile']>}) {
  const {player:p,stats:st} = target;
  const pot = getPotentialRange(p);
  const c = p.contract;
  const borrowed = c && c.clubId!==profile.team.id;
  const talk = c && renewalOutlook(p,profile.date).active;
  const rating = getAvgRating(st);
  const detail = (label:string,value:React.ReactNode) => (
    <View style={styles.detail}>
      <Text style={styles.caption}>{label}</Text>
      {typeof value==='string' ? <Text numberOfLines={1} style={styles.value}>{value}</Text> : value}
    </View>
  );
  const stats = [
    ['Jogos',st?.matches??0],['Gols',st?.goals??0],['Assist.',st?.assists??0],
    ...(p.isGoalkeeper ? [['Sem sofrer gols',st?.cleanSheets??0]] : []),
    ['CA',st?.yellowCards??0],['CV',st?.redCards??0],['Média',rating?rating.toFixed(1):'—']
  ] as const;
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <View style={styles.columns}>
        <View style={styles.block}>
          <View style={styles.detail}>
            <Text style={styles.section}>OVR  {p.ovr}</Text>
            <Text style={[styles.section,{color:'#FACC15'}]}>POT  {pot.min===pot.max?pot.max:pot.min+'–'+pot.max}</Text>
          </View>
          {detail('Valor',formatMoneyBRL(computePlayerMarketValue(p)))}
          {detail('Condição',Math.round(target.condition??100)+'%')}
          {detail('Situação',profile.status)}
          {c && detail('Satisfação',<ContractSignal kind="happiness" value={c.happiness}/>)}
          {c && detail('Interesse em ficar',<ContractSignal kind="interest" value={c.interest}/>)}
        </View>
        <View style={styles.block}>
          <Text style={styles.section}>{borrowed?'EMPRÉSTIMO':'CONTRATO'}</Text>
          {detail('Salário mensal',c?reais(c.monthly):'—')}
          {detail('Vencimento',c?contractDate(c.expires):'—')}
          {detail('Multa',c?formatMoneyBRL(c.clause):'—')}
          {detail('Importância',c?.role??'—')}
          {detail('Negociação',borrowed?'Clube de origem':!c?'—':talk?.response==='refused'?'Recusada':talk?'Contraproposta':'Disponível')}
        </View>
      </View>
      <View style={[styles.block,{flexBasis:'auto'}]}>
        <Text style={styles.section}>DESEMPENHO NA TEMPORADA</Text>
        <View style={styles.columns}>
          {stats.map(([label,value])=><View key={label} style={{flex:1,alignItems:'center'}}>
            <Text style={styles.caption}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>)}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page:{flex:1,gap:10},
  body:{gap:8,paddingBottom:4},
  columns:{flexDirection:'row',gap:8},
  block:{flexGrow:1,flexBasis:0,minWidth:0,backgroundColor:'#131F30',paddingHorizontal:13,paddingVertical:9,borderRadius:10,gap:4},
  detail:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:6,minHeight:18},
  caption:{color:'#A7BBD1',fontFamily:'Outfit_500Medium',fontSize:11},
  section:{color:'#5CE1B8',fontFamily:'Outfit_800ExtraBold',fontSize:12},
  value:{color:'#F1F5F9',fontFamily:'Outfit_700Bold',fontSize:12,flexShrink:1},
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '88%',
    backgroundColor: '#111C2D',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  posPill: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
    borderWidth: 1,
    borderColor: '#5CE1B8',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  posPillTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 16,
  },
  sub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderWidth: 1,
    borderColor: '#5CE1B8',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  compareBtnActive: {
    backgroundColor: '#5CE1B8',
  },
  compareBtnTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  compareBtnTxtActive: {
    color: '#0A111B',
  },
  closeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  closeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  kpiBox: {
    flex: 1,
    backgroundColor: '#0C1524',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  kpiLabel: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.7,
  },
  kpiVal: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
    marginTop: 2,
  },
  attrsBox: {
    backgroundColor: '#0C1524',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    padding: 12,
    gap: 9,
  },
  attrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  attrLabel: {
    width: 82,
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  attrTrack: {
    flex: 1,
    height: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  attrFill: {
    height: '100%',
    borderRadius: 99,
  },
  attrNum: {
    width: 24,
    textAlign: 'right',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  pickerWrap: {
    gap: 8,
    maxHeight: 280,
  },
  searchInput: {
    backgroundColor: '#0C1524',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 11,
    paddingVertical: 7,
    color: '#F8FAFC',
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
  },
  pickerList: {
    maxHeight: 220,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0C1524',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  miniPos: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    width: 36,
    alignItems: 'center',
  },
  miniPosTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
  },
  pickerName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  pickerSub: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
  pickerOvr: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13,
  },
  compHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  compSide: {
    flex: 1,
    minWidth: 0,
  },
  compName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  compSub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
  compOvr: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 20,
    marginTop: 2,
  },
  compMid: {
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  compVs: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  compDiff: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13,
  },
  diffPos: {
    color: '#4ADE80',
  },
  diffNeg: {
    color: '#F87171',
  },
  diffZero: {
    color: '#94A3B8',
  },
  compAttrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  compAttrVal: {
    width: 22,
    color: '#E2E8F0',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  compAttrLabel: {
    width: 72,
    textAlign: 'center',
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  compBarLeft: {
    flex: 1,
    height: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  compBarRight: {
    flex: 1,
    height: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  compBarFill: {
    height: '100%',
    borderRadius: 99,
  },
});
