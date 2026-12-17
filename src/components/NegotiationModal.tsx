import { Terms } from './ContractsView';
import { salaryAsk, suggestedYears, reais } from '../engine/contracts';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  computePlayerMarketValue,
  formatMoneyBRL,
  RosterPlayer,
} from '../engine/marketEngine';
import {
  computeReleaseClause,
  evaluateBuyProposal,
} from '../engine/transferMarketEngine';

export interface ClosedDealPayload {
  years:number;
  salary:number;
  player: RosterPlayer;
  fromClubId: string;
  fromClubName: string;
  totalAmount: number;
  upfrontAmount: number;
  installments: 1 | 2 | 3;
  isLoan: boolean;
  buyOptionFee?: number;
}

interface NegotiationModalProps {
  buyerId: string;
  visible: boolean;
  player: RosterPlayer | null;
  fromClubId: string;
  fromClubName: string;
  sellerRoster: RosterPlayer[];
  budget: number;
  windowOpen: boolean;
  onDealClosed: (deal: ClosedDealPayload) => boolean;
  onClose: () => void;
}

type DealMode = 'buy' | 'loan' | 'clause';

export function NegotiationModal({
  buyerId,
  visible,
  player,
  fromClubId,
  fromClubName,
  sellerRoster,
  budget,
  windowOpen,
  onDealClosed,
  onClose,
}: NegotiationModalProps) {
  const [years,setYears]=useState(player?suggestedYears(player):3);
  const [salary,setSalary]=useState(player?salaryAsk(player):0);
  const [mode, setMode] = useState<DealMode>('buy');
  const [offerAmount, setOfferAmount] = useState(() => player ? computePlayerMarketValue(player) : 0);
  const [installments, setInstallments] = useState<1 | 2 | 3>(1);
  const [includeBuyOption, setIncludeBuyOption] = useState(true);
  const [feedback, setFeedback] = useState<{
    status: 'counter' | 'rejected';
    counterAmount?: number;
    message: string;
  } | null>(null);

  if (!player) return null;

  const marketVal = computePlayerMarketValue(player);
  const buyOptionFee = Math.round(marketVal * 11) / 10;
  const clauseVal = computeReleaseClause(player);
  const effectiveTotal =
    mode === 'clause' ? clauseVal : Math.max(0.5, offerAmount);
  const effectiveInstallments: 1 | 2 | 3 = mode === 'buy' ? installments : 1;
  const upfrontCost =
    Math.round((effectiveTotal / effectiveInstallments) * 10) / 10;

  const handleChangeMode = (nextMode: DealMode) => {
    setMode(nextMode);
    setFeedback(null);
    if (nextMode === 'buy') {
      setOfferAmount(marketVal);
    } else if (nextMode === 'loan') {
      setOfferAmount(Math.max(0.5, Math.round(marketVal * 0.16 * 10) / 10));
      setInstallments(1);
    } else {
      setOfferAmount(clauseVal);
      setInstallments(1);
    }
  };

  const adjustOffer = (mult: number) => {
    setFeedback(null);
    const base = mode === 'loan' ? marketVal * 0.16 : marketVal;
    setOfferAmount(Math.max(0.5, Math.round(base * mult * 10) / 10));
  };

  const handleSubmit = (overrideAmount?: number) => {
    if (!windowOpen) {
      Alert.alert(
        'Janela fechada',
        'A janela de transferências está fechada nesta data. Aguarde a reabertura para concluir negociações.'
      );
      return;
    }

    const totalToSend = overrideAmount ?? effectiveTotal;
    const upfrontNeeded =
      Math.round((totalToSend / effectiveInstallments) * 10) / 10;

    if (upfrontNeeded > budget) {
      Alert.alert(
        'Caixa insuficiente',
        `A entrada desta negociação exige ${formatMoneyBRL(upfrontNeeded)} (saldo atual: ${formatMoneyBRL(budget)}).`
      );
      return;
    }

    const res = evaluateBuyProposal({
      buyerId,
      sellerId: fromClubId,
      player,
      sellerRoster,
      offerAmount: totalToSend,
      installments: effectiveInstallments,
      isLoan: mode === 'loan',
      buyOptionFee:
        mode === 'loan' && includeBuyOption ? buyOptionFee : undefined,
      payReleaseClause: mode === 'clause',
    });

    if (res.status === 'accepted') {
      const closed = onDealClosed({
        years, salary,
        player,
        fromClubId,
        fromClubName,
        totalAmount: totalToSend,
        upfrontAmount: upfrontNeeded,
        installments: effectiveInstallments,
        isLoan: mode === 'loan',
        buyOptionFee:
          mode === 'loan' && includeBuyOption ? buyOptionFee : undefined,
      });
      if (!closed) return;
      Alert.alert('Negócio fechado!', res.message);
      onClose();
      return;
    }

    setFeedback({
      status: res.status,
      counterAmount: res.counterAmount,
      message: res.message,
    });
  };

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
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>MESA DE NEGOCIAÇÃO</Text>
              <Text style={styles.title} numberOfLines={1}>
                {player.name} ({player.position})
              </Text>
              <Text style={styles.sub}>
                {fromClubName} · {player.age} anos · Valor est.:{' '}
                {formatMoneyBRL(marketVal)} · Cláusula: {formatMoneyBRL(clauseVal)}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeTxt}>Fechar</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Modalidade */}
            <View style={styles.modeRow}>
              {(
                [
                  { id: 'buy', label: 'Compra' },
                  { id: 'loan', label: 'Empréstimo' },
                  { id: 'clause', label: 'Pagar Cláusula' },
                ] as { id: DealMode; label: string }[]
              ).map((m) => (
                <Pressable
                  key={m.id}
                  onPress={() => handleChangeMode(m.id)}
                  style={[styles.modeBtn, mode === m.id && styles.modeBtnActive]}
                >
                  <Text
                    style={[
                      styles.modeTxt,
                      mode === m.id && styles.modeTxtActive,
                    ]}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.box}>
              {mode==='loan' ? <Text style={styles.presetTxt}>Salário integral · {reais(player.contract?.monthly??salaryAsk(player))}/mês</Text> :
                <Terms {...{years,setYears,salary,setSalary}} minimum={salaryAsk(player)}/>}
            </View>
            {/* Valor */}
            <View style={styles.box}>
              <View style={styles.rowBetween}>
                <Text style={styles.boxLabel}>
                  {mode === 'loan'
                    ? 'TAXA DE EMPRÉSTIMO'
                    : mode === 'clause'
                    ? 'CLÁUSULA DE RESCISÃO (ACEITE IMEDIATO)'
                    : 'VALOR DA PROPOSTA'}
                </Text>
                <Text style={styles.bigMoney}>
                  {formatMoneyBRL(effectiveTotal)}
                </Text>
              </View>

              {mode !== 'clause' && (
                <View style={styles.presetRow}>
                  {[
                    { lbl: '-15%', m: 0.85 },
                    { lbl: '-5%', m: 0.95 },
                    { lbl: 'Padrão', m: 1.0 },
                    { lbl: '+10%', m: 1.1 },
                    { lbl: '+20%', m: 1.2 },
                  ].map((p) => (
                    <Pressable
                      key={p.lbl}
                      onPress={() => adjustOffer(p.m)}
                      style={styles.presetBtn}
                    >
                      <Text style={styles.presetTxt}>{p.lbl}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {/* Parcelamento (apenas Compra) */}
              {mode === 'buy' && (
                <View style={{ gap: 6, marginTop: 6 }}>
                  <Text style={styles.boxLabel}>FORMA DE PAGAMENTO</Text>
                  <View style={styles.presetRow}>
                    {([1, 2, 3] as (1 | 2 | 3)[]).map((n) => (
                      <Pressable
                        key={n}
                        onPress={() => {
                          setInstallments(n);
                          setFeedback(null);
                        }}
                        style={[
                          styles.presetBtn,
                          installments === n && styles.presetBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetTxt,
                            installments === n && styles.presetTxtActive,
                          ]}
                        >
                          {n === 1 ? 'À vista (1×)' : `${n}× parcelas`}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.hintTxt}>
                    Sai agora do caixa: {formatMoneyBRL(upfrontCost)}
                    {installments > 1
                      ? ` + ${installments - 1}× de ${formatMoneyBRL(upfrontCost)} (a cada 6 rodadas)`
                      : ''}
                  </Text>
                </View>
              )}

              {/* Opção de compra (apenas Empréstimo) */}
              {mode === 'loan' && (
                <View style={{ gap: 6, marginTop: 6 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.boxLabel}>OPÇÃO DE COMPRA</Text>
                    <Pressable
                      onPress={() => setIncludeBuyOption((v) => !v)}
                      style={[
                        styles.presetBtn,
                        includeBuyOption && styles.presetBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetTxt,
                          includeBuyOption && styles.presetTxtActive,
                        ]}
                      >
                        {includeBuyOption
                          ? `Sim · ${formatMoneyBRL(buyOptionFee)}`
                          : 'Sem opção'}
                      </Text>
                    </Pressable>
                  </View>
                  {includeBuyOption && (
                    <Text style={styles.hintTxt}>
                      Você poderá comprar definitivamente durante a temporada
                      pagando {formatMoneyBRL(buyOptionFee)}.
                    </Text>
                  )}
                </View>
              )}
            </View>

            {/* Retorno do clube vendedor (Contraproposta / Recusa) */}
            {feedback && (
              <View
                style={[
                  styles.feedbackBox,
                  feedback.status === 'counter'
                    ? styles.feedbackCounter
                    : styles.feedbackRejected,
                ]}
              >
                <Text style={styles.feedbackTxt}>{feedback.message}</Text>
                {feedback.status === 'counter' && feedback.counterAmount && (
                  <Pressable
                    onPress={() => handleSubmit(feedback.counterAmount)}
                    style={styles.acceptCounterBtn}
                  >
                    <Text style={styles.acceptCounterTxt}>
                      Aceitar Contraproposta (
                      {formatMoneyBRL(feedback.counterAmount)})
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <Text style={styles.budgetHint}>
              Caixa: {formatMoneyBRL(budget)}
            </Text>
            <Pressable
              onPress={() => handleSubmit()}
              style={[
                styles.sendBtn,
                (!windowOpen || upfrontCost > budget) && styles.sendBtnDisabled,
              ]}
            >
              <Text
                style={[
                  styles.sendBtnTxt,
                  (!windowOpen || upfrontCost > budget) &&
                    styles.sendBtnTxtDisabled,
                ]}
              >
                {!windowOpen
                  ? 'Janela Fechada'
                  : mode === 'clause'
                  ? `Pagar Cláusula (${formatMoneyBRL(clauseVal)})`
                  : 'Enviar Proposta'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 520,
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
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
    paddingVertical: 4,
  },
  closeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  modeBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 7,
    backgroundColor: '#0C1524',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  modeBtnActive: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.15)',
  },
  modeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  modeTxtActive: {
    color: '#5CE1B8',
  },
  box: {
    backgroundColor: '#0C1524',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    padding: 12,
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  boxLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.7,
  },
  bigMoney: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 18,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  presetBtn: {
    flex: 1,
    minWidth: 52,
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 6,
    backgroundColor: '#162436',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  presetBtnActive: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
  },
  presetTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  presetTxtActive: {
    color: '#5CE1B8',
  },
  hintTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  feedbackBox: {
    marginTop: 10,
    borderRadius: 9,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  feedbackCounter: {
    backgroundColor: 'rgba(250, 204, 21, 0.1)',
    borderColor: 'rgba(250, 204, 21, 0.45)',
  },
  feedbackRejected: {
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  feedbackTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
  },
  acceptCounterBtn: {
    backgroundColor: '#FACC15',
    borderRadius: 7,
    paddingVertical: 7,
    alignItems: 'center',
  },
  acceptCounterTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  budgetHint: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  sendBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  sendBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  sendBtnTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  sendBtnTxtDisabled: {
    color: '#64748B',
  },
});
