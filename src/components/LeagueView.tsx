import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  getMostCarded,
  getRoundShortDate,
  getTeamById,
  getTopAssists,
  getTopCleanSheets,
  getTopScorers,
  SeasonState,
} from '../engine/seasonEngine';
import { TeamCrest } from './TeamCrest';
import { CupView } from './CupView';

interface LeagueViewProps {
  season: SeasonState;
  userTeamId: string;
  onGoToCupMatch?: () => void;
}

type LeagueTab = 'tabela' | 'rodadas' | 'copa' | 'stats';
type StatCategory = 'goals' | 'assists' | 'cleanSheets' | 'cards';

export function LeagueView({
  season,
  userTeamId,
  onGoToCupMatch,
}: LeagueViewProps) {
  const [tab, setTab] = useState<LeagueTab>('tabela');
  const [statsComp, setStatsComp] = useState<'league' | 'cup'>('league');
  const [statCategory, setStatCategory] = useState<StatCategory>('goals');
  const [selectedRound, setSelectedRound] = useState<number>(
    Math.max(1, season.currentRound > 1 ? season.currentRound - 1 : 1)
  );

  const roundFixtures = useMemo(
    () => season.fixtures.filter((f) => f.round === selectedRound),
    [season.fixtures, selectedRound]
  );

  const scorers = useMemo(
    () => getTopScorers(season, 15, statsComp),
    [season, statsComp]
  );
  const assisters = useMemo(
    () => getTopAssists(season, 15, statsComp),
    [season, statsComp]
  );
  const cleanSheets = useMemo(
    () => getTopCleanSheets(season, 15, statsComp),
    [season, statsComp]
  );
  const carded = useMemo(
    () => getMostCarded(season, 15, statsComp),
    [season, statsComp]
  );

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>
          Tabela & Competições · {season.year}
        </Text>

        <View style={styles.tabSwitch}>
          {(
            [
              { id: 'tabela', label: 'Série A' },
              { id: 'rodadas', label: 'Rodadas' },
              { id: 'copa', label: 'Copa' },
              { id: 'stats', label: 'Estatísticas' },
            ] as { id: LeagueTab; label: string }[]
          ).map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[styles.tabBtn, tab === t.id && styles.tabBtnActive]}
            >
              <Text
                style={[styles.tabTxt, tab === t.id && styles.tabTxtActive]}
              >
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {tab === 'tabela' && (
        <View style={styles.card}>
          <View style={styles.tableHead}>
            <Text style={[styles.th, styles.colPos]}>#</Text>
            <Text style={[styles.th, styles.colClub]}>CLUBE</Text>
            <Text style={[styles.th, styles.colN]}>J</Text>
            <Text style={[styles.th, styles.colN]}>V</Text>
            <Text style={[styles.th, styles.colN]}>E</Text>
            <Text style={[styles.th, styles.colN]}>D</Text>
            <Text style={[styles.th, styles.colN]}>GP</Text>
            <Text style={[styles.th, styles.colN]}>GC</Text>
            <Text style={[styles.th, styles.colN]}>SG</Text>
            <Text style={[styles.th, styles.colPts]}>PTS</Text>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {season.standings.map((row, idx) => {
              const pos = idx + 1;
              const isUser = row.clubId === userTeamId;
              const isG4 = pos <= 4;
              const isZ4 = pos >= 17;
              const teamObj = getTeamById(row.clubId);

              return (
                <View
                  key={row.clubId}
                  style={[styles.row, isUser && styles.rowUser]}
                >
                  <Text
                    style={[
                      styles.tdMuted,
                      styles.colPos,
                      isG4 && styles.posG4,
                      isZ4 && styles.posZ4,
                    ]}
                  >
                    {pos}
                  </Text>
                  <View style={[styles.colClub, styles.clubCell]}>
                    <TeamCrest team={teamObj} size={16} />
                    <Text
                      style={[styles.tdClub, isUser && styles.tdClubUser]}
                      numberOfLines={1}
                    >
                      {row.clubName}
                    </Text>
                  </View>
                  <Text style={[styles.tdMuted, styles.colN]}>{row.played}</Text>
                  <Text style={[styles.tdMuted, styles.colN]}>{row.won}</Text>
                  <Text style={[styles.tdMuted, styles.colN]}>{row.drawn}</Text>
                  <Text style={[styles.tdMuted, styles.colN]}>{row.lost}</Text>
                  <Text style={[styles.tdMuted, styles.colN]}>{row.gf}</Text>
                  <Text style={[styles.tdMuted, styles.colN]}>{row.ga}</Text>
                  <Text style={[styles.tdMuted, styles.colN]}>
                    {row.gd > 0 ? `+${row.gd}` : row.gd}
                  </Text>
                  <Text style={[styles.tdPts, styles.colPts, isUser && styles.tdPtsUser]}>
                    {row.points}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {tab === 'rodadas' && (
        <View style={styles.card}>
          <View style={styles.roundNav}>
            <Pressable
              onPress={() => setSelectedRound((r) => Math.max(1, r - 1))}
              style={styles.navBtn}
            >
              <Text style={styles.navBtnTxt}>← Anterior</Text>
            </Pressable>
            <Text style={styles.roundTitle}>
              RODADA {selectedRound} · {getRoundShortDate(selectedRound, season.year)}
            </Text>
            <Pressable
              onPress={() => setSelectedRound((r) => Math.min(38, r + 1))}
              style={styles.navBtn}
            >
              <Text style={styles.navBtnTxt}>Próxima →</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {roundFixtures.map((fix) => {
              const home = getTeamById(fix.homeTeamId);
              const away = getTeamById(fix.awayTeamId);
              const isUser =
                fix.homeTeamId === userTeamId || fix.awayTeamId === userTeamId;
              return (
                <View
                  key={fix.id}
                  style={[styles.fixRow, isUser && styles.fixRowUser]}
                >
                  <View style={styles.fixTeamLeft}>
                    <Text style={styles.fixTeamTxt} numberOfLines={1}>
                      {home.name}
                    </Text>
                    <TeamCrest team={home} size={18} />
                  </View>

                  <View style={styles.fixScoreBox}>
                    <Text style={styles.fixScoreTxt}>
                      {fix.played
                        ? `${fix.homeGoals} × ${fix.awayGoals}`
                        : '×'}
                    </Text>
                  </View>

                  <View style={styles.fixTeamRight}>
                    <TeamCrest team={away} size={18} />
                    <Text style={styles.fixTeamTxt} numberOfLines={1}>
                      {away.name}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {tab === 'stats' && (() => {
        const activeList =
          statCategory === 'goals'
            ? scorers
            : statCategory === 'assists'
            ? assisters
            : statCategory === 'cleanSheets'
            ? cleanSheets
            : carded;

        const emptyMsg =
          statCategory === 'goals'
            ? 'Nenhum gol marcado ainda.'
            : statCategory === 'assists'
            ? 'Nenhuma assistência registrada ainda.'
            : statCategory === 'cleanSheets'
            ? 'Nenhum clean sheet registrado ainda.'
            : 'Nenhum cartão registrado ainda.';

        const colTitle =
          statCategory === 'goals'
            ? 'ARTILHEIROS'
            : statCategory === 'assists'
            ? 'ASSISTÊNCIAS'
            : statCategory === 'cleanSheets'
            ? 'CLEAN SHEETS (SEM SOFRER GOL)'
            : 'DISCIPLINA (CARTÕES)';

        return (
          <View style={{ flex: 1, gap: 8, minHeight: 0 }}>
            <View style={styles.statsControlsRow}>
              <View style={styles.compFilterRow}>
                <Pressable
                  onPress={() => setStatsComp('league')}
                  style={[
                    styles.compFilterBtn,
                    statsComp === 'league' && styles.compFilterBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.compFilterTxt,
                      statsComp === 'league' && styles.compFilterTxtActive,
                    ]}
                  >
                    Brasileirão
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setStatsComp('cup')}
                  style={[
                    styles.compFilterBtn,
                    statsComp === 'cup' && styles.compFilterBtnCupActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.compFilterTxt,
                      statsComp === 'cup' && styles.compFilterTxtCupActive,
                    ]}
                  >
                    Copa do Brasil
                  </Text>
                </Pressable>
              </View>

              <View style={styles.compFilterRow}>
                {(
                  [
                    { id: 'goals', label: 'Artilheiros' },
                    { id: 'assists', label: 'Assistências' },
                    { id: 'cleanSheets', label: 'Clean Sheets' },
                    { id: 'cards', label: 'Cartões' },
                  ] as { id: StatCategory; label: string }[]
                ).map((cat) => (
                  <Pressable
                    key={cat.id}
                    onPress={() => setStatCategory(cat.id)}
                    style={[
                      styles.compFilterBtn,
                      statCategory === cat.id && styles.compFilterBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.compFilterTxt,
                        statCategory === cat.id && styles.compFilterTxtActive,
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.statColTitle}>
                {colTitle} ·{' '}
                {statsComp === 'cup' ? 'COPA DO BRASIL' : 'BRASILEIRÃO'}
              </Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {activeList.length === 0 ? (
                  <Text style={styles.empty}>{emptyMsg}</Text>
                ) : (
                  activeList.map((p, idx) => {
                    const clubObj = getTeamById(p.clubId);
                    const valText =
                      statCategory === 'goals'
                        ? `${p.goals} G`
                        : statCategory === 'assists'
                        ? `${p.assists} A`
                        : statCategory === 'cleanSheets'
                        ? `${p.cleanSheets ?? 0} SG`
                        : `${p.yellowCards ?? 0}A / ${p.redCards ?? 0}V`;
                    return (
                      <View key={p.playerId} style={styles.leaderRow}>
                        <Text style={styles.leaderPos}>{idx + 1}.</Text>
                        <TeamCrest team={clubObj} size={16} />
                        <Text style={styles.leaderName} numberOfLines={1}>
                          {p.playerName} ({p.clubShort})
                        </Text>
                        <Text
                          style={[
                            styles.leaderVal,
                            statCategory === 'cards' && { color: '#FACC15' },
                          ]}
                        >
                          {valText}
                        </Text>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        );
      })()}

      {tab === 'copa' && (
        <View style={{ flex: 1, minHeight: 0 }}>
          <CupView
            cup={season.cup}
            pendingCupStage={season.pendingCupStage}
            userTeamId={userTeamId}
            budget={season.budget}
            onGoToCupMatch={() => onGoToCupMatch?.()}
          />
        </View>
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
  tabSwitch: {
    flexDirection: 'row',
    backgroundColor: '#0B1320',
    borderRadius: 7,
    padding: 2,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  tabBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 5,
  },
  tabBtnActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.18)',
  },
  tabTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  tabTxtActive: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
  },
  card: {
    flex: 1,
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 10,
    minHeight: 0,
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  th: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  rowUser: {
    backgroundColor: 'rgba(92, 225, 184, 0.1)',
    borderRadius: 6,
  },
  colPos: { width: 26, textAlign: 'center' },
  colClub: { flex: 1, paddingHorizontal: 4 },
  colN: { width: 28, textAlign: 'center' },
  colPts: { width: 34, textAlign: 'right', paddingRight: 4 },
  clubCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  posG4: { color: '#5CE1B8', fontFamily: 'Outfit_800ExtraBold' },
  posZ4: { color: '#F87171', fontFamily: 'Outfit_800ExtraBold' },
  tdMuted: { color: '#94A3B8', fontFamily: 'Outfit_500Medium', fontSize: 11 },
  tdClub: { color: '#E2E8F0', fontFamily: 'Outfit_600SemiBold', fontSize: 11.5, flexShrink: 1 },
  tdClubUser: { color: '#5CE1B8', fontFamily: 'Outfit_700Bold' },
  tdPts: { color: '#F8FAFC', fontFamily: 'Outfit_800ExtraBold', fontSize: 12 },
  tdPtsUser: { color: '#5CE1B8' },
  roundNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  navBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#162436',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  navBtnTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  roundTitle: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    letterSpacing: 0.7,
  },
  fixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 7,
    marginBottom: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  fixRowUser: {
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
  },
  fixTeamLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  fixTeamRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  fixTeamTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    flexShrink: 1,
  },
  fixScoreBox: {
    width: 58,
    alignItems: 'center',
    backgroundColor: '#0B1320',
    borderRadius: 6,
    paddingVertical: 3,
    marginHorizontal: 8,
  },
  fixScoreTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  statsCols: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 0,
  },
  statColTitle: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    letterSpacing: 0.9,
    marginBottom: 8,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
    gap: 6,
  },
  leaderPos: {
    width: 22,
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  leaderName: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  leaderVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  empty: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    paddingVertical: 18,
    textAlign: 'center',
  },
  compFilterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  statsControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  compFilterBtn: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#131F30',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  compFilterBtnActive: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
  },
  compFilterBtnCupActive: {
    borderColor: '#FACC15',
    backgroundColor: 'rgba(250, 204, 21, 0.14)',
  },
  compFilterTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  compFilterTxtActive: {
    color: '#5CE1B8',
  },
  compFilterTxtCupActive: {
    color: '#FACC15',
  },
});
