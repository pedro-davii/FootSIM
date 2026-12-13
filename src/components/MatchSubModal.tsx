import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Player } from '../data/squadMock';
import { Agent2D, TeamSubTracker } from '../engine/matchSim2D';
import { Team } from '../types/game';
import { MatchInterruption } from '../types/match';

export interface PendingSubChange {
  outPlayerId: string;
  outPlayerName: string;
  inPlayerId: string;
  inPlayerName: string;
}

export interface PendingPosSwap {
  idA: string;
  idB: string;
}

interface MatchSubModalProps {
  visible: boolean;
  team: Team;
  side?: 'home' | 'away';
  agents: Agent2D[];
  subTracker: TeamSubTracker;
  isFreeWindow: boolean;
  clockLabel: string;
  interruption: MatchInterruption | null;
  onConfirm: (changes: PendingSubChange[], swaps: PendingPosSwap[]) => void;
  onDismissWithoutSub: () => void;
}

type Selection =
  | { group: 'pitch'; id: string }
  | { group: 'bench'; id: string }
  | null;

export function MatchSubModal({
  visible,
  team,
  side = 'home',
  agents,
  subTracker,
  isFreeWindow,
  clockLabel,
  interruption,
  onConfirm,
  onDismissWithoutSub,
}: MatchSubModalProps) {
  const [selected, setSelected] = useState<Selection>(null);
  const [pendingSubs, setPendingSubs] = useState<PendingSubChange[]>([]);
  const [pendingSwaps, setPendingSwaps] = useState<PendingPosSwap[]>([]);

  const homeAgents = useMemo(
    () => agents.filter((a) => a.side === side),
    [agents, side]
  );

  // Calcula visão atualizada após trocas pendentes
  const subsRemainingTotal = Math.max(
    0,
    subTracker.max - subTracker.used - pendingSubs.length
  );
  const windowsRemaining = Math.max(
    0,
    subTracker.maxWindows - subTracker.windowsUsed
  );
  const canStartNewSub =
    subsRemainingTotal > 0 &&
    (isFreeWindow || windowsRemaining > 0 || pendingSubs.length > 0);

  const injuredAgent = useMemo(
    () =>
      interruption?.type === 'injury'
        ? homeAgents.find((a) => a.id === interruption.playerId && a.injured)
        : undefined,
    [homeAgents, interruption]
  );

  const injuredIsBeingSubbed = Boolean(
    injuredAgent && pendingSubs.some((s) => s.outPlayerId === injuredAgent.id)
  );

  const mustSubInjured =
    Boolean(injuredAgent) && !injuredIsBeingSubbed && canStartNewSub;

  const isOutQueued = (id: string) => pendingSubs.some((s) => s.outPlayerId === id);
  const isInQueued = (id: string) => pendingSubs.some((s) => s.inPlayerId === id);

  const getEffectivePosition = (agent: Agent2D): string => {
    let pos = agent.position;
    for (const sw of pendingSwaps) {
      if (sw.idA === agent.id) {
        const other = homeAgents.find((x) => x.id === sw.idB);
        if (other) pos = other.position;
      } else if (sw.idB === agent.id) {
        const other = homeAgents.find((x) => x.id === sw.idA);
        if (other) pos = other.position;
      }
    }
    return pos;
  };

  const handleTapPitch = (agent: Agent2D) => {
    if (agent.sentOff) return;

    // Se já está marcado pra sair, desfaz a substituição dele
    if (isOutQueued(agent.id)) {
      setPendingSubs((prev) => prev.filter((s) => s.outPlayerId !== agent.id));
      setSelected(null);
      return;
    }

    if (!selected) {
      setSelected({ group: 'pitch', id: agent.id });
      return;
    }

    if (selected.group === 'pitch') {
      if (selected.id === agent.id) {
        setSelected(null);
        return;
      }
      // Troca de posição tática entre dois jogadores em campo (não gasta substituição!)
      setPendingSwaps((prev) => [...prev, { idA: selected.id, idB: agent.id }]);
      setSelected(null);
      return;
    }

    // selected é do banco -> enfileira substituição!
    if (canStartNewSub) {
      const benchPlayer = subTracker.bench.find((p) => p.id === selected.id);
      if (benchPlayer && !isInQueued(benchPlayer.id)) {
        setPendingSubs((prev) => [
          ...prev,
          {
            outPlayerId: agent.id,
            outPlayerName: agent.name,
            inPlayerId: benchPlayer.id,
            inPlayerName: benchPlayer.name,
          },
        ]);
      }
    }
    setSelected(null);
  };

  const handleTapBench = (player: Player) => {
    if (isInQueued(player.id)) {
      setPendingSubs((prev) => prev.filter((s) => s.inPlayerId !== player.id));
      setSelected(null);
      return;
    }

    if (!canStartNewSub) return;

    if (!selected) {
      // Se há um lesionado obrigatório, tocar no reserva já faz a troca direta!
      if (injuredAgent && !injuredIsBeingSubbed) {
        setPendingSubs((prev) => [
          ...prev,
          {
            outPlayerId: injuredAgent.id,
            outPlayerName: injuredAgent.name,
            inPlayerId: player.id,
            inPlayerName: player.name,
          },
        ]);
        return;
      }
      setSelected({ group: 'bench', id: player.id });
      return;
    }

    if (selected.group === 'bench') {
      setSelected(selected.id === player.id ? null : { group: 'bench', id: player.id });
      return;
    }

    // selected é de campo -> enfileira substituição!
    const pitchAgent = homeAgents.find((a) => a.id === selected.id);
    if (pitchAgent && !pitchAgent.sentOff && !isOutQueued(pitchAgent.id)) {
      setPendingSubs((prev) => [
        ...prev,
        {
          outPlayerId: pitchAgent.id,
          outPlayerName: pitchAgent.name,
          inPlayerId: player.id,
          inPlayerName: player.name,
        },
      ]);
    }
    setSelected(null);
  };

  const handleResetPending = () => {
    setPendingSubs([]);
    setPendingSwaps([]);
    setSelected(null);
  };

  const handleConfirm = () => {
    const subsToApply = [...pendingSubs];
    const swapsToApply = [...pendingSwaps];
    setPendingSubs([]);
    setPendingSwaps([]);
    setSelected(null);
    onConfirm(subsToApply, swapsToApply);
  };

  const handleDismiss = () => {
    setPendingSubs([]);
    setPendingSwaps([]);
    setSelected(null);
    onDismissWithoutSub();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={mustSubInjured ? undefined : handleDismiss}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* Cabeçalho */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>
                Substituições & Tática · {team.shortName}
              </Text>
              <Text style={styles.subtitle}>
                {clockLabel} · Toque em 1 titular + 1 reserva para trocar, ou 2
                titulares para inverter posições
              </Text>
            </View>

            <View style={styles.rulesBadges}>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillLabel}>TROCAS</Text>
                <Text style={styles.rulePillValue}>
                  {subTracker.used + pendingSubs.length}/{subTracker.max}
                </Text>
              </View>
              <View
                style={[
                  styles.rulePill,
                  isFreeWindow && styles.rulePillFree,
                ]}
              >
                <Text style={styles.rulePillLabel}>
                  {isFreeWindow ? 'INTERVALO' : 'PARADAS'}
                </Text>
                <Text
                  style={[
                    styles.rulePillValue,
                    isFreeWindow && styles.rulePillValueFree,
                  ]}
                >
                  {isFreeWindow
                    ? 'LIVRE'
                    : `${subTracker.windowsUsed}/${subTracker.maxWindows}`}
                </Text>
              </View>
            </View>
          </View>

          {/* Alerta de Expulsão ou Lesão */}
          {interruption && (
            <View
              style={[
                styles.alertBanner,
                interruption.type === 'red_card'
                  ? styles.alertRed
                  : styles.alertInjury,
              ]}
            >
              <Text style={styles.alertTitle}>
                {interruption.type === 'red_card'
                  ? `🟥 EXPULSÃO: ${interruption.playerName} recebeu cartão vermelho!`
                  : `🏥 LESÃO: ${interruption.playerName} não consegue continuar!`}
              </Text>
              <Text style={styles.alertDesc}>
                {interruption.type === 'red_card'
                  ? 'Reorganize as posições em campo ou faça substituições antes de retomar a partida.'
                  : canStartNewSub
                  ? 'Toque em um jogador do banco para substituir o lesionado.'
                  : 'Sem substituições ou paradas disponíveis — o jogador sairá e o time seguirá com um a menos.'}
              </Text>
            </View>
          )}

          {/* Corpo 2 colunas: Em Campo x Banco */}
          <View style={styles.columns}>
            {/* Em campo */}
            <View style={styles.col}>
              <Text style={styles.colTitle}>EM CAMPO</Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {homeAgents.map((agent) => {
                  const isSel =
                    selected?.group === 'pitch' && selected.id === agent.id;
                  const subQueued = pendingSubs.find(
                    (s) => s.outPlayerId === agent.id
                  );
                  const effPos = getEffectivePosition(agent);

                  return (
                    <Pressable
                      key={agent.id}
                      onPress={() => handleTapPitch(agent)}
                      disabled={agent.sentOff}
                      style={[
                        styles.row,
                        isSel && styles.rowSelected,
                        Boolean(subQueued) && styles.rowSubOut,
                        agent.injured && styles.rowInjured,
                        agent.sentOff && styles.rowSentOff,
                      ]}
                    >
                      <View style={styles.posBadge}>
                        <Text style={styles.posText}>{effPos}</Text>
                      </View>
                      <Text style={styles.numText}>#{agent.number}</Text>
                      <Text style={styles.nameText} numberOfLines={1}>
                        {agent.name}
                      </Text>

                      <View style={styles.statusIcons}>
                        {agent.yellowCards === 1 && !agent.sentOff && (
                          <View style={styles.yellowDot} />
                        )}
                        {agent.sentOff && (
                          <Text style={styles.tagRed}>EXPULSO</Text>
                        )}
                        {agent.injured && !subQueued && (
                          <Text style={styles.tagInjury}>LESÃO</Text>
                        )}
                        {subQueued && (
                          <Text style={styles.tagSubOut}>
                            SAI → {subQueued.inPlayerName}
                          </Text>
                        )}
                        <Text style={styles.ovrText}>{agent.ovr}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Banco */}
            <View style={styles.col}>
              <Text style={styles.colTitle}>
                BANCO DE RESERVAS ({subTracker.bench.length})
              </Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {subTracker.bench.length === 0 ? (
                  <Text style={styles.emptyBench}>
                    Nenhum reserva disponível.
                  </Text>
                ) : (
                  subTracker.bench.map((player) => {
                    const isSel =
                      selected?.group === 'bench' && selected.id === player.id;
                    const subQueued = pendingSubs.find(
                      (s) => s.inPlayerId === player.id
                    );
                    const disabled = !canStartNewSub && !subQueued;

                    return (
                      <Pressable
                        key={player.id}
                        onPress={() => handleTapBench(player)}
                        disabled={disabled}
                        style={[
                          styles.row,
                          isSel && styles.rowSelected,
                          Boolean(subQueued) && styles.rowSubIn,
                          disabled && styles.rowDisabled,
                        ]}
                      >
                        <View style={styles.posBadge}>
                          <Text style={styles.posText}>{player.position}</Text>
                        </View>
                        <Text style={styles.numText}>#{player.number}</Text>
                        <Text style={styles.nameText} numberOfLines={1}>
                          {player.name}
                        </Text>

                        <View style={styles.statusIcons}>
                          {subQueued && (
                            <Text style={styles.tagSubIn}>ENTRA</Text>
                          )}
                          <Text style={styles.ovrText}>{player.ovr}</Text>
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>

          {/* Rodapé */}
          <View style={styles.footer}>
            <View style={styles.footerLeft}>
              {(pendingSubs.length > 0 || pendingSwaps.length > 0) && (
                <Pressable
                  onPress={handleResetPending}
                  style={styles.ghostBtn}
                >
                  <Text style={styles.ghostBtnText}>Desfazer</Text>
                </Pressable>
              )}
              {pendingSubs.length > 0 && !isFreeWindow && (
                <Text style={styles.windowHint}>
                  {pendingSubs.length} troca(s) nesta parada (gasta 1 parada)
                </Text>
              )}
            </View>

            <View style={styles.footerRight}>
              {!mustSubInjured && (
                <Pressable onPress={handleDismiss} style={styles.ghostBtn}>
                  <Text style={styles.ghostBtnText}>
                    {injuredAgent && !canStartNewSub
                      ? 'Seguir com 1 a menos'
                      : 'Voltar'}
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={handleConfirm}
                disabled={mustSubInjured}
                style={[
                  styles.confirmBtn,
                  mustSubInjured && styles.confirmBtnDisabled,
                ]}
              >
                <Text style={styles.confirmBtnText}>
                  {pendingSubs.length > 0 || pendingSwaps.length > 0
                    ? `Aplicar (${pendingSubs.length} troca${
                        pendingSubs.length === 1 ? '' : 's'
                      }) e Jogar`
                    : 'Continuar Partida'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.86)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  sheet: {
    width: '100%',
    maxWidth: 780,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 16,
  },
  subtitle: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
    marginTop: 1,
  },
  rulesBadges: {
    flexDirection: 'row',
    gap: 6,
  },
  rulePill: {
    backgroundColor: '#162436',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
  },
  rulePillFree: {
    borderColor: 'rgba(92, 225, 184, 0.45)',
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
  },
  rulePillLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.7,
  },
  rulePillValue: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13,
  },
  rulePillValueFree: {
    color: '#5CE1B8',
  },
  alertBanner: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  alertRed: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderColor: 'rgba(248, 113, 113, 0.5)',
  },
  alertInjury: {
    backgroundColor: 'rgba(251, 146, 60, 0.15)',
    borderColor: 'rgba(251, 146, 60, 0.55)',
  },
  alertTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  alertDesc: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11,
    marginTop: 2,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 7,
    marginBottom: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  rowSelected: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
  },
  rowSubOut: {
    borderColor: 'rgba(251, 146, 60, 0.5)',
    backgroundColor: 'rgba(251, 146, 60, 0.1)',
  },
  rowSubIn: {
    borderColor: 'rgba(92, 225, 184, 0.55)',
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
  },
  rowInjured: {
    borderColor: 'rgba(251, 146, 60, 0.8)',
    backgroundColor: 'rgba(251, 146, 60, 0.16)',
  },
  rowSentOff: {
    opacity: 0.45,
    backgroundColor: 'rgba(248, 113, 113, 0.08)',
  },
  rowDisabled: {
    opacity: 0.4,
  },
  posBadge: {
    width: 32,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
  },
  posText: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  numText: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
    width: 24,
  },
  nameText: {
    flex: 1,
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  statusIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  yellowDot: {
    width: 7,
    height: 10,
    borderRadius: 1.5,
    backgroundColor: '#FACC15',
  },
  tagRed: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  tagInjury: {
    color: '#FB923C',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  tagSubOut: {
    color: '#FDBA74',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
  },
  tagSubIn: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  ovrText: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
    width: 20,
    textAlign: 'right',
  },
  emptyBench: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    padding: 12,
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
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  windowHint: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  ghostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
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
  confirmBtn: {
    backgroundColor: '#6EE7B7',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 7,
  },
  confirmBtnDisabled: {
    opacity: 0.4,
  },
  confirmBtnText: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
});
