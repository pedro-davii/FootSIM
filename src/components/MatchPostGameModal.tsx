import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PlayerMatchRating } from '../engine/matchSim2D';
import { Team } from '../types/game';
import { MatchState } from '../types/match';
import { TeamCrest } from './TeamCrest';
import { BallIcon, TargetIcon } from './Icons';

interface MatchPostGameModalProps {
  visible: boolean;
  homeTeam: Team;
  awayTeam: Team;
  matchState: MatchState;
  ratings: PlayerMatchRating[];
  motm: PlayerMatchRating | null;
  round: number;
  competitionLabel?: string;
  onFinishRound: () => void;
  onCloseInspect: () => void;
}

function getRatingColor(rating: number): string {
  if (rating >= 7.8) return '#5CE1B8';
  if (rating >= 6.8) return '#38BDF8';
  if (rating >= 5.8) return '#FACC15';
  return '#F87171';
}

export function MatchPostGameModal({
  visible,
  homeTeam,
  awayTeam,
  matchState,
  ratings,
  motm,
  round,
  competitionLabel,
  onFinishRound,
  onCloseInspect,
}: MatchPostGameModalProps) {
  const homeRatings = ratings
    .filter((r) => r.side === 'home')
    .sort((a, b) => b.rating - a.rating);
  const awayRatings = ratings
    .filter((r) => r.side === 'away')
    .sort((a, b) => b.rating - a.rating);

  const motmClub = motm?.side === 'home' ? homeTeam.shortName : awayTeam.shortName;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* Placar Final */}
          <View style={styles.header}>
            <Text
              style={[
                styles.kicker,
                Boolean(competitionLabel) && { color: '#FACC15' },
              ]}
            >
              FIM DE JOGO · {competitionLabel ?? `RODADA ${round}`}
            </Text>
            <View style={styles.scoreRow}>
              <View style={styles.teamCol}>
                <TeamCrest team={homeTeam} size={28} />
                <Text style={styles.teamName} numberOfLines={1}>
                  {homeTeam.name}
                </Text>
              </View>

              <View style={styles.scorePill}>
                <Text style={styles.scoreNum}>{matchState.score.home}</Text>
                <Text style={styles.scoreDash}>–</Text>
                <Text style={styles.scoreNum}>{matchState.score.away}</Text>
              </View>

              <View style={[styles.teamCol, styles.teamColRight]}>
                <Text style={[styles.teamName, styles.textRight]} numberOfLines={1}>
                  {awayTeam.name}
                </Text>
                <TeamCrest team={awayTeam} size={28} />
              </View>
            </View>
          </View>

          {/* Craque da Partida */}
          {motm && (
            <View style={styles.motmCard}>
              <View style={styles.motmLeft}>
                <Text style={styles.motmTag}>★ CRAQUE DA PARTIDA</Text>
                <Text style={styles.motmName}>
                  {motm.name} ({motmClub}) · #{motm.number}
                </Text>
              </View>
              <View style={styles.motmStats}>
                {motm.goals > 0 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <BallIcon size={12} color="#5CE1B8" />
                    <Text style={styles.motmStatTxt}>{motm.goals}</Text>
                  </View>
                )}
                {motm.assists > 0 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <TargetIcon size={12} color="#38BDF8" />
                    <Text style={styles.motmStatTxt}>{motm.assists}</Text>
                  </View>
                )}
                <View style={styles.motmRatingPill}>
                  <Text style={styles.motmRatingTxt}>
                    {motm.rating.toFixed(1)}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* Notas dos 2 times */}
          <View style={styles.columns}>
            <View style={styles.col}>
              <Text style={styles.colTitle}>NOTAS · {homeTeam.shortName}</Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {homeRatings.map((r) => (
                  <View key={r.playerId} style={styles.ratingRow}>
                    <Text style={styles.posTxt}>{r.position}</Text>
                    <Text style={styles.nameTxt} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <View style={styles.iconsRow}>
                      {r.goals > 0 && (
                        <Text style={styles.iconTxt}>⚽{r.goals > 1 ? r.goals : ''}</Text>
                      )}
                      {r.assists > 0 && (
                        <Text style={styles.iconTxt}>🎯{r.assists > 1 ? r.assists : ''}</Text>
                      )}
                      {r.yellowCards > 0 && !r.redCard && (
                        <View style={styles.yellowMini} />
                      )}
                      {r.redCard && <View style={styles.redMini} />}
                    </View>
                    <View
                      style={[
                        styles.scoreBadge,
                        { borderColor: getRatingColor(r.rating) },
                      ]}
                    >
                      <Text
                        style={[
                          styles.scoreBadgeTxt,
                          { color: getRatingColor(r.rating) },
                        ]}
                      >
                        {r.rating.toFixed(1)}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>

            <View style={styles.col}>
              <Text style={styles.colTitle}>NOTAS · {awayTeam.shortName}</Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {awayRatings.map((r) => (
                  <View key={r.playerId} style={styles.ratingRow}>
                    <Text style={styles.posTxt}>{r.position}</Text>
                    <Text style={styles.nameTxt} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <View style={styles.iconsRow}>
                      {r.goals > 0 && (
                        <Text style={styles.iconTxt}>⚽{r.goals > 1 ? r.goals : ''}</Text>
                      )}
                      {r.assists > 0 && (
                        <Text style={styles.iconTxt}>🎯{r.assists > 1 ? r.assists : ''}</Text>
                      )}
                      {r.yellowCards > 0 && !r.redCard && (
                        <View style={styles.yellowMini} />
                      )}
                      {r.redCard && <View style={styles.redMini} />}
                    </View>
                    <View
                      style={[
                        styles.scoreBadge,
                        { borderColor: getRatingColor(r.rating) },
                      ]}
                    >
                      <Text
                        style={[
                          styles.scoreBadgeTxt,
                          { color: getRatingColor(r.rating) },
                        ]}
                      >
                        {r.rating.toFixed(1)}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* Ações */}
          <View style={styles.footer}>
            <Pressable onPress={onCloseInspect} style={styles.ghostBtn}>
              <Text style={styles.ghostBtnText}>Ver Estatísticas</Text>
            </Pressable>

            <Pressable onPress={onFinishRound} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>
                Avançar Rodada e Salvar →
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  sheet: {
    width: '100%',
    maxWidth: 740,
    maxHeight: '94%',
    flex: 1,
    backgroundColor: '#0E1726',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 14,
    gap: 10,
  },
  header: {
    alignItems: 'center',
    gap: 6,
  },
  kicker: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    letterSpacing: 1.2,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 10,
  },
  teamCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  teamColRight: {
    justifyContent: 'flex-end',
  },
  teamName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
    flexShrink: 1,
  },
  textRight: {
    textAlign: 'right',
  },
  scorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#162436',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  scoreNum: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_900Black',
    fontSize: 22,
  },
  scoreDash: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 15,
  },
  motmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.45)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  motmLeft: {
    flex: 1,
  },
  motmTag: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.9,
  },
  motmName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13.5,
    marginTop: 1,
  },
  motmStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  motmStatTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  motmRatingPill: {
    backgroundColor: '#5CE1B8',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  motmRatingTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_900Black',
    fontSize: 13,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 0,
  },
  col: {
    flex: 1,
    backgroundColor: '#131F30',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 8,
    minHeight: 0,
  },
  colTitle: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    letterSpacing: 1,
    marginBottom: 6,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 6,
    marginBottom: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.025)',
  },
  posTxt: {
    width: 28,
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  nameTxt: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
  },
  iconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
  },
  yellowMini: {
    width: 6,
    height: 8,
    borderRadius: 1,
    backgroundColor: '#FACC15',
  },
  redMini: {
    width: 6,
    height: 8,
    borderRadius: 1,
    backgroundColor: '#EF4444',
  },
  scoreBadge: {
    minWidth: 32,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
  },
  scoreBadgeTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  ghostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  ghostBtnText: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  primaryBtn: {
    backgroundColor: '#6EE7B7',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 7,
  },
  primaryBtnText: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
});
