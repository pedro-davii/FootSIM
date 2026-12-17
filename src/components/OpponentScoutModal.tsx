import { legacyCupRoster } from '../engine/divisions';
import React, { useMemo } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  buildBestSquadFromRoster,
  getSquadForClub,
  Player,
} from '../data/squadMock';
import { SeasonState } from '../engine/seasonEngine';
import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface OpponentScoutModalProps {
  visible: boolean;
  userTeam: Team;
  opponentTeam: Team;
  userStarters: Player[];
  season: SeasonState;
  onClose: () => void;
}

function computeSectors(players: Player[]): {
  att: number;
  mid: number;
  def: number;
} {
  const att: number[] = [];
  const mid: number[] = [];
  const def: number[] = [];
  for (const p of players) {
    if (p.position === 'ATA' || p.position === 'PE' || p.position === 'PD') {
      att.push(p.ovr);
    } else if (
      p.position === 'MEI' ||
      p.position === 'MC' ||
      p.position === 'VOL' ||
      p.position === 'ME' ||
      p.position === 'MD'
    ) {
      mid.push(p.ovr);
    } else {
      def.push(p.ovr);
    }
  }
  const avg = (a: number[]) =>
    a.length > 0 ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 75;
  return { att: avg(att), mid: avg(mid), def: avg(def) };
}

