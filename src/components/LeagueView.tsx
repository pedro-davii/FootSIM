import { CLUBS, promoted } from '../engine/divisions';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  getMostCarded,
  getRoundShortDate,
  getTeamById,
  getTopAssists,
  getTopCleanSheets,
  getTopScorers,
  SeasonState,
} from '../engine/seasonEngine';
import { isPlayerScouted } from '../engine/transferMarketEngine';
import { TeamCrest } from './TeamCrest';
import { CupView } from './CupView';

interface LeagueViewProps {
  season: SeasonState;
  userTeamId: string;
  onGoToCupMatch?: () => void;
}

type LeagueTab = 'tabela' | 'rodadas' | 'copa' | 'stats' | 'campeoes';
type StatCategory = 'goals' | 'assists' | 'cleanSheets' | 'cards';

export function LeagueView({
  season: career,
  userTeamId,
  onGoToCupMatch,
}: LeagueViewProps) {
  const [other, showOther] = useState(false);
  const season = useMemo(() => other ? {
    ...career, standings:career.otherStandings,fixtures:career.otherFixtures,
    leagueName:career.leagueName === 'Série A' ? 'Série B' : 'Série A',
  } : career, [other, career]);
  const second = season.leagueName === 'Série B';
  const maxRound = season.fixtures.some(f => f.round === 40) ? 40 : 38;
  const access = second && maxRound === 40 ? promoted(season.standings,season.fixtures) : [];
  const [clubId, setClubId] = useState<string | null>(null);
  const [tab, setTab] = useState<LeagueTab>('tabela');
  const [statsComp, setStatsComp] = useState<'league' | 'cup'>('league');
  const [statCategory, setStatCategory] = useState<StatCategory>('goals');
  const [selectedRound, setSelectedRound] = useState<number>(
    Math.min(maxRound, season.currentRound)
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
      {clubId && (
        <ClubRoster season={season} clubId={clubId} own={userTeamId === clubId}
          close={() => setClubId(null)} />
      )}
      <View style={styles.header}>
        <View style={styles.tabSwitch}>
          {['Série A','Série B'].map(label => (
            <Pressable key={label} style={[styles.tabBtn,season.leagueName===label && styles.tabBtnActive]}
              onPress={() => {
                showOther(label !== career.leagueName);
                setSelectedRound(Math.min(38,career.currentRound));
                if (tab === 'copa') setTab('tabela');
                setStatsComp('league');
              }}>
              <Text style={[styles.tabTxt,season.leagueName===label && styles.tabTxtActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.tabSwitch}>
          {(
            [
              { id: 'tabela', label: 'Tabela' },
              { id: 'rodadas', label: 'Rodadas' },
              { id: 'copa', label: 'Copa' },
              { id: 'stats', label: 'Estatísticas' },
              { id: 'campeoes', label: 'Campeões' },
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
          {second && <Pressable onPress={() => { if (maxRound === 40) {setTab('rodadas');setSelectedRound(40);} }}>
            <Text style={[styles.tdMuted,{padding:5}]}>
              <Text style={styles.posG4}>1º–2º · Acesso direto   </Text>
              <Text style={{color:'#FACC15'}}>3º–6º · Playoffs</Text>
              {access.length === 4 ? '   ↑ ' + access.map(id=>getTeamById(id).shortName).join(' · ') : '   3º × 6º e 4º × 5º'}
            </Text>
          </Pressable>}
          <View style={styles.tableHead}>
            <Text style={[styles.th, styles.colPos]}>#</Text>
            <Text style={[styles.th, styles.colClub]}>CLUBE · VER ELENCO</Text>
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
              const isG4 = pos <= (second ? 2 : 4);
              const isZ4 = !second && pos >= 17;
              const teamObj = getTeamById(row.clubId);

              return (
                <Pressable
                  key={row.clubId}
                  accessibilityRole="button"
                  accessibilityLabel={'Ver elenco do ' + row.clubName}
                  onPress={() => setClubId(row.clubId)}
                  style={({ pressed }) => [styles.row, (isUser || pressed) && styles.rowUser]}
                >
                  <Text
                    style={[
                      styles.tdMuted,
                      styles.colPos,
                      isG4 && styles.posG4,
                      isZ4 && styles.posZ4,
                      second && pos >= 3 && pos <= 6 && {color:'#FACC15'},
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
                </Pressable>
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
              {selectedRound > 38 ? 'PLAYOFF · ' + (selectedRound === 39 ? 'IDA' : 'VOLTA') : 'RODADA ' + selectedRound} · {getRoundShortDate(selectedRound, season.year)}
            </Text>
            <Pressable
              onPress={() => setSelectedRound((r) => Math.min(maxRound, r + 1))}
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

      {tab === 'campeoes' && (() => {
        const resolveClub = (id?: string, name?: string) => {
          if (id) {
            try { return getTeamById(id); } catch {}
          }
          if (name) return CLUBS.find((c) => c.name === name);
          return undefined;
        };

        type ChampYearRow = {
          year: number;
          serieA?: { id?: string; name: string };
          serieB?: { id?: string; name: string };
          cup?: { id?: string; name: string };
        };

        const rows: ChampYearRow[] = [];
        const hasCurrentLeague = career.isFinished;
        const hasCurrentCup = Boolean(career.cup.championId);
        if (hasCurrentLeague || hasCurrentCup) {
          const isA = career.leagueName === 'Série A';
          const aRow = isA ? career.standings[0] : career.otherStandings[0];
          const bRow = isA ? career.otherStandings[0] : career.standings[0];
          rows.push({
            year: career.year,
            serieA: hasCurrentLeague && aRow ? { id: aRow.clubId, name: aRow.clubName } : undefined,
            serieB: hasCurrentLeague && bRow ? { id: bRow.clubId, name: bRow.clubName } : undefined,
            cup: hasCurrentCup && career.cup.championId
              ? { id: career.cup.championId, name: getTeamById(career.cup.championId).name }
              : undefined,
          });
        }

        for (const h of career.careerHistory) {
          if (rows.some((r) => r.year === h.year)) continue;
          const wasA = (h.leagueName ?? 'Série A') === 'Série A';
          const mainEntry = h.leagueChampion
            ? { id: h.leagueChampionId, name: h.leagueChampion }
            : undefined;
          const otherEntry = h.otherLeagueChampion
            ? { id: h.otherLeagueChampionId, name: h.otherLeagueChampion }
            : undefined;
          rows.push({
            year: h.year,
            serieA: wasA ? mainEntry : otherEntry,
            serieB: wasA ? otherEntry : mainEntry,
            cup: h.cupChampion ? { id: h.cupChampionId, name: h.cupChampion } : undefined,
          });
        }

        const renderCell = (entry?: { id?: string; name: string }) => {
          if (!entry) return <Text style={styles.tdMuted}>—</Text>;
          const club = resolveClub(entry.id, entry.name);
          const isUser = club?.id === userTeamId;
          return (
            <View style={styles.champCellInner}>
              {club && <TeamCrest team={club} size={17} />}
              <Text
                style={[styles.champCellTxt, isUser && styles.tdClubUser]}
                numberOfLines={1}
              >
                {entry.name}
              </Text>
            </View>
          );
        };

        return (
          <View style={styles.card}>
            <View style={styles.tableHead}>
              <Text style={[styles.th, styles.champYearCol]}>ANO</Text>
              <Text style={[styles.th, styles.champCompCol]}>SÉRIE A</Text>
              <Text style={[styles.th, styles.champCompCol]}>SÉRIE B</Text>
              <Text style={[styles.th, styles.champCompCol]}>COPA DO BRASIL</Text>
            </View>
            {rows.length === 0 ? (
              <Text style={[styles.tdMuted, { padding: 16, textAlign: 'center' }]}>
                Nenhum campeão definido ainda. Os vencedores da Série A, Série B e Copa do Brasil de cada temporada aparecerão aqui.
              </Text>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                {rows.map((r) => (
                  <View key={r.year} style={styles.champTableRow}>
                    <Text style={[styles.champYearTxt, styles.champYearCol]}>{r.year}</Text>
                    <View style={styles.champCompCol}>{renderCell(r.serieA)}</View>
                    <View style={styles.champCompCol}>{renderCell(r.serieB)}</View>
                    <View style={styles.champCompCol}>{renderCell(r.cup)}</View>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        );
      })()}
    </View>
  );
}


const positionOrder = ['GOL', 'LD', 'ZAG', 'LE', 'VOL', 'MC', 'MD', 'ME', 'MEI', 'PD', 'PE', 'ATA'];

function ClubRoster({ season, clubId, own, close }: {
  season: SeasonState;
  clubId: string;
  own: boolean;
  close: () => void;
}) {
  const team = getTeamById(clubId);
  const roster = [...(season.clubRosters[clubId] ?? [])].sort((a, b) =>
    positionOrder.indexOf(a.position) - positionOrder.indexOf(b.position) ||
    a.name.localeCompare(b.name));
  return (
    <Modal visible transparent supportedOrientations={['landscape']} onRequestClose={close} animationType="fade">
      <View style={styles.shade}>
        <View style={styles.roster}>
          <View style={styles.header}>
            <TeamCrest team={team} size={30} />
            <View style={styles.colClub}>
              <Text style={styles.title}>{team.name} · {roster.length} jogadores</Text>
              <Text style={styles.tdMuted}>{season.leagueName} · {season.year} · Totais por atleta{own ? '' : ' · ? requer observação'}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={close} style={styles.closeButton}>
              <Text style={styles.tdClubUser}>Fechar</Text>
            </Pressable>
          </View>
          <View style={styles.tableHead}>
            <Text style={[styles.th, styles.cell]}>POS</Text>
            <Text style={[styles.th, styles.colClub, { textAlign: 'left' }]}>JOGADOR</Text>
            {['IDADE', 'OVR', 'JOGOS', 'GOLS', 'ASSIST.'].map(label =>
              <Text key={label} style={[styles.th, styles.cell]}>{label}</Text>)}
          </View>
          <ScrollView style={{ flex: 1 }}>
            {roster.map(p => {
              const stat = season.playerStats[p.id];
              const known = own || isPlayerScouted(p, season.scoutReports);
              return (
                <View key={p.id} style={styles.row}>
                  <Text style={[styles.tdMuted, styles.cell]}>{p.position}</Text>
                  <Text numberOfLines={1} style={[styles.tdClub, styles.colClub]}>{p.name}</Text>
                  <Text style={[styles.tdMuted, styles.cell]}>{p.age}</Text>
                  <Text style={[styles.tdClubUser, styles.cell]}>{known ? p.ovr : '?'}</Text>
                  {[stat?.matches, stat?.goals, stat?.assists].map((value, i) =>
                    <Text key={i} style={[styles.tdClub, styles.cell]}>{value ?? 0}</Text>)}
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(0, 6, 14, 0.8)', alignItems: 'center', justifyContent: 'center' },
  roster: { width: '90%', maxWidth: 780, height: '89%', backgroundColor: '#102030', padding: 14, borderRadius: 14 },
  closeButton: { backgroundColor: '#19394A', padding: 10, borderRadius: 8 },
  cell: { width: 48, textAlign: 'center', fontSize: 11 },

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
  champYearCol: {
    width: 54,
  },
  champCompCol: {
    flex: 1,
    paddingHorizontal: 4,
  },
  champTableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  champYearTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  champCellInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  champCellTxt: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
});
