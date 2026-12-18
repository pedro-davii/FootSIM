import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  CUP_SCHEDULE_AFTER_ROUND, cupStages, eligibleStage,
  CupStage,
  CupState,
} from '../engine/cupEngine';
import { getTeamById } from '../engine/seasonEngine';
import { TeamCrest } from './TeamCrest';
import { TrophyIcon } from './Icons';

interface CupViewProps {
  cup: CupState;
  pendingCupStage: Exclude<CupStage, 'Encerrada'> | null;
  userTeamId: string;
  budget: number;
  onGoToCupMatch: () => void;
}

export function CupView({
  cup,
  pendingCupStage,
  userTeamId,
  budget,
  onGoToCupMatch,
}: CupViewProps) {
  const stages = cupStages(cup);
  const [selection, setSelection] = React.useState<{year:number; current:CupStage; stage:CupStage}>();
  const visible = selection?.year === cup.year && selection.current === cup.stage
    ? selection.stage : cup.stage === 'Encerrada' ? 'Final' : cup.stage;
  const entry = stages.find(stage => eligibleStage(cup,userTeamId,stage));
  const championTeam = cup.championId ? getTeamById(cup.championId) : null;

  return (
    <View style={styles.root}>
      {(
        <View style={styles.header}>
          {championTeam ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TrophyIcon size={16} color="#FACC15" />
              <Text style={styles.sub}>
                {cup.name} · Campeão: {championTeam.name}
              </Text>
            </View>
          ) : (
            <Text style={styles.sub}>{cup.name} · {cup.userEliminated ? 'Eliminado' : !entry ? 'Não classificado' :
              'Entrada · ' + entry} · {cup.stage}</Text>
          )}

          {pendingCupStage && (
            <Pressable
              onPress={onGoToCupMatch}
              style={({ pressed }) => [
                styles.playBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.playBtnTxt}>Jogar {pendingCupStage} →</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Chaveamento */}
      <ScrollView
        style={styles.bracketScroll}
        contentContainerStyle={styles.bracketContent}
        showsVerticalScrollIndicator={false}
      >
        {stages.slice().reverse().map((stage) => {
          const stageMatches = cup.matches.filter((m) => m.stage === stage);
          if (stageMatches.length === 0) return null;

          return (
            <View key={stage} style={styles.stageCard}>
              <Pressable style={styles.stageHeader} accessibilityRole="button"
                accessibilityState={{expanded: visible === stage}}
                onPress={() => setSelection({year:cup.year, current:cup.stage, stage})}>
                <Text style={styles.stageTitle}>{visible === stage ? "− " : "+ "}{stage.toUpperCase()}</Text>
                <Text style={styles.stagePrize}>
                  após Rodada {CUP_SCHEDULE_AFTER_ROUND[stage]}
                </Text>
              </Pressable>

              {visible === stage && <View style={styles.matchesGrid}>
                {stageMatches.map((m) => {
                  if (!m.homeTeamId || !m.awayTeamId) {
                    const team = getTeamById(m.homeTeamId || m.awayTeamId);
                    return <Text key={m.id} style={styles.teamName}>{team.name} · sem adversário</Text>;
                  }
                  const home = getTeamById(m.homeTeamId);
                  const away = getTeamById(m.awayTeamId);
                  const isUser =
                    m.homeTeamId === userTeamId || m.awayTeamId === userTeamId;

                  return (
                    <View
                      key={m.id}
                      style={[
                        styles.matchCard,
                        isUser && styles.matchCardUser,
                      ]}
                    >
                      <View style={styles.teamSide}>
                        <TeamCrest team={home} size={20} />
                        <Text
                          style={[
                            styles.teamName,
                            m.winnerId === home.id && styles.teamWinner,
                          ]}
                          numberOfLines={1}
                        >
                          {home.shortName}
                        </Text>
                      </View>

                      <View style={styles.scoreCenter}>
                        <Text style={styles.scoreTxt}>
                          {m.played ? `${m.homeGoals} × ${m.awayGoals}` : '×'}
                        </Text>
                        {m.carry && <Text style={styles.penTxt}>Ag. {m.carry.home+(m.homeGoals ?? 0)}–{m.carry.away+(m.awayGoals ?? 0)}</Text>}
                        {m.played && m.penalties && (
                          <Text style={styles.penTxt}>
                            ({m.penalties.home}–{m.penalties.away}p)
                          </Text>
                        )}
                      </View>

                      <View style={[styles.teamSide, styles.teamSideRight]}>
                        <Text
                          style={[
                            styles.teamName,
                            styles.textRight,
                            m.winnerId === away.id && styles.teamWinner,
                          ]}
                          numberOfLines={1}
                        >
                          {away.shortName}
                        </Text>
                        <TeamCrest team={away} size={20} />
                      </View>
                    </View>
                  );
                })}
              </View>}
            </View>
          );
        })}
      </ScrollView>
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
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  playBtnTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  budgetPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  budgetLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.9,
  },
  budgetVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  prizesBar: {
    flexDirection: 'row',
    gap: 8,
  },
  prizeChip: {
    flex: 1,
    backgroundColor: '#131F30',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  prizeChipActive: {
    borderColor: 'rgba(250, 204, 21, 0.55)',
    backgroundColor: 'rgba(250, 204, 21, 0.08)',
  },
  prizeStage: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    letterSpacing: 0.7,
  },
  prizeStageActive: {
    color: '#FACC15',
  },
  prizeVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12.5,
    marginTop: 1,
  },
  prizeRound: {
    color: '#64748B',
    fontFamily: 'Outfit_500Medium',
    fontSize: 9.5,
  },
  bracketScroll: {
    flex: 1,
  },
  bracketContent: {
    gap: 10,
    paddingBottom: 16,
  },
  stageCard: {
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 12,
    gap: 8,
  },
  stageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stageTitle: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    letterSpacing: 0.9,
  },
  stagePrize: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  matchesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  matchCard: {
    width: '48.8%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0E1726',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  matchCardUser: {
    borderColor: 'rgba(92, 225, 184, 0.55)',
    backgroundColor: 'rgba(92, 225, 184, 0.08)',
  },
  teamSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  teamSideRight: {
    justifyContent: 'flex-end',
  },
  teamName: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    flexShrink: 1,
  },
  teamWinner: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
  },
  textRight: {
    textAlign: 'right',
  },
  scoreCenter: {
    alignItems: 'center',
    minWidth: 46,
  },
  scoreTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  penTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  pressed: {
    opacity: 0.78,
  },
});
