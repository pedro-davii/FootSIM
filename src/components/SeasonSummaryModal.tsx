import { rounds, leagues } from '../data/world';
import {leagueData} from '../engine/divisions';
import React, { useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { promoted } from '../engine/divisions';
import {
  getTeamById,
  getTopAssists,
  getTopCleanSheets,
  getTopScorers,
  movementLabel,
  SeasonState,
} from '../engine/seasonEngine';
import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface SeasonSummaryViewProps {
  team: Team;
  season: SeasonState;
  onBack: () => void;
  onStartNextSeason: () => void;
}

export function SeasonSummaryView({
  team,
  season,
  onBack,
  onStartNextSeason,
}: SeasonSummaryViewProps) {
  const summary = useMemo(() => {
    const userIdx = season.standings.findIndex((s) => s.clubId === team.id);
    const userPos = userIdx >= 0 ? userIdx + 1 : 0;
    const userRow = season.standings[userIdx];
    const played = userRow?.played ?? rounds(season.leagueName);
    const pts = userRow?.points ?? 0;
    const pct = played > 0 ? Math.round((pts / (played * 3)) * 100) : 0;
    const sg = userRow ? userRow.gf - userRow.ga : 0;

    const serieATable=leagueData(season,'Série A').standings;
    const {standings:serieBTable,fixtures:serieBFixtures}=leagueData(season,'Série B');
    const champions: { comp: string; club: Team; detail?: string }[] = [];
    if (serieATable[0]) {
      champions.push({
        comp: 'Brasileirão Série A',
        club: getTeamById(serieATable[0].clubId),
        detail: `${serieATable[0].points} pts`,
      });
    }
    if (serieBTable[0]) {
      champions.push({
        comp: 'Brasileirão Série B',
        club: getTeamById(serieBTable[0].clubId),
        detail: `${serieBTable[0].points} pts`,
      });
    }
    for(const comp of leagues.slice(2)){
      const row=leagueData(season,comp).standings[0];
      if(row)champions.push({comp,club:getTeamById(row.clubId),detail:row.points+' pts'});
    }
    if (season.cup.championId) {
      champions.push({
        comp: 'Copa do Brasil',
        club: getTeamById(season.cup.championId),
        detail: 'Mata-mata',
      });
    }

    const topScorer = getTopScorers(season, 1, 'league')[0];
    const topAssister = getTopAssists(season, 1, 'league')[0];
    const topGk = getTopCleanSheets(season, 1, 'league')[0];

    const relegatedIds = serieATable.slice(16, 20).map((r) => r.clubId);
    const promotedIds = promoted(serieBTable, serieBFixtures);

    const objectiveMet = userPos > 0 && userPos <= season.seasonObjective.targetMaxPos;
    const movement = movementLabel(season);

    return {
      userPos,
      userRow,
      pts,
      pct,
      sg,
      champions,
      topScorer,
      topAssister,
      topGk,
      relegatedIds,
      promotedIds,
      objectiveMet,
      movement,
      g4: season.standings.slice(0, 4),
    };
  }, [season, team.id]);

  return (
    <View style={styles.root}>
      {/* Cabeçalho compacto e alinhado */}
      <View style={styles.header}>
        <TeamCrest team={team} size={34} />
        <View style={styles.headerText}>
          <Text style={styles.kicker}>
            TEMPORADA {season.year} · {season.leagueName.toUpperCase()}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {team.name} — {summary.userPos}º lugar ({summary.pts} pts)
          </Text>
        </View>
        <View style={styles.movementPill}>
          <Text style={styles.movementTxt}>{summary.movement}</Text>
        </View>
      </View>

      {/* Corpo em 2 painéis alinhados (sem excesso de cards) */}
      <View style={styles.panelsRow}>
        {/* Painel Esquerdo: Sua Campanha + Destaques da Liga */}
        <ScrollView
          style={styles.panel}
          contentContainerStyle={styles.panelContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionKicker}>SUA CAMPANHA</Text>
            <View
              style={[
                styles.statusBadge,
                summary.objectiveMet ? styles.statusOk : styles.statusFail,
              ]}
            >
              <Text
                style={[
                  styles.statusTxt,
                  summary.objectiveMet ? styles.statusTxtOk : styles.statusTxtFail,
                ]}
              >
                {summary.objectiveMet ? 'META ATINGIDA ✓' : 'META NÃO ATINGIDA'}
              </Text>
            </View>
          </View>

          <Text style={styles.objectiveTxt}>{season.seasonObjective.label}</Text>

          <View style={styles.metricsRow}>
            <View style={styles.metricCell}>
              <Text style={styles.metricLbl}>V · E · D</Text>
              <Text style={styles.metricVal}>
                {summary.userRow
                  ? `${summary.userRow.won}-${summary.userRow.drawn}-${summary.userRow.lost}`
                  : '—'}
              </Text>
            </View>
            <View style={styles.metricCell}>
              <Text style={styles.metricLbl}>APROV.</Text>
              <Text style={styles.metricVal}>{summary.pct}%</Text>
            </View>
            <View style={styles.metricCell}>
              <Text style={styles.metricLbl}>SALDO</Text>
              <Text style={styles.metricVal}>
                {summary.sg >= 0 ? `+${summary.sg}` : summary.sg}
              </Text>
            </View>
            <View style={styles.metricCell}>
              <Text style={styles.metricLbl}>DIRETORIA</Text>
              <Text style={[styles.metricVal, { color: '#5CE1B8' }]}>
                {season.boardConfidence}%
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <Text style={styles.sectionKicker}>
            DESTAQUES · {season.leagueName.toUpperCase()}
          </Text>
          <View style={styles.listBlock}>
            <View style={styles.lineRow}>
              <Text style={styles.roleCol}>ARTILHEIRO</Text>
              <Text style={styles.nameCol} numberOfLines={1}>
                {summary.topScorer
                  ? `${summary.topScorer.playerName} (${getTeamById(summary.topScorer.clubId).shortName})`
                  : '—'}
              </Text>
              <Text style={styles.statCol}>
                {summary.topScorer ? `${summary.topScorer.goals}G` : ''}
              </Text>
            </View>

            <View style={styles.lineRow}>
              <Text style={styles.roleCol}>GARÇOM</Text>
              <Text style={styles.nameCol} numberOfLines={1}>
                {summary.topAssister
                  ? `${summary.topAssister.playerName} (${getTeamById(summary.topAssister.clubId).shortName})`
                  : '—'}
              </Text>
              <Text style={styles.statCol}>
                {summary.topAssister ? `${summary.topAssister.assists}A` : ''}
              </Text>
            </View>

            <View style={[styles.lineRow, styles.lineRowLast]}>
              <Text style={styles.roleCol}>PAREDÃO</Text>
              <Text style={styles.nameCol} numberOfLines={1}>
                {summary.topGk
                  ? `${summary.topGk.playerName} (${getTeamById(summary.topGk.clubId).shortName})`
                  : '—'}
              </Text>
              <Text style={styles.statCol}>
                {summary.topGk ? `${summary.topGk.cleanSheets ?? 0} SG` : ''}
              </Text>
            </View>
          </View>

          {(summary.promotedIds.length > 0 || summary.relegatedIds.length > 0) && (
            <>
              <View style={styles.divider} />
              <Text style={styles.sectionKicker}>ACESSO & REBAIXAMENTO</Text>
              <View style={styles.movesBlock}>
                {summary.promotedIds.length > 0 && (
                  <Text style={styles.moveTxt} numberOfLines={2}>
                    <Text style={styles.upTag}>↑ Sobem: </Text>
                    {summary.promotedIds.map((id) => getTeamById(id).shortName).join(' · ')}
                  </Text>
                )}
                {summary.relegatedIds.length > 0 && (
                  <Text style={styles.moveTxt} numberOfLines={2}>
                    <Text style={styles.downTag}>↓ Caem: </Text>
                    {summary.relegatedIds.map((id) => getTeamById(id).shortName).join(' · ')}
                  </Text>
                )}
              </View>
            </>
          )}
        </ScrollView>

        {/* Painel Direito: Campeões da Temporada + G4 Final */}
        <ScrollView
          style={styles.panel}
          contentContainerStyle={styles.panelContent}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.sectionKicker}>CAMPEÕES DE {season.year}</Text>
          <View style={styles.listBlock}>
            {summary.champions.map((c, idx) => {
              const isUser = c.club.id === team.id;
              return (
                <View
                  key={c.comp}
                  style={[
                    styles.champRow,
                    idx === summary.champions.length - 1 && styles.lineRowLast,
                  ]}
                >
                  <TeamCrest team={c.club} size={22} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.champComp} numberOfLines={1}>
                      {c.comp}
                    </Text>
                    <Text
                      style={[styles.champClub, isUser && { color: '#5CE1B8' }]}
                      numberOfLines={1}
                    >
                      {c.club.name}
                    </Text>
                  </View>
                  {!!c.detail && <Text style={styles.champDetail}>{c.detail}</Text>}
                </View>
              );
            })}
          </View>

          <View style={styles.divider} />

          <Text style={styles.sectionKicker}>
            G4 FINAL · {season.leagueName.toUpperCase()}
          </Text>
          <View style={styles.listBlock}>
            {summary.g4.map((row, idx) => {
              const club = getTeamById(row.clubId);
              const isUser = row.clubId === team.id;
              return (
                <View
                  key={row.clubId}
                  style={[
                    styles.g4Row,
                    isUser && styles.g4RowUser,
                    idx === summary.g4.length - 1 && styles.lineRowLast,
                  ]}
                >
                  <Text style={styles.g4Pos}>{idx + 1}º</Text>
                  <TeamCrest team={club} size={18} />
                  <Text
                    style={[styles.g4Name, isUser && { color: '#5CE1B8' }]}
                    numberOfLines={1}
                  >
                    {club.name}
                  </Text>
                  <Text style={styles.g4Pts}>{row.points} pts</Text>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Rodapé alinhado */}
      <View style={styles.footer}>
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryBtnTxt}>← Voltar à Central</Text>
        </Pressable>
        <Pressable
          onPress={onStartNextSeason}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
        >
          <Text style={styles.primaryBtnTxt}>
            Iniciar Temporada {season.year + 1} →
          </Text>
        </Pressable>
      </View>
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
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#122236',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#21354D',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  kicker: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.9,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 17,
  },
  movementPill: {
    backgroundColor: 'rgba(250, 204, 21, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.4)',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  movementTxt: {
    color: '#FDE047',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  panelsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 0,
  },
  panel: {
    flex: 1,
    backgroundColor: '#121F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#21354D',
  },
  panelContent: {
    padding: 14,
    gap: 9,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionKicker: {
    color: '#7E96B0',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  statusBadge: {
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  statusOk: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderColor: 'rgba(92, 225, 184, 0.4)',
  },
  statusFail: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderColor: 'rgba(248, 113, 113, 0.4)',
  },
  statusTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
  },
  statusTxtOk: {
    color: '#5CE1B8',
  },
  statusTxtFail: {
    color: '#FCA5A5',
  },
  objectiveTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  metricCell: {
    flex: 1,
    gap: 2,
  },
  metricLbl: {
    color: '#7E96B0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.6,
  },
  metricVal: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13.5,
  },
  divider: {
    height: 1,
    backgroundColor: '#1E324A',
    marginVertical: 2,
  },
  listBlock: {
    gap: 0,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  lineRowLast: {
    borderBottomWidth: 0,
  },
  roleCol: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    width: 68,
  },
  nameCol: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  statCol: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
    minWidth: 38,
    textAlign: 'right',
  },
  movesBlock: {
    gap: 4,
  },
  moveTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    lineHeight: 16,
  },
  upTag: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
  },
  downTag: {
    color: '#FCA5A5',
    fontFamily: 'Outfit_700Bold',
  },
  champRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  champComp: {
    color: '#8EA5BE',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
  },
  champClub: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  champDetail: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  g4Row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  g4RowUser: {
    backgroundColor: 'rgba(92, 225, 184, 0.1)',
    borderRadius: 6,
  },
  g4Pos: {
    color: '#94A3B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    width: 22,
  },
  g4Name: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  g4Pts: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#21354D',
  },
  secondaryBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2C425E',
    backgroundColor: '#132235',
  },
  secondaryBtnTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  primaryBtn: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#5CE1B8',
  },
  primaryBtnTxt: {
    color: '#07221B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12.5,
  },
  pressed: {
    opacity: 0.72,
  },
});
