import React, { useState } from 'react';
import { View, Text, ScrollView, Alert } from 'react-native';
import { Button, Line, Amount, css } from './NegotiationControls';
import { MarketPlayerHeader } from './ScoutReportView';
import { TeamCrest } from './TeamCrest';
import { getTeamById } from '../engine/divisions';
import { SeasonState } from '../engine/seasonEngine';
import { RosterPlayer, formatMoneyBRL as fmt } from '../engine/marketEngine';
import { PersonalTerms } from '../engine/negotiations';
import { roles, respondPlayer } from '../engine/playerTerms';
import { LoanTerms, LoanRecord, IncomingOffer } from '../engine/transferMarketEngine';
import { contractDate as date, reais, payroll } from '../engine/contracts';
import { commitments } from '../engine/marketLedger';
import { ending, forwarded, holder, wageAdjustment } from '../engine/loanLedger';
import {
  loanDates,
  defaultLoan,
  loanInterest,
  loanCheck,
  loanReply,
  loanPurpose,
  loanSalary,
  loanPurchase,
  closeLoanDeal,
  earlyReturn,
  returnTerms,
  usage,
  expected,
  listLoan,
  targets,
} from '../engine/loans';
const kinds = { simple: 'Simples', option: 'Opção de compra', mandatory: 'Compra obrigatória' };
type Shared = { season: SeasonState; onUpdate: (next: SeasonState) => void };
type Props = Shared & {
  player: RosterPlayer;
  from: string;
  to: string;
  offer?: IncomingOffer;
  listing?: boolean;
  purchase?: LoanRecord;
  onClose: () => void;
  back?: () => void;
  selectOffer?: (id: string) => void;
  reject?: () => void;
};
const club = (id: string) => getTeamById(id).name;
export function LoanNegotiation({
  season: s,
  player: p,
  from,
  to,
  offer,
  listing,
  purchase,
  onClose,
  back,
  reject,
  selectOffer,
  onUpdate,
}: Props) {
  const out = from === s.userTeamId;
  const other = out ? to : from;

  const dates = loanDates(s, p, from);
  const [t, set] = useState<LoanTerms>(() => purchase?.terms ?? offer?.loanTerms ?? defaultLoan(s, p, from));
  const edit = (v: Partial<LoanTerms>) => set({ ...t, ...v });
  const [stage, go] = useState<'club' | 'player' | 'confirm'>(purchase ? 'player' : 'club');
  const [clubPatience, setClubPatience] = useState(100);
  const [playerPatience, setPlayerPatience] = useState(100);
  const patience = stage === 'club' ? clubPatience : playerPatience;
  const change = stage === 'club' ? setClubPatience : setPlayerPatience;
  const [reply, say] = useState('');
  const [counter, ask] = useState<LoanTerms>();
  const info = loanInterest(s, p, from, to, t);
  const [terms, personal] = useState<PersonalTerms>(info.info.terms);
  const adjust = (v: Partial<PersonalTerms>) => personal({ ...terms, ...v });
  const signing = !!purchase || t.kind === 'mandatory';
  const salary = loanSalary(s, p, from, t.share);
  const funds = commitments(s);
  const room =
    s.wages.limits[s.userTeamId] - payroll(s.clubRosters[s.userTeamId]) - wageAdjustment(s) - funds.wages;
  const base = offer ? { ...s, incomingOffers: s.incomingOffers.filter((o) => o.id !== offer.id) } : s;
  const fee = purchase?.buyOptionFee ?? t.price;
  const progress = stage === 'club' ? 1 : stage === 'player' ? 2 : 3;
  function submit() {
    if (listing) {
      if (!dates.includes(t.end))
        return say('O contrato termina antes da devolução. Renove o vínculo primeiro.');
      const next = listLoan(s, p.id, t);
      if (next === s) return say('Não foi possível listar este jogador.');
      onUpdate(next);
      onClose();
      return;
    }
    if (stage === 'club') {
      const deal = loanReply(base, p, from, to, t);
      if (!deal.accepted && t !== offer?.loanTerms) {
        const left = Math.max(0, patience - 25);
        change(left);
        ask(left ? deal.counter : undefined);
        return say(left ? 'O clube fez uma contraproposta.' : 'O clube encerrou a conversa.');
      }
      const future = out ? { ...terms, salary: Math.ceil(info.info.terms.salary * 1.14) } : terms;
      const error = loanCheck(base, p, from, to, t, future);
      if (error) return say(error);
      personal(future);
      ask(undefined);
      go('player');
      say('Os clubes chegaram a um acordo.');
      return;
    }
    if (stage === 'player') {
      if (!purchase && !info.accept) {
        change(Math.max(0, patience - 30));
        return say(
          t.role === 'Essencial' || out
            ? 'O atleta recusou a mudança.'
            : 'O atleta quer mais minutos. Reveja o papel no elenco.',
        );
      }
      if (signing) {
        const result = respondPlayer(info.info, terms, patience);
        if (!result.accepted) {
          if (out) return say('O destino não chegou a um acordo com o atleta. Reveja a modalidade.');
          change(result.patience);
          if (result.counter) personal(result.counter);
          return say(result.message);
        }
      }
      go('confirm');
      say('Jogador de acordo. Confira os termos finais.');
      return;
    }
    const result = purchase
      ? loanPurchase(s, purchase.id, terms)
      : closeLoanDeal(base, p, from, to, t, terms);
    if (result.error) return say(result.error);
    onUpdate(result.season);
    onClose();
  }
  const roleButtons = (role: LoanTerms['role'], select: (r: LoanTerms['role']) => void) => (
    <View style={css.row}>
      {roles.map((r) => (
        <Button key={r} title={r} active={r === role} action={() => select(r)} />
      ))}
    </View>
  );
  const summary = (q: LoanTerms) => (
    <>
      <Line label="Devolução" value={date(q.end)} />
      <Line label="Taxa" value={fmt(q.fee)} />
      <Line label={'Salário no destino'} value={q.share + '% · ' + reais(loanSalary(s, p, from, q.share))} />
      <Line label={q.role} value={targets[q.role] + '% dos minutos'} />
      <Line label="Contra o cedente" value={q.preventParent ? 'Impedido' : 'Liberado'} />
      <Line label={kinds[q.kind]} value={q.kind === 'simple' ? '—' : fmt(q.price)} accent />
    </>
  );
  return (
    <View style={css.root}>
      <MarketPlayerHeader
        title={listing ? 'Listar jogador' : purchase ? 'Exercer opção' : 'Empréstimo'}
        room={room}
        available={funds.available}
        onClose={onClose}
        backLabel={listing ? 'Elenco' : 'Mercado'}
      />
      <View style={css.identity}>
        <TeamCrest team={getTeamById(other)} size={30} />
        <View style={css.grow}>
          <Text numberOfLines={1} style={css.name}>
            {p.name}
          </Text>
          <Text style={css.label}>
            {p.position} · {p.age} anos · {club(other)}
          </Text>
        </View>
        {!listing &&
          (purchase ? ['Jogador', 'Revisão'] : ['Clube', 'Jogador', 'Revisão']).map((label, i) => (
            <Text key={label} style={[css.step, i + (purchase ? 2 : 1) === progress && css.current]}>
              {label}
            </Text>
          ))}
      </View>
      <View style={css.columns}>
        <ScrollView key={stage} style={css.left} contentContainerStyle={css.pad}>
          {stage === 'club' ? (
            <>
              {back && (
                <View style={css.row}>
                  <Button title="Compra" active={false} action={back} />
                  <Button title="Empréstimo" active action={() => {}} />
                </View>
              )}
              <Text style={css.kicker}>{listing ? 'PRAZO MÁXIMO' : 'FIM DO EMPRÉSTIMO'}</Text>
              <View style={css.row}>
                {dates.map((d) => (
                  <Button key={d} title={date(d)} active={t.end === d} action={() => edit({ end: d })} />
                ))}
              </View>
              {!dates.length && (
                <Text style={css.red}>O vínculo termina antes do primeiro prazo disponível.</Text>
              )}
              <View style={css.row}>
                {(Object.keys(kinds) as LoanTerms['kind'][]).map((k) => (
                  <Button key={k} title={kinds[k]} active={k === t.kind} action={() => edit({ kind: k })} />
                ))}
              </View>
              <Amount
                label={listing ? 'Taxa mínima' : 'Taxa'}
                value={t.fee}
                step={0.1}
                change={(fee) => edit({ fee })}
              />
              {t.kind !== 'simple' && (
                <Amount
                  label="Preço fixado"
                  value={t.price}
                  step={0.5}
                  min={0.1}
                  change={(price) => edit({ price })}
                />
              )}
              <Amount
                label={'Salário no destino'}
                value={t.share}
                step={10}
                format={(n) => n + '%'}
                change={(share) => edit({ share: Math.min(100, share) })}
              />
              <Text style={css.kicker}>{listing ? 'PAPEL MÍNIMO' : 'PAPEL PROMETIDO'}</Text>
              {roleButtons(t.role, (role) => edit({ role }))}
              <Button
                title={t.preventParent ? 'Impedido contra o cedente' : 'Pode enfrentar o cedente'}
                active={!!t.preventParent}
                action={() => edit({ preventParent: !t.preventParent })}
              />
            </>
          ) : (
            <>
              {!purchase && summary(t)}
              {signing && (
                <>
                  <Text style={css.kicker}>CONTRATO DEFINITIVO · {fmt(fee)}</Text>
                  {stage === 'player' && !out ? (
                    <>
                      <Amount
                        label="Salário"
                        value={terms.salary}
                        step={Math.max(1000, Math.round(info.info.terms.salary / 20000) * 1000)}
                        min={1000}
                        format={reais}
                        change={(salary) => adjust({ salary })}
                      />
                      <Amount
                        label="Luvas"
                        value={terms.bonus}
                        step={10000}
                        format={reais}
                        change={(bonus) => adjust({ bonus })}
                      />
                      <Amount
                        label="Multa"
                        value={terms.clause}
                        step={0.5}
                        min={0.1}
                        change={(clause) => adjust({ clause })}
                      />
                      <Amount
                        label="Anos"
                        value={terms.years}
                        step={1}
                        min={1}
                        format={String}
                        change={(years) => adjust({ years: Math.min(5, years) })}
                      />
                      {roleButtons(terms.role, (role) => adjust({ role }))}
                    </>
                  ) : (
                    <>
                      <Line label={terms.role} value={terms.years + ' ano(s)'} />
                      <Line label="Salário" value={reais(terms.salary)} />
                      <Line label="Luvas" value={reais(terms.bonus)} />
                      <Line label="Multa" value={fmt(terms.clause)} />
                    </>
                  )}
                </>
              )}
            </>
          )}
        </ScrollView>
        <ScrollView style={css.rightPanel} contentContainerStyle={css.pad}>
          {offer &&
            stage === 'club' &&
            s.incomingOffers
              .filter((o) => o.playerId === p.id && o.loanTerms && o.id !== offer.id)
              .map((o) => (
                <Button
                  key={o.id}
                  title={o.fromClubName + ' · ' + o.loanTerms!.share + '% · ' + fmt(o.amount)}
                  action={() => selectOffer?.(o.id)}
                />
              ))}
          {counter ? (
            <>
              <Text style={css.kicker}>CONTRAPROPOSTA</Text>
              {summary(counter)}
              <Button
                title="Usar contraproposta"
                action={() => {
                  set(counter);
                  ask(undefined);
                  say('Termos carregados. Envie para prosseguir.');
                }}
              />
            </>
          ) : (
            <>
              <Text style={css.kicker}>
                {listing
                  ? 'CONDIÇÕES DA LISTA'
                  : stage === 'club'
                    ? loanPurpose(p).toUpperCase()
                    : 'POSIÇÃO DO JOGADOR'}
              </Text>
              {!listing && !purchase && (
                <Line
                  label="Interesse"
                  value={info.accept ? 'Disposto' : 'Resistente'}
                  accent={info.accept}
                  negative={!info.accept}
                />
              )}
              {!purchase && (
                <>
                  <Line label="Meta" value={targets[t.role] + '% dos minutos'} />
                  <Line label="Salário atual" value={reais(p.contract?.monthly ?? 0)} />
                  <Line label="Destino / mês" value={reais(salary)} accent />
                  <Line label="Cedente / mês" value={reais(loanSalary(s, p, from, 100) - salary)} />
                </>
              )}
              {offer?.expiresOn && stage === 'club' && (
                <Line label="Proposta até" value={date(offer.expiresOn)} />
              )}
              {signing && stage !== 'club' && (
                <Line label="Salário esperado" value={reais(info.info.terms.salary)} />
              )}
              {signing && !out && <Line label="Compra e luvas" value={fmt(fee + terms.bonus / 1e6)} />}
              {!purchase && (
                <Text style={css.label}>
                  {listing
                    ? 'Seu clube receberá propostas de acordo com esses critérios.'
                    : t.kind === 'mandatory'
                      ? 'A compra é automática no vencimento. O valor e as luvas ficam reservados.'
                      : t.kind === 'option'
                        ? 'O preço fica fixo. O contrato será negociado ao exercer a opção.'
                        : 'O jogador retorna no fim do prazo.'}
                </Text>
              )}
            </>
          )}
        </ScrollView>
      </View>
      <View style={css.footer}>
        {reject && (
          <Button
            title="Recusar"
            action={() => {
              reject();
              onClose();
            }}
          />
        )}
        {stage !== 'club' && (!purchase || stage === 'confirm') && (
          <Button
            title="Rever"
            action={() => {
              go(stage === 'confirm' ? 'player' : 'club');
              say('');
            }}
          />
        )}
        <View style={css.grow}>
          <Text style={[css.reply, reply ? css.gold : css.mint]}>
            {reply ||
              (listing
                ? 'A lista fica visível aos clubes.'
                : stage === 'club'
                  ? 'Apresente sua proposta.'
                  : 'Aguardando resposta.')}
          </Text>
          {!listing && stage !== 'confirm' && <Text style={css.label}>Paciência · {patience}%</Text>}
        </View>
        <Button
          title={
            listing
              ? 'Listar'
              : stage === 'confirm'
                ? 'Confirmar'
                : stage === 'player'
                  ? 'Ouvir jogador'
                  : 'Enviar proposta'
          }
          primary
          disabled={!clubPatience || !playerPatience || (!purchase && !dates.length)}
          action={submit}
        />
      </View>
    </View>
  );
}

