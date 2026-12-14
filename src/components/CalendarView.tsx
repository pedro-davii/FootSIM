import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CalendarDayMatch,
  diffDaysIso,
  formatDateIsoShort,
  formatDateIsoVerbose,
  getDaysUntilNextMatch,
  getFullSeasonCalendarEvents,
  getMonthNamePt,
  getNextMatchDateIso,
  getTeamById,
  isMatchDay,
  parseDateIso,
  SeasonState,
  toDateIso,
} from '../engine/seasonEngine';
import { getTransferWindowStatusForDate } from '../engine/transferMarketEngine';
import { Team } from '../types/game';
import { CalendarSimTarget } from './CalendarSimModal';
import { TeamCrest } from './TeamCrest';

interface CalendarViewProps {
  team: Team;
  season: SeasonState;
  onGoToMatch: () => void;
  onAdvanceOneDay: () => void;
  onSimulateUntilDate: (target: CalendarSimTarget) => void;
}

const WEEKDAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

function buildMonthGrid(year: number, month0: number): (string | null)[][] {
  const firstDay = new Date(year, month0, 1, 12, 0, 0);
  const startDow = firstDay.getDay(); // 0..6
  const daysInMonth = new Date(year, month0 + 1, 0, 12, 0, 0).getDate();

  const cells: (string | null)[] = [];
  for (let i = 0; i < startDow; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(toDateIso(new Date(year, month0, d, 12, 0, 0)));
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function CalendarView({
  team,
  season,
  onGoToMatch,
  onAdvanceOneDay,
  onSimulateUntilDate,
}: CalendarViewProps) {
  const todayIso = season.currentDateIso;
  const todayDate = useMemo(() => parseDateIso(todayIso), [todayIso]);

  const [viewYear, setViewYear] = useState(todayDate.getFullYear());
  const [viewMonth0, setViewMonth0] = useState(todayDate.getMonth());
  const [selectedIso, setSelectedIso] = useState(todayIso);

  // Sincroniza o mês/seleção quando a data atual avança para outro mês ou temporada
  useEffect(() => {
    const d = parseDateIso(todayIso);
    setViewYear(d.getFullYear());
    setViewMonth0(d.getMonth());
    setSelectedIso(todayIso);
  }, [todayIso]);

  const eventsByDate = useMemo(
    () => getFullSeasonCalendarEvents(season),
    [season]
  );

  const weeks = useMemo(
    () => buildMonthGrid(viewYear, viewMonth0),
    [viewYear, viewMonth0]
  );

  const nextMatchIso = useMemo(() => getNextMatchDateIso(season), [season]);
  const nextMatchEvent = nextMatchIso ? eventsByDate[nextMatchIso] : undefined;
  const matchDayToday = isMatchDay(season);
  const daysToNext = getDaysUntilNextMatch(season);

  const selectedEvent: CalendarDayMatch | undefined = eventsByDate[selectedIso];
  const selectedDiffDays = diffDaysIso(todayIso, selectedIso);
  const selectedWindowStatus = useMemo(
    () => getTransferWindowStatusForDate(parseDateIso(selectedIso)),
    [selectedIso]
  );

  const handlePrevMonth = () => {
    if (viewMonth0 === 0) {
      if (viewYear <= season.year) return;
      setViewYear((y) => y - 1);
      setViewMonth0(11);
    } else {
      setViewMonth0((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth0 === 11) {
      if (viewYear >= season.year) return;
      setViewYear((y) => y + 1);
      setViewMonth0(0);
    } else {
      setViewMonth0((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const d = parseDateIso(todayIso);
    setViewYear(d.getFullYear());
    setViewMonth0(d.getMonth());
    setSelectedIso(todayIso);
  };

  const handleJumpNextMatch = () => {
    if (!nextMatchIso) return;
    const d = parseDateIso(nextMatchIso);
    setViewYear(d.getFullYear());
    setViewMonth0(d.getMonth());
    setSelectedIso(nextMatchIso);
  };

  const handleSimToSelected = () => {
    if (selectedDiffDays <= 0) return;

    // Conta quantas partidas oficiais acontecem ANTES da data selecionada
    const matchesBefore = Object.values(eventsByDate).filter(
      (ev) => !ev.played && ev.dateIso >= todayIso && ev.dateIso < selectedIso
    ).length;

    const targetLabel = selectedEvent
      ? `Até ${formatDateIsoShort(selectedIso)} (${selectedEvent.label} × ${selectedEvent.opponentName})`
      : `Até ${formatDateIsoShort(selectedIso)} (${selectedDiffDays} dia${selectedDiffDays > 1 ? 's' : ''})`;

    if (matchesBefore > 0) {
      Alert.alert(
        'Simular por dias até esta data',
        `Avançar ${selectedDiffDays} dia(s) até ${formatDateIsoShort(selectedIso)}? ${matchesBefore} partida(s) anterior(es) serão simuladas automaticamente no motor 2D.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Simular',
            onPress: () =>
              onSimulateUntilDate({
                targetDateIso: selectedIso,
                title: targetLabel,
              }),
          },
        ]
      );
      return;
    }

    onSimulateUntilDate({
      targetDateIso: selectedIso,
      title: targetLabel,
    });
  };

  const isWindowMilestone = (iso: string): string | null => {
    const md = iso.slice(5);
    if (md === '01-01' || md === '07-14') return 'JAN+';
    if (md === '03-14' || md === '08-14') return 'JAN✕';
    return null;
  };

  return (
    <View style={styles.root}>
      {/* Barra superior: Título + Navegação de Mês + Ações Rápidas */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>Calendário</Text>
          <View style={styles.todayBadge}>
            <Text style={styles.todayBadgeTxt}>
              HOJE · {formatDateIsoShort(todayIso)}
            </Text>
          </View>
        </View>

        <View style={styles.monthNav}>
          <Pressable
            onPress={handlePrevMonth}
            disabled={viewYear <= season.year && viewMonth0 === 0}
            style={({ pressed }) => [
              styles.navArrow,
              viewYear <= season.year && viewMonth0 === 0 && styles.navDisabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.navArrowTxt}>◀</Text>
          </Pressable>

          <Text style={styles.monthTitle}>
            {getMonthNamePt(viewMonth0).toUpperCase()} {viewYear}
          </Text>

          <Pressable
            onPress={handleNextMonth}
            disabled={viewYear >= season.year && viewMonth0 === 11}
            style={({ pressed }) => [
              styles.navArrow,
              viewYear >= season.year && viewMonth0 === 11 && styles.navDisabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.navArrowTxt}>▶</Text>
          </Pressable>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={handleJumpToday}
            style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}
          >
            <Text style={styles.chipBtnTxt}>Hoje</Text>
          </Pressable>
          {nextMatchIso && (
            <Pressable
              onPress={handleJumpNextMatch}
              style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}
            >
              <Text style={styles.chipBtnTxt}>Próx. Jogo</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Corpo em 2 colunas: Grade Mensal à esquerda + Inspetor do Dia à direita */}
      <View style={styles.body}>
        {/* Grade do Calendário Mensal */}
        <View style={styles.calendarCard}>
          <View style={styles.weekHeaderRow}>
            {WEEKDAYS.map((wd) => (
              <Text key={wd} style={styles.weekHeaderTxt}>
                {wd}
              </Text>
            ))}
          </View>

          <View style={styles.gridWrap}>
            {weeks.map((week, wIdx) => (
              <View key={`w-${wIdx}`} style={styles.weekRow}>
                {week.map((iso, dIdx) => {
                  if (!iso) {
                    return <View key={`empty-${wIdx}-${dIdx}`} style={styles.emptyCell} />;
                  }

                  const dayNum = Number(iso.slice(8, 10));
                  const ev = eventsByDate[iso];
                  const isToday = iso === todayIso;
                  const isSelected = iso === selectedIso;
                  const isPast = iso < todayIso;
                  const isCup = ev?.competition === 'Copa do Brasil';
                  const oppTeam = ev?.opponentId ? getTeamById(ev.opponentId) : null;
                  const winTag = isWindowMilestone(iso);

                  const resColor =
                    ev?.result === 'V'
                      ? '#5CE1B8'
                      : ev?.result === 'D'
                      ? '#F87171'
                      : '#CBD5E1';

                  return (
                    <Pressable
                      key={iso}
                      onPress={() => setSelectedIso(iso)}
                      style={({ pressed }) => [
                        styles.dayCell,
                        isPast && !ev && styles.dayCellPast,
                        ev && (isCup ? styles.dayCellCup : styles.dayCellMatch),
                        isToday && styles.dayCellToday,
                        isSelected && styles.dayCellSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.cellTopRow}>
                        <Text
                          style={[
                            styles.dayNum,
                            isToday && styles.dayNumToday,
                            isPast && !isToday && styles.dayNumPast,
                          ]}
                        >
                          {dayNum}
                        </Text>

                        {ev ? (
                          <Text
                            style={[
                              styles.venueMini,
                              ev.venue === 'Casa'
                                ? styles.venueHome
                                : styles.venueAway,
                            ]}
                          >
                            {ev.venue === 'Casa' ? 'C' : 'F'}
                          </Text>
                        ) : winTag ? (
                          <Text style={styles.winMini}>{winTag}</Text>
                        ) : isToday ? (
                          <View style={styles.todayDot} />
                        ) : null}
                      </View>

                      {ev ? (
                        <View style={styles.cellMatchBody}>
                          {oppTeam ? (
                            <TeamCrest team={oppTeam} size={15} />
                          ) : (
                            <View style={styles.tbdMini}>
                              <Text style={styles.tbdMiniTxt}>?</Text>
                            </View>
                          )}
                          <Text
                            style={[
                              styles.cellOppTxt,
                              ev.played && { color: resColor },
                            ]}
                            numberOfLines={1}
                          >
                            {ev.played
                              ? ev.scoreLabel
                              : oppTeam?.shortName ?? 'TBD'}
                          </Text>
                        </View>
                      ) : null}

                      {ev && (
                        <View
                          style={[
                            styles.cellAccentBar,
                            {
                              backgroundColor: ev.played
                                ? resColor
                                : isCup
                                ? '#FACC15'
                                : '#5CE1B8',
                            },
                          ]}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Legenda compacta */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#5CE1B8' }]} />
              <Text style={styles.legendTxt}>Brasileirão</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#FACC15' }]} />
              <Text style={styles.legendTxt}>Copa do Brasil</Text>
            </View>
            <View style={styles.legendItem}>
              <Text style={styles.legendCode}>C/F</Text>
              <Text style={styles.legendTxt}>Casa / Fora</Text>
            </View>
            <View style={styles.legendItem}>
              <Text style={styles.winMini}>JAN+</Text>
              <Text style={styles.legendTxt}>Janela</Text>
            </View>
          </View>
        </View>

        {/* Painel Lateral: Detalhes do Dia Selecionado + Simulação por Dias */}
        <View style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <Text style={styles.detailKicker}>
              {selectedDiffDays === 0
                ? 'DIA ATUAL'
                : selectedDiffDays > 0
                ? `DAQUI A ${selectedDiffDays} DIA${selectedDiffDays > 1 ? 'S' : ''}`
                : `HÁ ${Math.abs(selectedDiffDays)} DIA${Math.abs(selectedDiffDays) > 1 ? 'S' : ''}`}
            </Text>
            <Text style={styles.detailDate} numberOfLines={2}>
              {formatDateIsoVerbose(selectedIso)}
            </Text>
          </View>

          <View style={styles.detailDivider} />

          {selectedEvent ? (
            <View style={styles.matchInspector}>
              <View
                style={[
                  styles.compPill,
                  selectedEvent.competition === 'Copa do Brasil'
                    ? styles.compPillCup
                    : styles.compPillLeague,
                ]}
              >
                <Text
                  style={[
                    styles.compPillTxt,
                    selectedEvent.competition === 'Copa do Brasil'
                      ? { color: '#FACC15' }
                      : { color: '#5CE1B8' },
                  ]}
                >
                  {selectedEvent.competition.toUpperCase()} ·{' '}
                  {selectedEvent.label.toUpperCase()}
                </Text>
              </View>

              <View style={styles.matchupRow}>
                {selectedEvent.opponentId ? (
                  <TeamCrest
                    team={getTeamById(selectedEvent.opponentId)}
                    size={34}
                  />
                ) : (
                  <View style={styles.tbdBig}>
                    <Text style={styles.tbdBigTxt}>?</Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.oppBigName} numberOfLines={1}>
                    {selectedEvent.venue === 'Casa' ? 'vs ' : '@ '}
                    {selectedEvent.opponentName}
                  </Text>
                  <Text style={styles.stadiumBig} numberOfLines={1}>
                    {selectedEvent.venue} · {selectedEvent.stadium}
                  </Text>
                </View>
              </View>

              {selectedEvent.played ? (
                <View style={styles.playedResultBox}>
                  <Text style={styles.playedLabel}>RESULTADO FINAL</Text>
                  <Text style={styles.playedScore}>
                    {team.shortName} {selectedEvent.scoreLabel}{' '}
                    {selectedEvent.opponentId
                      ? getTeamById(selectedEvent.opponentId).shortName
                      : ''}
                  </Text>
                </View>
              ) : selectedDiffDays === 0 ? (
                <Pressable
                  onPress={onGoToMatch}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryBtnTxt}>Ir para a partida →</Text>
                </Pressable>
              ) : selectedDiffDays > 0 ? (
                <Pressable
                  onPress={handleSimToSelected}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryBtnTxt}>
                    Simular até este jogo ({selectedDiffDays}d) →
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.dayInspector}>
              <Text style={styles.dayAgendaTitle}>Dia de Treino & Gestão</Text>

              <View style={styles.infoRow}>
                <Text style={styles.infoLbl}>Treino</Text>
                <Text style={styles.infoVal}>
                  {season.trainingFocus} ({season.trainingIntensity})
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLbl}>Mercado</Text>
                <Text
                  style={[
                    styles.infoVal,
                    {
                      color: selectedWindowStatus.isOpen
                        ? '#5CE1B8'
                        : '#94A3B8',
                    },
                  ]}
                >
                  {selectedWindowStatus.isOpen
                    ? 'Janela Aberta'
                    : 'Janela Fechada'}
                </Text>
              </View>
              {nextMatchEvent && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLbl}>Próx. Jogo</Text>
                  <Text style={styles.infoVal} numberOfLines={1}>
                    {formatDateIsoShort(nextMatchEvent.dateIso)} ·{' '}
                    {nextMatchEvent.venue === 'Casa' ? 'vs' : '@'}{' '}
                    {nextMatchEvent.opponentId
                      ? getTeamById(nextMatchEvent.opponentId).shortName
                      : 'TBD'}
                  </Text>
                </View>
              )}

              {selectedDiffDays > 0 && !season.isFinished && (
                <Pressable
                  onPress={handleSimToSelected}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryBtnTxt}>
                    Simular até {formatDateIsoShort(selectedIso)} ({selectedDiffDays}d) →
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Barra inferior: Avançar 1 dia ou ir direto para o jogo de hoje */}
          <View style={styles.detailFooter}>
            {season.isFinished && !season.pendingCupStage ? (
              <Text style={styles.finishedHint}>
                Temporada {season.year} encerrada.
              </Text>
            ) : matchDayToday ? (
              <Pressable
                onPress={onGoToMatch}
                style={({ pressed }) => [
                  styles.matchDayFooterBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.matchDayFooterTxt}>
                  DIA DE JOGO · Jogar agora →
                </Text>
              </Pressable>
            ) : (
              <View style={styles.quickDayRow}>
                <Pressable
                  onPress={onAdvanceOneDay}
                  style={({ pressed }) => [
                    styles.advanceDayBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.advanceDayTxt}>+1 Dia</Text>
                </Pressable>
                {nextMatchIso && daysToNext > 1 && (
                  <Pressable
                    onPress={() =>
                      onSimulateUntilDate({
                        targetDateIso: nextMatchIso,
                        title: `Até Dia de Jogo (${formatDateIsoShort(nextMatchIso)})`,
                      })
                    }
                    style={({ pressed }) => [
                      styles.skipToMatchBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.skipToMatchTxt}>
                      Ir ao jogo ({daysToNext}d) →
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        </View>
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
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 20,
  },
  todayBadge: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  todayBadgeTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.5,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#111C2D',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  navArrow: {
    width: 26,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#19293F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navDisabled: {
    opacity: 0.35,
  },
  navArrowTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  monthTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    letterSpacing: 0.8,
    minWidth: 128,
    textAlign: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 6,
  },
  chipBtn: {
    backgroundColor: '#162436',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipBtnTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 0,
  },
  calendarCard: {
    flex: 1.75,
    backgroundColor: '#0E1827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 8,
    gap: 5,
    minHeight: 0,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    gap: 4,
  },
  weekHeaderTxt: {
    flex: 1,
    textAlign: 'center',
    color: '#64748B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.7,
    paddingVertical: 2,
  },
  gridWrap: {
    flex: 1,
    gap: 4,
    minHeight: 0,
  },
  weekRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },
  emptyCell: {
    flex: 1,
    borderRadius: 7,
    backgroundColor: 'rgba(15, 26, 42, 0.35)',
  },
  dayCell: {
    flex: 1,
    backgroundColor: '#132033',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 4,
    paddingTop: 3,
    paddingBottom: 4,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  dayCellPast: {
    backgroundColor: '#0E1725',
    opacity: 0.65,
  },
  dayCellMatch: {
    backgroundColor: '#15283C',
    borderColor: 'rgba(92, 225, 184, 0.25)',
  },
  dayCellCup: {
    backgroundColor: '#242216',
    borderColor: 'rgba(250, 204, 21, 0.35)',
  },
  dayCellToday: {
    borderColor: '#5CE1B8',
    borderWidth: 1.5,
  },
  dayCellSelected: {
    borderColor: '#F8FAFC',
    borderWidth: 1.6,
    backgroundColor: '#1A304A',
  },
  cellTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayNum: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  dayNumToday: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_900Black',
  },
  dayNumPast: {
    color: '#64748B',
  },
  todayDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#5CE1B8',
  },
  venueMini: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8,
    paddingHorizontal: 3,
    borderRadius: 3,
    overflow: 'hidden',
  },
  venueHome: {
    color: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
  },
  venueAway: {
    color: '#94A3B8',
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
  },
  winMini: {
    color: '#38BDF8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 7.5,
  },
  cellMatchBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 1,
  },
  cellOppTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    flexShrink: 1,
  },
  tbdMini: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tbdMiniTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  cellAccentBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 12,
    paddingTop: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendCode: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
  },
  legendTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
  },
  detailCard: {
    flex: 1,
    backgroundColor: '#111C2D',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    padding: 12,
    justifyContent: 'space-between',
    gap: 8,
  },
  detailHeader: {
    gap: 2,
  },
  detailKicker: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.9,
  },
  detailDate: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13.5,
  },
  detailDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  matchInspector: {
    flex: 1,
    gap: 10,
  },
  compPill: {
    alignSelf: 'flex-start',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  compPillLeague: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
  },
  compPillCup: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
  },
  compPillTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  matchupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0C1524',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    padding: 10,
  },
  tbdBig: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tbdBigTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
  },
  oppBigName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  stadiumBig: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
  },
  playedResultBox: {
    backgroundColor: '#0C1524',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 10,
    alignItems: 'center',
    gap: 2,
  },
  playedLabel: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    letterSpacing: 0.8,
  },
  playedScore: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_900Black',
    fontSize: 15,
  },
  dayInspector: {
    flex: 1,
    gap: 8,
  },
  dayAgendaTitle: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#0C1524',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  infoLbl: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  infoVal: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
    flexShrink: 1,
    textAlign: 'right',
  },
  primaryBtn: {
    backgroundColor: '#5CE1B8',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  detailFooter: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.07)',
    paddingTop: 8,
  },
  quickDayRow: {
    flexDirection: 'row',
    gap: 6,
  },
  advanceDayBtn: {
    backgroundColor: '#1A2D46',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.45)',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advanceDayTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  skipToMatchBtn: {
    flex: 1,
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipToMatchTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  matchDayFooterBtn: {
    backgroundColor: '#5CE1B8',
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  matchDayFooterTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_900Black',
    fontSize: 11.5,
    letterSpacing: 0.4,
  },
  finishedHint: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
