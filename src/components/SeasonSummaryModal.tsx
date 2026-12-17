import React, { useMemo, useState } from 'react';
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
  const [viewLeague, setViewLeague] = useState<'Série A' | 'Série B'>(
    season.leagueName === 'Série B' ? 'Série B' : 'Série A'
  );

  const summary = useMemo(() => {
    const userIdx = season.standings.findIndex((s) => s.clubId === team.id);
    const userPos = userIdx >= 0 ? userIdx + 1 : 0;
    const userRow = season.standings[userIdx];
    const played = userRow?.played ?? 38;
    const pts = userRow?.points ?? 0;
    const pct = played > 0 ? Math.round((pts / (played * 3)) * 100) : 0;
    const isSerieA = season.leagueName === 'Série A';
    const serieATable = isSerieA ? season.standings : season.otherStandings;
    const serieBTable = isSerieA ? season.otherStandings : season.standings;
    const serieBFixtures = isSerieA ? season.otherFixtures : season.fixtures;

    const serieAChampRow = serieATable[0];
    const serieAChampTeam = serieAChampRow ? getTeamById(serieAChampRow.clubId) : undefined;
    const serieBChampRow = serieBTable[0];
    const serieBChampTeam = serieBChampRow ? getTeamById(serieBChampRow.clubId) : undefined;
    const cupChampionTeam = season.cup.championId
      ? getTeamById(season.cup.championId)
      : undefined;

    const activeTable = viewLeague === 'Série A' ? serieATable : serieBTable;
    const scopedSeason: SeasonState =
      viewLeague === season.leagueName
        ? season
        : { ...season, standings: activeTable, leagueName: viewLeague };

    const topScorer = getTopScorers(scopedSeason, 1, 'league')[0];
    const topAssister = getTopAssists(scopedSeason, 1, 'league')[0];
    const topGk = getTopCleanSheets(scopedSeason, 1, 'league')[0];

    const relegatedIds = serieATable.slice(16, 20).map((r) => r.clubId);
    const promotedIds = promoted(serieBTable, serieBFixtures);

    const objectiveMet = userPos > 0 && userPos <= season.seasonObjective.targetMaxPos;
    const movement = movementLabel(season);

    return {
      userPos,
      userRow,
      pts,
      pct,
      serieAChampRow,
      serieAChampTeam,
      serieBChampRow,
      serieBChampTeam,
      cupChampionTeam,
      topScorer,
      topAssister,
      topGk,
      relegatedIds,
      promotedIds,
      objectiveMet,
      movement,
      g4: activeTable.slice(0, 4),
      z4: viewLeague === 'Série A' ? activeTable.slice(16, 20) : [],
    };
  }, [season, team.id, viewLeague]);

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <TeamCrest team={team} size={34} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.kicker}>
            ENCERRAMENTO DA TEMPORADA · {season.year} · {season.leagueName.toUpperCase()}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {team.name} — {summary.userPos}º lugar ({summary.pts} pts)
          </Text>
        </View>
        <View style={styles.movementPill}>
          <Text style={styles.movementTxt}>{summary.movement}</Text>
        </View>
      </View>

      {/* Conteúdo em 2 colunas */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.columns}
        showsVerticalScrollIndicator={false}
      >
        {/* Coluna Esquerda: Campeões + Diretoria + Acesso/Rebaixamento */}
        <View style={styles.col}>
          <View style={styles.box}>
            <Text style={styles.boxKicker}>CAMPEÕES DE {season.year}</Text>
            {summary.serieAChampTeam && (
              <View style={styles.champRow}>
                <TeamCrest team={summary.serieAChampTeam} size={26} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.champLabel}>Brasileirão Série A</Text>
                  <Text style={styles.champName}>
                    {summary.serieAChampTeam.name} ({summary.serieAChampRow?.points ?? 0} pts)
                  </Text>
                </View>
              </View>
            )}
            {summary.serieBChampTeam && (
              <View style={styles.champRow}>
                <TeamCrest team={summary.serieBChampTeam} size={26} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.champLabel}>Brasileirão Série B</Text>
                  <Text style={styles.champName}>
                    {summary.serieBChampTeam.name} ({summary.serieBChampRow?.points ?? 0} pts)
                  </Text>
                </View>
              </View>
            )}
            {summary.cupChampionTeam && (
              <View style={styles.champRow}>
                <TeamCrest team={summary.cupChampionTeam} size={26} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.champLabel}>Copa do Brasil</Text>
                  <Text style={styles.champName}>{summary.cupChampionTeam.name}</Text>
                </View>
              </View>
            )}
          </View>

          <View style={styles.box}>
            <View style={styles.boxHeaderRow}>
              <Text style={styles.boxKicker}>BALANÇO DA DIRETORIA</Text>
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
            <Text style={styles.objectiveTxt}>
              Objetivo: {season.seasonObjective.label}
            </Text>
            {summary.userRow && (
              <Text style={styles.metaLine}>
                Campanha: {summary.userRow.won}V · {summary.userRow.drawn}E · {summary.userRow.lost}D ({summary.pct}% aprov.) · SG {summary.userRow.gf - summary.userRow.ga >= 0 ? '+' : ''}{summary.userRow.gf - summary.userRow.ga}
              </Text>
            )}
            <Text style={styles.metaLine}>
              Confiança da diretoria: {season.boardConfidence}%
            </Text>
          </View>

          <View style={styles.box}>
            <Text style={styles.boxKicker}>ACESSO & REBAIXAMENTO</Text>
            {summary.promotedIds.length > 0 && (
              <Text style={styles.moveRow}>
                <Text style={styles.upTag}>↑ Sobem à Série A: </Text>
                {summary.promotedIds.map((id) => getTeamById(id).name).join(', ')}
              </Text>
            )}
            {summary.relegatedIds.length > 0 && (
              <Text style={styles.moveRow}>
                <Text style={styles.downTag}>↓ Caem à Série B: </Text>
                {summary.relegatedIds.map((id) => getTeamById(id).name).join(', ')}
              </Text>
            )}
          </View>
        </View>

        {/* Coluna Direita: Alternador Série A / B + Destaques Individuais + G4 / Z4 */}
        <View style={styles.col}>
          <View style={styles.divToggleRow}>
            {(['Série A', 'Série B'] as const).map((div) => (
              <Pressable
                key={div}
                onPress={() => setViewLeague(div)}
                style={[
                  styles.divToggleBtn,
                  viewLeague === div && styles.divToggleBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.divToggleTxt,
                    viewLeague === div && styles.divToggleTxtActive,
                  ]}
                >
                  {div}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.box}>
            <Text style={styles.boxKicker}>
              DESTAQUES DA {viewLeague.toUpperCase()}
            </Text>
            <View style={styles.awardRow}>
              <Text style={styles.awardRole}>ARTILHEIRO</Text>
              <Text style={styles.awardPlayer} numberOfLines={1}>
                {summary.topScorer
                  ? `${summary.topScorer.playerName} (${getTeamById(summary.topScorer.clubId).shortName})`
                  : '—'}
              </Text>
              <Text style={styles.awardStat}>
                {summary.topScorer ? `${summary.topScorer.goals} gols` : ''}
              </Text>
            </View>

            <View style={styles.awardRow}>
              <Text style={styles.awardRole}>GARÇOM</Text>
              <Text style={styles.awardPlayer} numberOfLines={1}>
                {summary.topAssister
                  ? `${summary.topAssister.playerName} (${getTeamById(summary.topAssister.clubId).shortName})`
                  : '—'}
              </Text>
              <Text style={styles.awardStat}>
                {summary.topAssister ? `${summary.topAssister.assists} assist.` : ''}
              </Text>
            </View>

            <View style={styles.awardRow}>
              <Text style={styles.awardRole}>PAREDÃO (SG)</Text>
              <Text style={styles.awardPlayer} numberOfLines={1}>
                {summary.topGk
                  ? `${summary.topGk.playerName} (${getTeamById(summary.topGk.clubId).shortName})`
                  : '—'}
              </Text>
              <Text style={styles.awardStat}>
                {summary.topGk ? `${summary.topGk.cleanSheets ?? 0} jogos` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.box}>
            <Text style={styles.boxKicker}>
              G4 FINAL · {viewLeague.toUpperCase()}
            </Text>
            {summary.g4.map((row, idx) => {
              const club = getTeamById(row.clubId);
              const isUser = row.clubId === team.id;
              return (
                <View
                  key={row.clubId}
                  style={[styles.g4Row, isUser && styles.g4RowUser]}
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

          {summary.z4.length > 0 && (
            <View style={styles.box}>
              <Text style={styles.boxKicker}>Z4 FINAL · SÉRIE A</Text>
              {summary.z4.map((row, idx) => {
                const club = getTeamById(row.clubId);
                const isUser = row.clubId === team.id;
                return (
                  <View
                    key={row.clubId}
                    style={[styles.g4Row, isUser && styles.g4RowUser]}
                  >
                    <Text style={[styles.g4Pos, { color: '#FCA5A5' }]}>{17 + idx}º</Text>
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
          )}
        </View>
      </ScrollView>

      {/* Rodapé fixo */}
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
    paddingVertical: 11,
    backgroundColor: '#122236',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#21354D',
  },
  kicker: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.9,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 18,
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
  scroll: {
    flex: 1,
  },
  columns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingBottom: 6,
  },
  col: {
    flex: 1,
    minWidth: 260,
    gap: 10,
  },
  divToggleRow: {
    flexDirection: 'row',
    backgroundColor: '#122033',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#22364F',
    padding: 3,
    gap: 4,
  },
  divToggleBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
  },
  divToggleBtnActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.4)',
  },
  divToggleTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  divToggleTxtActive: {
    color: '#5CE1B8',
  },
  box: {
    backgroundColor: '#142336',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#22364F',
    padding: 12,
    gap: 8,
  },
  boxHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  boxKicker: {
    color: '#8EA5BE',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.7,
  },
  champRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  champLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  champName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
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
    fontSize: 12.5,
  },
  metaLine: {
    color: '#9EB1C7',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
  },
  moveRow: {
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
  awardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#1C2E45',
  },
  awardRole: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    width: 78,
  },
  awardPlayer: {
    flex: 1,
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  awardStat: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  g4Row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  g4RowUser: {
    backgroundColor: 'rgba(92, 225, 184, 0.1)',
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
    paddingTop: 8,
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