export function LoanCenter({
  season: s,
  onUpdate,
  focus,
  select,
}: Shared & { focus?: string; select: (id?: string) => void }) {
  const [request, negotiate] = useState<{ id: string; offer: number; counter?: boolean }>();
  const id = s.userTeamId;
  const list = s.activeLoans.filter((l) => l.toClubId === id || l.fromClubId === id);
  const target = list.find((l) => l.id === focus);
  const p = target && s.clubRosters[id].find((q) => q.id === target.playerId);
  if (target && p)
    return (
      <LoanNegotiation
        season={s}
        onUpdate={onUpdate}
        player={p}
        from={target.fromClubId}
        to={id}
        purchase={target}
        onClose={() => select()}
      />
    );
  const group = (incoming: boolean) => {
    const items = list.filter((l) => (incoming ? l.toClubId === id : l.fromClubId === id));
    return (
      <ScrollView style={css.rightPanel} contentContainerStyle={css.pad}>
        <Text style={css.kicker}>
          {incoming ? 'CHEGADAS  ·  ' + items.length + ' / 6' : 'SAÍDAS  ·  ' + items.length + ' / 8'}
        </Text>
        {!items.length && (
          <Text style={css.label}>
            {incoming
              ? 'Para obter um empréstimo, negocie pelo relatório do atleta.'
              : 'Em Elenco › Contratos, selecione um jogador e liste para empréstimo.'}
          </Text>
        )}
        {items.map((l) => {
          const other = incoming ? l.fromClubId : l.toClubId;
          const at = holder(s, l.playerId) ?? l.toClubId;
          const player = s.clubRosters[at]?.find((q) => q.id === l.playerId);
          const delta = (player?.ovr ?? 0) - (l.startOvr ?? player?.ovr ?? 0);
          const { cost, reason } = returnTerms(s, l);
          const again = forwarded(s, l);
          return (
            <View key={l.id} style={[css.divider, { gap: 5 }]}>
              <View style={css.row}>
                <TeamCrest team={getTeamById(other)} size={27} />
                <View style={css.grow}>
                  <Text style={css.bold}>{l.playerName}</Text>
                  <Text style={css.label}>
                    {club(other)} · {date(ending(l))}
                  </Text>
                </View>
                <Text style={[css.bold, css.mint]}>
                  {player?.ovr} {delta ? (delta > 0 ? '+' : '') + delta : ''}
                </Text>
              </View>
              {again && <Text style={css.gold}>Reemprestado ao {club(at)}</Text>}
              <Line
                label={(l.games ?? 0) + ' jogos · ' + (l.minutes ?? 0) + ' min'}
                value={
                  (l.goals ?? 0) +
                  ' G · ' +
                  (l.assists ?? 0) +
                  ' A · ' +
                  (l.ratingCount ? ((l.ratingSum ?? 0) / l.ratingCount).toFixed(1) : '—')
                }
              />
              <Line
                label={l.terms?.role ?? 'Utilização'}
                value={usage(l) + '% / ' + expected(l) + '%'}
                negative={!!l.warned && usage(l) < expected(l)}
              />
              <View style={css.track}>
                <View
                  style={[
                    css.fill,
                    {
                      width: Math.min(100, usage(l)) + '%',
                      backgroundColor: usage(l) >= expected(l) ? '#5CE1B8' : '#FFD36F',
                    },
                  ]}
                />
              </View>
              <Line
                label={'Taxa ' + fmt(l.terms?.fee ?? 0)}
                value={
                  (l.terms?.share ?? 100) + '% · ' + reais(l.paidByBorrower ?? player?.contract?.monthly ?? 0)
                }
              />
              {again && incoming && l.buyOptionFee && (
                <Text style={css.label}>Recupere o atleta antes de exercer a opção.</Text>
              )}
              {l.terms?.preventParent && <Text style={css.label}>Não enfrenta o cedente</Text>}
              {l.terms?.kind === 'mandatory' && (
                <Line label="Compra obrigatória" value={fmt(l.terms.price)} />
              )}
              {request && request.id === l.id && (
                <>
                  <Text style={css.kicker}>RETORNO ANTECIPADO</Text>
                  {again && <Text style={css.gold}>A cessão seguinte também será encerrada.</Text>}
                  {cost > 0 ? (
                    <Amount
                      label="Compensação"
                      value={request.offer}
                      step={10000}
                      format={reais}
                      change={(offer) => negotiate({ ...request, offer })}
                    />
                  ) : (
                    <Text style={css.mint}>Retorno sem custo.</Text>
                  )}
                  {request.counter && (
                    <Text style={css.gold}>
                      O clube pede {reais(Math.round(cost * 1e6))} para liberar o retorno.
                    </Text>
                  )}
                  <View style={css.row}>
                    <Button title="Cancelar" action={() => negotiate(undefined)} />
                    <Button
                      title={request.offer < Math.round(cost * 1e6) ? 'Propor' : 'Confirmar retorno'}
                      primary
                      action={() => {
                        if (request.offer < Math.round(cost * 1e6))
                          return negotiate({ ...request, counter: true, offer: Math.round(cost * 1e6) });
                        const next = earlyReturn(s, l.id, request.offer / 1e6);
                        if (next === s)
                          return Alert.alert('Não foi possível concluir', 'Verifique o saldo disponível.');
                        negotiate(undefined);
                        onUpdate(next);
                      }}
                    />
                  </View>
                </>
              )}
              {!!l.buyOptionFee && <Line label="Opção" value={fmt(l.buyOptionFee)} />}
              <View style={css.row}>
                {incoming && !!l.buyOptionFee && !again && (
                  <Button primary title="Exercer opção" action={() => select(l.id)} />
                )}
                {request?.id !== l.id && l.terms?.kind !== 'mandatory' && (
                  <Button
                    title={incoming ? 'Devolver' : 'Pedir retorno'}
                    action={() =>
                      reason ? Alert.alert(l.playerName, reason) : negotiate({ id: l.id, offer: 0 })
                    }
                  />
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
    );
  };
  return (
    <View style={css.columns}>
      {group(true)}
      {group(false)}
    </View>
  );
}
