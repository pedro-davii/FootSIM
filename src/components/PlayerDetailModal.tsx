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
  visible: boolean;
  target: PlayerWithMeta | null;
  comparePool: PlayerWithMeta[];
  onClose: () => void;
}

const ATTR_ROWS: { key: keyof RosterPlayer['stats']; label: string }[] = [
  { key: 'fin', label: 'Finalização' },
  { key: 'pas', label: 'Passe' },
  { key: 'dri', label: 'Drible' },
  { key: 'fis', label: 'Físico' },
  { key: 'def', label: 'Defesa' },
];

export function PlayerDetailModal({
  visible,
  target,
  comparePool,
  onClose,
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
        <View style={styles.card}>
          {/* Topo */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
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
                <Text style={styles.closeTxt}>Fechar</Text>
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
                {ATTR_ROWS.map(({ key, label }) => {
                  const v1 = p1.stats[key];
                  const v2 = p2.stats[key];
                  const diff = v1 - v2;
                  return (
                    <View key={key} style={styles.compAttrRow}>
                      <Text
                        style={[
                          styles.compAttrVal,
                          diff > 0 && styles.diffPos,
                          diff < 0 && styles.diffNeg,
                        ]}
                      >
                        {v1}
                      </Text>
                      <View style={styles.compBarLeft}>
                        <View
                          style={[
                            styles.compBarFill,
                            {
                              width: `${Math.min(100, (v1 / 20) * 100)}%`,
                              backgroundColor: '#5CE1B8',
                            },
                          ]}
                        />
                      </View>
                      <Text style={styles.compAttrLabel}>{label}</Text>
                      <View style={styles.compBarRight}>
                        <View
                          style={[
                            styles.compBarFill,
                            {
                              width: `${Math.min(100, (v2 / 20) * 100)}%`,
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
                      >
                        {v2}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          ) : (
            /* Modo Detalhes Individuais */
            <ScrollView showsVerticalScrollIndicator={false}>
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
                {ATTR_ROWS.map(({ key, label }) => {
                  const v = p1.stats[key];
                  const barColor =
                    v >= 16 ? '#5CE1B8' : v >= 12 ? '#38BDF8' : '#94A3B8';
                  return (
                    <View key={key} style={styles.attrRow}>
                      <Text style={styles.attrLabel}>{label}</Text>
                      <View style={styles.attrTrack}>
                        <View
                          style={[
                            styles.attrFill,
                            {
                              width: `${Math.min(100, (v / 20) * 100)}%`,
                              backgroundColor: barColor,
                            },
                          ]}
                        />
                      </View>
                      <Text style={[styles.attrNum, { color: barColor }]}>
                        {v}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
