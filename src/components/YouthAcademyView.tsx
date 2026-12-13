import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ACADEMY_LEVEL_INFO,
  FACILITY_UPGRADE_COSTS,
  formatFacilityStars,
  formatMoneyBRL,
  getPotentialRange,
  RosterPlayer,
} from '../engine/marketEngine';
import { Team } from '../types/game';
import { SparklesIcon, StarRating } from './Icons';

interface YouthAcademyViewProps {
  team: Team;
  year: number;
  academyLevel: number;
  budget: number;
  youthAcademy: RosterPlayer[];
  onPromoteYouth: (player: RosterPlayer) => void;
  onUpgradeAcademy: () => void;
}

const STAT_KEYS: { key: keyof RosterPlayer['stats']; label: string }[] = [
  { key: 'fin', label: 'FIN' },
  { key: 'pas', label: 'PAS' },
  { key: 'dri', label: 'DRI' },
  { key: 'fis', label: 'FIS' },
  { key: 'def', label: 'DEF' },
];

export function YouthAcademyView({
  team,
  year,
  academyLevel,
  budget,
  youthAcademy,
  onPromoteYouth,
  onUpgradeAcademy,
}: YouthAcademyViewProps) {
  const acInfo = ACADEMY_LEVEL_INFO[academyLevel] ?? ACADEMY_LEVEL_INFO[2];
  const upgradeCost = FACILITY_UPGRADE_COSTS[academyLevel];
  const canUpgrade = typeof upgradeCost === 'number' && budget >= upgradeCost;

  const handleUpgradePress = () => {
    if (typeof upgradeCost !== 'number') return;
    if (budget < upgradeCost) {
      Alert.alert(
        'Caixa insuficiente',
        `Você precisa de ${formatMoneyBRL(upgradeCost)} para expandir a Academia (caixa atual: ${formatMoneyBRL(budget)}).`
      );
      return;
    }
    Alert.alert(
      'Expandir Academia de Base',
      `Investir ${formatMoneyBRL(upgradeCost)} para evoluir a Academia para ${formatFacilityStars(academyLevel + 1)} estrelas (${ACADEMY_LEVEL_INFO[academyLevel + 1]?.name})? As próximas fornadas virão com OVRs e potenciais mais altos!`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Expandir', onPress: onUpgradeAcademy },
      ]
    );
  };

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Categorias de Base · Sub-20</Text>
          <Text style={styles.sub}>
            {team.name} · Fornada {year} · Promova promessas gratuitamente ao
            elenco profissional
          </Text>
        </View>
        <View style={styles.countPill}>
          <Text style={styles.countLabel}>
            ACADEMIA {formatFacilityStars(academyLevel)}★ (NV {academyLevel}/10)
          </Text>
          <Text style={styles.countVal}>{acInfo.name}</Text>
        </View>
      </View>

      {/* Card de Nível da Academia */}
      <View style={styles.facilityCard}>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <StarRating level={academyLevel} size={15} color="#FACC15" />
            <Text style={styles.facilityDesc}>
              {formatFacilityStars(academyLevel)} / 5.0
            </Text>
          </View>
          <Text style={styles.facilityDesc}>
            {acInfo.desc} (OVR esperado: {acInfo.ovrMin}–{acInfo.ovrMax} ·
            Potencial: {acInfo.potMin}–{acInfo.potMax})
          </Text>
        </View>

        {typeof upgradeCost === 'number' ? (
          <Pressable
            onPress={handleUpgradePress}
            style={[
              styles.upgradeBtn,
              !canUpgrade && styles.upgradeBtnDisabled,
            ]}
          >
            <Text
              style={[
                styles.upgradeBtnTxt,
                !canUpgrade && styles.upgradeBtnTxtDisabled,
              ]}
            >
              Expandir {formatFacilityStars(academyLevel + 1)}★ ·{' '}
              {formatMoneyBRL(upgradeCost)}
            </Text>
          </Pressable>
        ) : (
          <Text style={styles.maxLvlTxt}>5.0★ Máximo</Text>
        )}
      </View>

      {youthAcademy.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Fornada {year} encerrada</Text>
          <Text style={styles.emptySub}>
            Todas as promessas desta temporada já foram promovidas ao
            profissional. Novos garotos chegam na virada de temporada!
          </Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.grid}
          showsVerticalScrollIndicator={false}
        >
          {youthAcademy.map((p) => {
            const pot = getPotentialRange(p);
            return (
              <View key={p.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.posBadge}>
                    <Text style={styles.posTxt}>{p.position}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.meta}>
                      {p.age} anos · {p.positions.join(', ')}
                    </Text>
                  </View>
                  <View style={styles.ovrWrap}>
                    <Text style={styles.ovrLabel}>OVR</Text>
                    <Text style={styles.ovrVal}>{p.ovr}</Text>
                  </View>
                </View>

                <View style={styles.potRow}>
                  <Text style={styles.potLabel}>POTENCIAL ESTIMADO</Text>
                  <Text style={styles.potVal}>{pot.label}</Text>
                </View>

                <View style={styles.statsBox}>
                  {STAT_KEYS.map(({ key, label }) => {
                    const v = p.stats[key];
                    const color =
                      v >= 14 ? '#5CE1B8' : v >= 11 ? '#38BDF8' : '#94A3B8';
                    return (
                      <View key={key} style={styles.statRow}>
                        <Text style={styles.statLbl}>{label}</Text>
                        <View style={styles.statTrack}>
                          <View
                            style={[
                              styles.statFill,
                              {
                                width: `${Math.min(100, (v / 20) * 100)}%`,
                                backgroundColor: color,
                              },
                            ]}
                          />
                        </View>
                        <Text style={[styles.statNum, { color }]}>{v}</Text>
                      </View>
                    );
                  })}
                </View>

                <Pressable
                  onPress={() => onPromoteYouth(p)}
                  style={({ pressed }) => [
                    styles.promoteBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <SparklesIcon size={13} color="#06201A" />
                  <Text style={styles.promoteTxt}>Promover ao Profissional</Text>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 10,
    minHeight: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 20,
  },
  sub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
  },
  countPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  countLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.9,
  },
  countVal: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  scroll: {
    flex: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 16,
  },
  card: {
    width: '48.8%',
    backgroundColor: '#131F30',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 12,
    gap: 9,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  posBadge: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.45)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  posTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  name: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13.5,
  },
  meta: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  ovrWrap: {
    alignItems: 'center',
    backgroundColor: '#0C1524',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ovrLabel: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8,
  },
  ovrVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
  },
  potRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(250, 204, 21, 0.08)',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.25)',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  potLabel: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    letterSpacing: 0.6,
  },
  potVal: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  statsBox: {
    gap: 5,
    backgroundColor: '#0C1524',
    borderRadius: 8,
    padding: 8,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statLbl: {
    width: 26,
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  statTrack: {
    flex: 1,
    height: 5,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  statFill: {
    height: '100%',
    borderRadius: 99,
  },
  statNum: {
    width: 18,
    textAlign: 'right',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  promoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#6EE7B7',
    borderRadius: 8,
    paddingVertical: 8,
  },
  promoteTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  emptyCard: {
    backgroundColor: '#131F30',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 20,
    gap: 6,
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
  },
  emptySub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
  },
  pressed: {
    opacity: 0.8,
  },
  facilityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.28)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  levelBars: {
    flexDirection: 'row',
    gap: 5,
  },
  levelSeg: {
    flex: 1,
    height: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  levelSegActive: {
    backgroundColor: '#FACC15',
  },
  facilityDesc: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  upgradeBtn: {
    backgroundColor: '#FACC15',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  upgradeBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  upgradeBtnTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  upgradeBtnTxtDisabled: {
    color: '#64748B',
  },
  maxLvlTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
});