export function OpponentScoutModal({
  visible,
  userTeam,
  opponentTeam,
  userStarters,
  season,
  onClose,
}: OpponentScoutModalProps) {
  const oppSquad = useMemo(() => {
    const dynRoster = season.clubRosters[opponentTeam.id] ?? legacyCupRoster(opponentTeam.id,season.year);
    if (dynRoster && dynRoster.length >= 11) {
      return buildBestSquadFromRoster(dynRoster, season.playerCondition);
    }
    return getSquadForClub(opponentTeam.id);
  }, [opponentTeam.id, season.clubRosters, season.playerCondition,season.year]);

  const mySec = useMemo(() => computeSectors(userStarters), [userStarters]);
  const oppSec = useMemo(
    () => computeSectors(oppSquad.starters),
    [oppSquad.starters]
  );

  const sameLeague = season.standings.some(s=>s.clubId===opponentTeam.id);
  const table = sameLeague ? season.standings : season.otherStandings;
  const oppStandingIdx = table.findIndex(
    (s) => s.clubId === opponentTeam.id
  );
  const oppStanding =
    oppStandingIdx >= 0 ? table[oppStandingIdx] : undefined;

  const oppTopScorer = useMemo(
    () =>
      Object.values(season.playerStats)
        .filter((s) => s.clubId === opponentTeam.id && s.goals > 0)
        .sort((a, b) => b.goals - a.goals)[0],
    [season.playerStats, opponentTeam.id]
  );

  const oppRecent = useMemo(() => {
    return (sameLeague ? season.fixtures : season.otherFixtures)
      .filter(
        (f) =>
          f.played &&
          (f.homeTeamId === opponentTeam.id || f.awayTeamId === opponentTeam.id)
      )
      .slice(-5)
      .map((f) => {
        const isH = f.homeTeamId === opponentTeam.id;
        const gf = (isH ? f.homeGoals : f.awayGoals) ?? 0;
        const ga = (isH ? f.awayGoals : f.homeGoals) ?? 0;
        return gf > ga ? 'V' : gf < ga ? 'D' : 'E';
      });
  }, [season.fixtures, season.otherFixtures,sameLeague, opponentTeam.id]);

  const rows: { label: string; mine: number; opp: number }[] = [
    { label: 'Ataque', mine: mySec.att, opp: oppSec.att },
    { label: 'Meio-campo', mine: mySec.mid, opp: oppSec.mid },
    { label: 'Defesa', mine: mySec.def, opp: oppSec.def },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <TeamCrest team={opponentTeam} size={30} />
              <View>
                <Text style={styles.kicker}>RELATÓRIO DO RIVAL</Text>
                <Text style={styles.title}>{opponentTeam.name}</Text>
                <Text style={styles.sub}>
                  {oppStandingIdx >= 0 ? `${oppStandingIdx + 1}º lugar` : 'Copa do Brasil'}{' '}
                  · {oppStanding?.points ?? 0} pts ·{' '}
                  {opponentTeam.stadium ?? 'Estádio'}
                </Text>
              </View>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeTxt}>Fechar</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Comparativo de Setores */}
            <View style={styles.box}>
              <View style={styles.boxHead}>
                <Text style={styles.myClub}>{userTeam.shortName}</Text>
                <Text style={styles.boxTitle}>COMPARATIVO DE SETORES</Text>
                <Text style={styles.oppClub}>{opponentTeam.shortName}</Text>
              </View>

              {rows.map((r) => (
                <View key={r.label} style={styles.barRow}>
                  <Text
                    style={[
                      styles.numVal,
                      r.mine >= r.opp ? styles.adv : styles.dis,
                    ]}
                  >
                    {r.mine}
                  </Text>
                  <View style={styles.trackLeft}>
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${Math.min(100, r.mine)}%`,
                          backgroundColor: '#5CE1B8',
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.barLabel}>{r.label}</Text>
                  <View style={styles.trackRight}>
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${Math.min(100, r.opp)}%`,
                          backgroundColor: '#38BDF8',
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.numVal,
                      { textAlign: 'right' },
                      r.opp > r.mine ? styles.adv : styles.dis,
                    ]}
                  >
                    {r.opp}
                  </Text>
                </View>
              ))}
            </View>

            {/* Forma Recente + Artilheiro */}
            <View style={styles.infoRow}>
              <View style={[styles.box, { flex: 1 }]}>
                <Text style={styles.boxTitle}>ÚLTIMOS 5 JOGOS</Text>
                {oppRecent.length === 0 ? (
                  <Text style={styles.mutedTxt}>Início de campeonato</Text>
                ) : (
                  <View style={styles.formDots}>
                    {oppRecent.map((res, i) => (
                      <View
                        key={i}
                        style={[
                          styles.formDot,
                          res === 'V'
                            ? styles.dotV
                            : res === 'D'
                            ? styles.dotD
                            : styles.dotE,
                        ]}
                      >
                        <Text style={styles.dotTxt}>{res}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              <View style={[styles.box, { flex: 1 }]}>
                <Text style={styles.boxTitle}>DESTAQUE OFENSIVO</Text>
                <Text style={styles.highlightVal} numberOfLines={1}>
                  {oppTopScorer
                    ? `${oppTopScorer.playerName} (${oppTopScorer.goals}G)`
                    : `${oppSquad.starters[oppSquad.starters.length - 1]?.name ?? '—'} (OVR ${oppSquad.starters[oppSquad.starters.length - 1]?.ovr ?? '—'})`}
                </Text>
              </View>
            </View>

            {/* Provável Escalação */}
            <View style={styles.box}>
              <Text style={styles.boxTitle}>PROVÁVEL 11 DO RIVAL</Text>
              <View style={styles.lineupGrid}>
                {oppSquad.starters.map((p) => (
                  <View key={p.id} style={styles.playerChip}>
                    <Text style={styles.chipPos}>{p.position}</Text>
                    <Text style={styles.chipName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.chipOvr}>{p.ovr}</Text>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>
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
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  kicker: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    letterSpacing: 1,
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
  closeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  closeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  box: {
    backgroundColor: '#0C1524',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    padding: 11,
    gap: 8,
    marginBottom: 8,
  },
  boxHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  boxTitle: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  myClub: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  oppClub: {
    color: '#38BDF8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  numVal: {
    width: 24,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  adv: { color: '#4ADE80' },
  dis: { color: '#94A3B8' },
  trackLeft: {
    flex: 1,
    height: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  trackRight: {
    flex: 1,
    height: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 99,
  },
  barLabel: {
    width: 74,
    textAlign: 'center',
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  infoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  mutedTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
  },
  formDots: {
    flexDirection: 'row',
    gap: 5,
  },
  formDot: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotV: { backgroundColor: 'rgba(92, 225, 184, 0.22)' },
  dotE: { backgroundColor: 'rgba(148, 163, 184, 0.22)' },
  dotD: { backgroundColor: 'rgba(248, 113, 113, 0.22)' },
  dotTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  highlightVal: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
  },
  lineupGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  playerChip: {
    width: '48.8%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipPos: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    width: 26,
  },
  chipName: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
  },
  chipOvr: {
    color: '#38BDF8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
});
