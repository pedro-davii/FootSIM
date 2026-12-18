import { exchangeEligible, exchangeValue } from '../engine/exchanges';
import { wageAdjustment } from '../engine/loanLedger';
import { TeamCrest } from './TeamCrest';
import { getTeamById } from '../engine/divisions';
import { ScoutReportView, MarketPlayerHeader } from './ScoutReportView';
import { commitments } from '../engine/marketLedger';
import { abandon, competitionLabel } from './ProposalLog';
import { toggleInterest } from '../engine/scouting';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { contractDate, payroll, reais } from '../engine/contracts';
import { formatMoneyBRL as millions, RosterPlayer } from '../engine/marketEngine';
import {
  Bid,
  ClubTerms,
  currentTalk,
  negotiationProfile,
  payment,
  PersonalTerms,
  roles,
  submitBid,
} from '../engine/negotiations';
import { SeasonState } from '../engine/seasonEngine';
import { computeReleaseClause, getTransferWindowStatus } from '../engine/transferMarketEngine';

import { Button, Amount, Line, css } from './NegotiationControls';
import { LoanNegotiation } from './LoanView';
export { Button, Amount, Line, css } from './NegotiationControls';
interface Props {
  season: SeasonState;
  player: RosterPlayer;
  seller: string;
  clubName: string;
  onUpdate: (next: SeasonState) => void;
  onClose: () => void;
}
export function NegotiationView({ season: s, player: p, seller, clubName, onUpdate, onClose }: Props) {
  const info = negotiationProfile(s, p, seller);
  const talk = currentTalk(s, p, seller);
  const { terms: want, value, free } = info;
  const clause = computeReleaseClause(p);
  const [baseOffer, setBaseOffer] = useState<number>();
  const [picking, setPicking] = useState(false);
  const [rent, setRent] = useState(false);
  const [direct, setDirect] = useState(false);
  const started = !!talk || direct;
  const waiting = talk?.stage === 'waiting';
  const confirming = talk?.stage === 'confirm';
  const unavailable = talk?.unable || (talk?.stage === 'closed' && !!talk.club);
  const [draft, setDraft] = useState<ClubTerms>(
    () =>
      talk?.clubCounter ?? {
        mode: info.clauseOnly ? 'clause' : 'buy',
        fee: info.clauseOnly ? clause : value,
        installments: 1,
        sellOn: 0,
      },
  );
  const [proposal, setPersonal] = useState<PersonalTerms>(talk?.counter ?? want);
  const personal = talk?.personal ?? proposal;
  const edit = (part: Partial<PersonalTerms>) => setPersonal({ ...personal, ...part });
  const update = (part: Partial<ClubTerms>) => setDraft({ ...draft, ...part });
  const playerStage = free || (!!talk?.club && talk.club.mode !== 'loan');
  const closed = talk?.stage === 'closed';
  const blocked = closed && (playerStage || draft.mode !== 'clause');
  const terms = talk?.club ?? draft;
  const loan = terms.mode === 'loan';
  const open = free || getTransferWindowStatus(s.currentRound, s.year, s.currentDateIso, s.leagueName).isOpen;
  const funds = commitments(s, p.id);
  const payrollRoom = s.wages.limits[s.userTeamId] - wageAdjustment(s) - payroll(s.clubRosters[s.userTeamId]);
  const room = payrollRoom - funds.wages;
  const outgoing = s.clubRosters[s.userTeamId].filter((q) => terms.exchangeIds?.includes(q.id));
  const relief = outgoing.reduce((a, q) => a + (q.contract?.monthly ?? 0), 0);
  const quote = (q: RosterPlayer) =>
    terms.exchanges?.find((x) => x.id === q.id)?.credit ?? exchangeValue(s, p, seller, q);
  const trade = outgoing.reduce((a, q) => a + quote(q), 0);
  const toggle = (q: RosterPlayer) => {
    const ids = draft.exchangeIds ?? [];
    const remove = ids.includes(q.id);
    const base = baseOffer ?? draft.fee + trade;
    const fee = Math.max(0, Math.round((base - trade + (remove ? 1 : -1) * quote(q)) * 10) / 10);
    setBaseOffer(base);
    update({
      fee,
      exchangeIds: remove ? ids.filter((x) => x !== q.id) : [...ids, q.id],
      exchanges: undefined,
    });
  };
  const fee = free ? 0 : terms.fee;
  const entry = free ? 0 : payment(terms).now;
  const cost = entry + (playerStage ? personal.bonus / 1e6 : 0);
  const salary = loan ? (p.contract?.monthly ?? want.salary) : personal.salary;
  const report = s.scoutReports[p.id];
  const interest =
    info.interest >= 75
      ? 'Muito alto'
      : info.interest >= 55
        ? 'Alto'
        : info.interest >= 35
          ? 'Moderado'
          : 'Baixo';
  const send = (bid: Bid) => {
    setPicking(false);
    const result = submitBid(s, p.id, seller, bid);
    if (result.error) return Alert.alert('Proposta', result.error);
    onUpdate(result.season);
    if (result.lost) {
      onClose();
      Alert.alert('Negociação encerrada', result.season.proposalHistory?.[0]?.result);
    } else if (result.done) {
      onClose();
      Alert.alert('Negócio fechado', p.name + (loan ? ' chega por empréstimo.' : ' assinou com o clube.'));
    }
  };
  const mode = (m: ClubTerms['mode']) =>
    setDraft({
      mode: m,
      fee: m === 'clause' ? clause : m === 'loan' ? Math.max(0.5, Math.round(value * 1.6) / 10) : value,
      installments: 1,
      sellOn: 0,
      buyOptionFee: m === 'loan' ? Math.round(value * 11) / 10 : undefined,
    });
  if (!started) {
    return (
      <ScoutReportView
        player={p}
        seller={seller}
        report={report}
        profile={info.profile}
        value={value}
        clause={clause}
        available={funds.available}
        room={room}
        competition={s.competitions?.[p.id] ? competitionLabel(s, p.id) : undefined}
        starred={!!s.interestIds?.includes(p.id)}
        onStar={() => onUpdate(toggleInterest(s, p.id))}
        onClose={onClose}
        onStart={() => setDirect(true)}
      />
    );
  }

  if (rent)
    return (
      <LoanNegotiation
        season={s}
        player={p}
        from={seller}
        to={s.userTeamId}
        onUpdate={onUpdate}
        onClose={onClose}
        back={() => setRent(false)}
      />
    );
  const title = waiting
    ? 'Aguardando'
    : unavailable
      ? 'Encerrada'
      : confirming
        ? 'Revisão'
        : playerStage
          ? 'Contrato'
          : 'Proposta';
  const showTerms = !waiting && !unavailable;
  const hasWage = playerStage || loan;
  const cashLeft = Math.round((funds.available - cost) * 1e6);
  const wageLeft = room + relief - salary;
  const patience = talk?.patience ?? 100;
  const tone = patience <= 30 ? css.red : patience <= 60 ? css.gold : css.mint;
  const counter = talk?.counter;
  const clubCounter = talk?.clubCounter;
  const race = s.competitions?.[p.id];
  const deadline = talk?.until ?? race?.until;
  const steps = [...(free ? [] : ['Clube']), ...(loan ? [] : ['Jogador']), 'Assinatura'];
  const current = confirming ? 'Assinatura' : playerStage ? 'Jogador' : 'Clube';
  const request = counter ?? want;
  const period = (n: number) => n + (n === 1 ? ' ano' : ' anos');
  const activeFunds = commitments(s);
  return (
    <View style={css.root}>
      <MarketPlayerHeader
        title={title}
        room={payrollRoom - activeFunds.wages}
        available={activeFunds.available}
        starred={!!s.interestIds?.includes(p.id)}
        onStar={() => onUpdate(toggleInterest(s, p.id))}
        onClose={onClose}
      />
      <View style={css.identity}>
        {!free && <TeamCrest team={getTeamById(seller)} size={30} />}
        <View style={css.grow}>
          <Text style={css.name} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={css.label} numberOfLines={1}>
            {clubName} · {p.position} · {p.age} anos · OVR {p.ovr}
          </Text>
        </View>
        {steps.map((step, i) => (
          <React.Fragment key={step}>
            {i > 0 && <Text style={css.label}>›</Text>}
            <Text style={[css.step, step === current && css.current]}>{step}</Text>
          </React.Fragment>
        ))}
      </View>
      <View style={css.columns}>
        <ScrollView key={title} style={css.left} contentContainerStyle={css.pad}>
          {picking ? (
            <View style={css.stack}>
              <Text style={css.kicker}>SUA PROPOSTA</Text>
              <Line label="Em dinheiro" value={millions(fee)} />
              {outgoing.map((q) => (
                <Line key={q.id} label={q.name} value={millions(quote(q))} />
              ))}
              <Line label="Total estimado" value={millions(fee + trade)} accent />
              <Line label="Salários liberados" value={reais(relief)} />
              <Text style={css.label}>
                Apenas jogadores próprios, sem bloqueio ou proposta em aberto. Toque novamente para retirar da
                troca.
              </Text>
            </View>
          ) : waiting || unavailable ? (
            <View style={css.stack}>
              <Text style={css.name}>{waiting ? 'Proposta enviada' : 'Negociação encerrada'}</Text>
              <Text style={css.bold}>{talk?.message}</Text>
              {waiting && talk?.pending && <Line label="Valor enviado" value={millions(talk.pending.fee)} />}
            </View>
          ) : confirming ? (
            <View style={css.stack}>
              <Text style={css.kicker}>
                {loan ? 'EMPRÉSTIMO ATÉ O FIM DA TEMPORADA' : 'CONTRATO DEFINITIVO'}
              </Text>
              <Line label="Salário mensal" value={reais(salary)} accent />
              {loan ? (
                <Line
                  label="Opção de compra"
                  value={terms.buyOptionFee ? millions(terms.buyOptionFee) : 'Sem opção'}
                />
              ) : (
                <>
                  <Line label="Duração" value={period(personal.years)} />
                  <Line label="Papel" value={personal.role} />
                  <Line label="Luvas" value={reais(personal.bonus)} />
                  <Line label="Multa" value={millions(personal.clause)} />
                </>
              )}
            </View>
          ) : playerStage ? (
            <View style={css.stack}>
              <Amount
                label="Salário mensal"
                value={personal.salary}
                step={Math.max(1000, Math.round(want.salary / 20000) * 1000)}
                min={1000}
                format={reais}
                change={(salary) => edit({ salary })}
              />
              <Amount
                label="Luvas"
                value={personal.bonus}
                step={Math.ceil(want.salary / 4)}
                format={reais}
                change={(bonus) => edit({ bonus })}
              />
              <Amount
                label="Multa"
                value={personal.clause}
                step={Math.max(0.1, Math.round(value) / 10)}
                min={0.1}
                change={(clause) => edit({ clause })}
              />
              <Text style={css.kicker}>DURAÇÃO</Text>
              <View style={css.row}>
                {[1, 2, 3, 4, 5].map((years) => (
                  <Button
                    key={years}
                    title={period(years)}
                    active={personal.years === years}
                    action={() => edit({ years })}
                  />
                ))}
              </View>
              <Text style={css.kicker}>PAPEL NO ELENCO</Text>
              <View style={css.row}>
                {roles.map((role) => (
                  <Button
                    key={role}
                    title={role}
                    active={personal.role === role}
                    action={() => edit({ role })}
                  />
                ))}
              </View>
              <Text style={css.label}>O papel prometido influencia a satisfação com o tempo de jogo.</Text>
            </View>
          ) : (
            <View style={css.stack}>
              <View style={css.row}>
                {(['buy', 'loan', 'clause'] as const).map((m) => (
                  <Button
                    key={m}
                    title={m === 'buy' ? 'Compra' : m === 'loan' ? 'Empréstimo' : 'Multa'}
                    active={draft.mode === m}
                    action={() => {
                      setBaseOffer(undefined);
                      setPicking(false);
                      if (m === 'loan') setRent(true);
                      else if (draft.mode !== m) mode(m);
                    }}
                    disabled={m !== 'clause' && (closed || info.clauseOnly)}
                  />
                ))}
              </View>
              {draft.mode === 'clause' ? (
                <>
                  <Line label="Multa à vista" value={millions(clause)} accent />
                  <Text style={css.label}>
                    O pagamento da multa libera a negociação com o jogador. Ele ainda precisa aceitar o
                    contrato.
                  </Text>
                </>
              ) : (
                <>
                  {!loan && (
                    <Button
                      title={
                        picking
                          ? 'Concluir seleção'
                          : outgoing.length
                            ? 'Editar troca · ' + outgoing.map((q) => q.name).join(' + ')
                            : '+ Incluir jogadores'
                      }
                      active={picking}
                      action={() => {
                        setBaseOffer(draft.fee + trade);
                        setPicking(true);
                      }}
                    />
                  )}
                  <Amount
                    label={loan ? 'Taxa' : 'Dinheiro'}
                    value={draft.fee}
                    min={outgoing.length ? 0 : 0.1}
                    step={loan ? 0.1 : Math.max(0.1, Math.round(value * 0.5) / 10)}
                    change={(fee) => update({ fee })}
                  />
                  <View style={css.row}>
                    {[85, 95, 100, 110, 120].map((n) => {
                      const amount = Math.max(
                        outgoing.length ? 0 : 0.1,
                        Math.round((value * (loan ? 0.16 : 1) * n) / 10 - trade * 10) / 10,
                      );
                      return (
                        <Button
                          key={n}
                          title={n === 100 ? 'Base' : (n > 100 ? '+' : '') + (n - 100) + '%'}
                          active={draft.fee === amount}
                          action={() => update({ fee: amount })}
                        />
                      );
                    })}
                  </View>
                  {loan ? (
                    <>
                      <Text style={css.label}>
                        Até o fim da temporada · salário integral de {reais(salary)}/mês
                      </Text>
                      <Button
                        title={
                          draft.buyOptionFee
                            ? 'Opção de compra · ' + millions(draft.buyOptionFee)
                            : 'Sem opção de compra'
                        }
                        active={!!draft.buyOptionFee}
                        action={() =>
                          update({
                            buyOptionFee: draft.buyOptionFee ? undefined : Math.round(value * 11) / 10,
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <Text style={css.kicker}>PAGAMENTO</Text>
                      <View style={css.row}>
                        {([1, 2, 3] as const).map((installments) => (
                          <Button
                            key={installments}
                            title={installments === 1 ? 'À vista' : installments + ' parcelas'}
                            active={draft.installments === installments}
                            action={() => update({ installments })}
                          />
                        ))}
                      </View>
                      <Text style={css.kicker}>REPASSE NA PRÓXIMA VENDA</Text>
                      <View style={css.row}>
                        {[0, 5, 10, 15, 20, 25, 30].map((sellOn) => (
                          <Button
                            key={sellOn}
                            title={sellOn + '%'}
                            active={draft.sellOn === sellOn}
                            action={() => update({ sellOn })}
                          />
                        ))}
                      </View>
                    </>
                  )}
                </>
              )}
            </View>
          )}
        </ScrollView>
        <ScrollView
          key={String(picking) + title + '-' + patience + '-' + talk?.message}
          style={css.rightPanel}
          contentContainerStyle={css.pad}
        >
          {picking ? (
            <>
              <Text style={css.kicker}>SEU ELENCO · {outgoing.length}/2</Text>
              <Text style={css.label}>
                O valor estimado pelo outro clube reduz a oferta em dinheiro. Cada jogador precisa aceitar a
                mudança.
              </Text>
              {s.clubRosters[s.userTeamId]
                .filter((q) => exchangeEligible(s, q))
                .map((q) => {
                  const selected = outgoing.includes(q);
                  return (
                    <Pressable
                      key={q.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      disabled={!selected && outgoing.length >= 2}
                      style={[css.line, { paddingVertical: 6 }, css.divider]}
                      onPress={() => toggle(q)}
                    >
                      <View style={css.grow}>
                        <Text style={[css.bold, selected && css.mint]} numberOfLines={1}>
                          {selected ? '✓ ' : ''}
                          {q.name}
                        </Text>
                        <Text style={css.label}>
                          {q.position} · {q.ovr} OVR · {q.age} anos
                        </Text>
                      </View>
                      <Text style={css.bold}>{millions(quote(q))}</Text>
                    </Pressable>
                  );
                })}
            </>
          ) : (
            <>
              {!!outgoing.length && (
                <>
                  <Text style={css.kicker}>JOGADORES NA TROCA</Text>
                  {outgoing.map((q) => (
                    <Line key={q.id} label={q.name} value={millions(quote(q))} />
                  ))}
                  <Line label="Proposta total" value={millions(fee + trade)} accent />
                  <Line label="Salários liberados" value={reais(relief)} />
                </>
              )}
              {showTerms && !confirming && !closed && (
                <>
                  <View style={css.line}>
                    <Text style={css.kicker}>
                      {counter || clubCounter ? 'CONTRAPROPOSTA' : playerStage ? 'EMPRESÁRIO' : 'CLUBE'}
                    </Text>
                    <Text style={[css.bold, tone]}>Paciência {patience}%</Text>
                  </View>
                  <View style={css.track}>
                    <View style={[css.fill, { width: `${patience}%`, backgroundColor: tone.color }]} />
                  </View>
                </>
              )}
              {showTerms && talk && (
                <Text style={[css.reply, confirming ? css.mint : closed ? css.red : css.gold]}>
                  {talk.message}
                </Text>
              )}
              {clubCounter && !playerStage && (
                <>
                  <Text style={css.bold}>
                    {clubCounter.mode === 'loan' ? 'Empréstimo' : 'Compra'} · {millions(clubCounter.fee)} ·{' '}
                    {clubCounter.installments === 1 ? 'à vista' : clubCounter.installments + ' parcelas'} ·{' '}
                    {clubCounter.sellOn}% de repasse
                    {clubCounter.exchanges?.length
                      ? ' + ' + clubCounter.exchanges.map((q) => q.name).join(' e ')
                      : ''}
                  </Text>
                  {clubCounter.buyOptionFee != null && (
                    <Line label="Opção de compra" value={millions(clubCounter.buyOptionFee)} />
                  )}
                  <Button
                    title="Aceitar contraproposta"
                    action={() => send({ stage: 'club', terms: clubCounter })}
                  />
                </>
              )}
              {playerStage && !confirming && !closed && showTerms && (
                <>
                  <Text style={css.label}>
                    {info.profile} · Interesse {interest.toLowerCase()}
                  </Text>
                  <Line label="Salário pedido" value={reais(request.salary)} />
                  <Line label="Luvas" value={reais(request.bonus)} />
                  <Line label="Multa" value={millions(request.clause)} />
                  <Text style={css.bold}>
                    {request.role} · {period(request.years)}
                  </Text>
                  <Button
                    title={counter ? 'Usar contraproposta' : 'Usar termos pedidos'}
                    action={() => setPersonal(request)}
                  />
                </>
              )}
              {!playerStage && !confirming && (
                <>
                  <Line label="Valor de mercado" value={millions(value)} />
                  <Line label="Multa" value={millions(clause)} />
                </>
              )}
              {(talk || race) && !closed && (
                <Text style={[css.label, !!race && css.gold]}>{competitionLabel(s, p.id)}</Text>
              )}
              {showTerms && (
                <>
                  <Text style={[css.kicker, css.divider]}>IMPACTO FINANCEIRO</Text>
                  {!free && <Line label={loan ? 'Taxa' : 'Transferência'} value={millions(fee)} />}
                  {terms.installments > 1 && (
                    <Line
                      label="Parcelas futuras"
                      value={terms.installments - 1 + ' × ' + reais(payment(terms).later * 1e6)}
                    />
                  )}
                  {!!terms.sellOn && <Line label="Repasse futuro" value={terms.sellOn + '%'} />}
                  <Line label={playerStage ? 'Entrada + luvas' : 'Na assinatura'} value={reais(cost * 1e6)} />
                  <Line label="Caixa após acordo" value={reais(cashLeft)} accent negative={cashLeft < 0} />
                  {hasWage && (
                    <Line
                      label="Folha livre após acordo"
                      value={reais(wageLeft)}
                      accent
                      negative={wageLeft < 0}
                    />
                  )}
                  {playerStage && (
                    <Line
                      label="Total com salários"
                      value={millions(fee + (personal.bonus + salary * personal.years * 12) / 1e6)}
                    />
                  )}
                </>
              )}
            </>
          )}
        </ScrollView>
      </View>
      <View style={css.footer}>
        {talk && !closed && (
          <Pressable
            accessibilityRole="button"
            style={css.cancel}
            onPress={() =>
              abandon(s, p.id, (next) => {
                onUpdate(next);
                onClose();
              })
            }
          >
            <Text style={[css.bold, css.red]}>Desistir</Text>
          </Pressable>
        )}
        <View style={css.grow}>
          {deadline && (
            <Text style={css.label}>
              {waiting ? 'Resposta por e-mail em ' : closed ? 'Pausa até ' : 'Válida até '}
              {contractDate(deadline)}
            </Text>
          )}
          {showTerms && (
            <Text style={[css.bold, (cashLeft < 0 || (hasWage && wageLeft < 0)) && css.red]}>
              {cashLeft < 0
                ? 'Faltam ' + reais(-cashLeft) + ' em caixa'
                : hasWage && wageLeft < 0
                  ? 'Folha excedida em ' + reais(-wageLeft)
                  : 'Na assinatura · ' + reais(cost * 1e6)}
            </Text>
          )}
        </View>
        {picking ? (
          <Button primary title="Concluir seleção" action={() => setPicking(false)} />
        ) : waiting || unavailable ? (
          <Button title="Voltar ao mercado" action={onClose} />
        ) : !open || info.locked ? (
          <Text style={[css.label, css.gold]}>
            {!open ? 'Janela fechada' : 'O clube ficaria sem o elenco mínimo.'}
          </Text>
        ) : confirming ? (
          <Button primary title="Confirmar contratação" action={() => send({ stage: 'confirm' })} />
        ) : (
          <Button
            primary
            disabled={blocked}
            title={
              blocked
                ? 'Escolha a multa'
                : playerStage
                  ? 'Oferecer contrato'
                  : loan
                    ? 'Propor empréstimo'
                    : terms.mode === 'clause'
                      ? 'Acionar multa'
                      : 'Fazer proposta'
            }
            action={() =>
              send(playerStage ? { stage: 'player', terms: personal } : { stage: 'club', terms: draft })
            }
          />
        )}
      </View>
    </View>
  );
}
