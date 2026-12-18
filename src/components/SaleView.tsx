import { credit } from '../engine/exchanges';
import { salaries } from '../engine/aiExchanges';
import { wageAdjustment } from '../engine/loanLedger';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Amount, Line, css } from './NegotiationView';
import { MarketPlayerHeader } from './ScoutReportView';
import { TeamCrest } from './TeamCrest';
import { ContractSignal } from './ContractsView';
import { getTeamById } from '../engine/divisions';
import { contractDate, payroll, reais } from '../engine/contracts';
import { commitments } from '../engine/marketLedger';
import {
  formatMoneyBRL as money,
  getPotentialRange,
  computePlayerMarketValue,
  RosterPlayer,
} from '../engine/marketEngine';
import { proceeds, respondSale, saleInterest, SaleAction, SaleTerms } from '../engine/sales';
import type { IncomingOffer } from '../engine/transferMarketEngine';
import type { SeasonState } from '../engine/seasonEngine';

interface Props {
  season: SeasonState;
  player: RosterPlayer;
  offer: IncomingOffer;
  onSelect: (id: string) => void;
  onClose: () => void;
  onUpdate: (s: SeasonState) => void;
}
export function SaleView({ season: s, offer: o, player: p, onSelect, onClose, onUpdate }: Props) {
  const c = p.contract;
  const offers = s.incomingOffers.filter((q) => q.playerId === p.id && !q.isLoan);
  const [draft, setDraft] = useState<SaleTerms | null>(null);
  const terms = draft ?? { amount: o.amount, installments: o.installments, sellOn: o.sellOn ?? 0 };
  const edit = (part: Partial<SaleTerms>) => setDraft({ ...terms, ...part });
  const included = (o.exchanges ?? []).filter((x) => !draft?.keep || draft.keep.includes(x.id));
  const { share, now, net, later, bonus } = proceeds(p, { ...terms, exchanges: included });
  const relief = (c?.monthly ?? 0) - salaries(included);
  const room =
    s.wages.limits[s.userTeamId] -
    wageAdjustment(s) -
    payroll(s.clubRosters[s.userTeamId]) -
    commitments(s).wages;
  const affordable = room + relief >= 0 && commitments(s).available + now >= 0;

  const value = computePlayerMarketValue(p);
  const pot = getPotentialRange(p);
  const interest = saleInterest(s, p, o.fromClubId);
  const patience = o.patience ?? 100;
  const tone = patience <= 30 ? css.red : patience <= 60 ? css.gold : css.mint;
  const funds = commitments(s);
  const waiting = !!o.decisionOn;
  const locked = offers.some((q) => q.decisionOn);
  const act = (a: SaleAction) => {
    const next = respondSale(s, o.id, a);
    if (next === s) return Alert.alert('Proposta indisponível', 'Confira o prazo e as condições da oferta.');
    setDraft(null);
    onUpdate(next);
    const active = next.incomingOffers.find((q) => q.id === o.id);
    if (!active) {
      onClose();
      const news = next.newsFeed[0];
      if (news && news !== s.newsFeed[0]) Alert.alert(news.title, news.body);
    }
  };
  const confirm = (a: 'accept' | SaleTerms) =>
    Alert.alert(
      typeof a === 'string' ? 'Aceitar a proposta?' : 'Enviar contraproposta?',
      (included.length
        ? 'Seu clube recebe ' +
          included.map((x) => x.name).join(' e ') +
          '. Luvas de ' +
          reais(bonus * 1e6) +
          ' já descontadas. '
        : '') +
        'Líquido de ' +
        reais(net * 1e6) +
        ' com ' +
        reais(now * 1e6) +
        ' na assinatura. ' +
        (terms.installments > 1
          ? terms.installments - 1 + ' parcela(s) de ' + reais(later * 1e6) + '. '
          : '') +
        'Se houver acordo entre os clubes, o jogador decide se aceita o contrato.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Confirmar', onPress: () => act(a) },
      ],
    );
  const reject = (block: boolean) =>
    Alert.alert(
      block ? 'Bloquear propostas por ' + p.name + '?' : 'Recusar a proposta?',
      (block ? 'As propostas em aberto serão recusadas. A multa ainda pode ser acionada. ' : '') +
        (interest.level >= 3 ? 'O jogador pode ficar insatisfeito.' : 'O comprador será avisado.'),
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: block ? 'Bloquear' : 'Recusar',
          style: 'destructive',
          onPress: () => act(block ? 'block' : 'reject'),
        },
      ],
    );
  return (
    <View style={css.root}>
      <MarketPlayerHeader
        title={draft ? 'Contraoferta' : 'Venda'}
        available={funds.available}
        room={room}
        accessory={!locked && !draft && <Button title="Bloquear propostas" action={() => reject(true)} />}
        onClose={onClose}
      />
      <View style={css.identity}>
        <TeamCrest team={getTeamById(s.userTeamId)} size={30} />
        <View style={css.grow}>
          <Text numberOfLines={1} style={css.name}>
            {p.name}
          </Text>
          <Text style={css.label}>
            {p.position} · {p.age} anos · OVR {p.ovr} · {c?.role}
          </Text>
        </View>
        <Text style={css.label}>Satisfação</Text>
        {c && <ContractSignal kind="happiness" value={c.happiness} />}
        <Text style={[css.step, css.current]}>{waiting ? 'Contrato' : 'Proposta'}</Text>
      </View>
      {offers.length > 1 && !draft && (
        <View style={css.row}>
          {offers.map((q) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: q.id === o.id }}
              key={q.id}
              style={[css.grow, css.button, q.id === o.id && css.selected]}
              onPress={() => onSelect(q.id)}
            >
              <Text numberOfLines={1} style={[css.bold, q.id === o.id && css.dark]}>
                {q.fromClubName} · {money(q.amount)}
                {q.exchanges?.length ? ' + ' + q.exchanges.length + ' atleta(s)' : ''}
                {q.decisionOn ? ' ✓' : ''}
              </Text>
              <Text numberOfLines={1} style={[css.choice, q.id === o.id && css.dark]}>
                {q.installments}× · {q.sellOn ?? 0}% · {saleInterest(s, p, q.fromClubId).label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={css.columns}>
        <ScrollView
          key={o.answer + '-' + patience + '-' + waiting + '-' + !!draft}
          style={css.left}
          contentContainerStyle={css.pad}
        >
          <View style={css.line}>
            <TeamCrest team={getTeamById(o.fromClubId)} size={29} />
            <View style={css.grow}>
              <Text style={css.name}>{o.fromClubName}</Text>
              <Text style={css.label}>
                {o.clause
                  ? 'Multa acionada'
                  : o.approach === 'urgente'
                    ? 'Reforço prioritário'
                    : o.approach === 'econômico'
                      ? 'Prefere parcelar'
                      : o.approach === 'investidor'
                        ? 'Aposta no futuro'
                        : 'Compra definitiva'}
              </Text>
            </View>
            {!waiting && <Text style={[css.bold, tone]}>Paciência {patience}%</Text>}
          </View>
          {!waiting && (
            <View style={css.track}>
              <View style={[css.fill, { width: `${patience}%`, backgroundColor: tone.color }]} />
            </View>
          )}
          {!!o.exchanges?.length && (
            <>
              <Text style={css.kicker}>JOGADORES OFERECIDOS</Text>
              {o.exchanges.map((x) => {
                const q = s.clubRosters[o.fromClubId].find((r) => r.id === x.id);
                const selected = included.includes(x);
                return (
                  <View key={x.id} style={[css.divider, { gap: 4 }]}>
                    <Line label={x.name} value={money(x.credit)} accent={selected} />
                    <Text style={css.label}>
                      {q ? q.position + ' · ' + q.age + ' anos · OVR ' + q.ovr : 'Indisponível'} ·{' '}
                      {x.terms.role}
                    </Text>
                    <Text style={css.label}>
                      {reais(x.terms.salary)}/mês · {x.terms.years} ano(s) · Luvas {reais(x.terms.bonus)}
                    </Text>
                    {draft && (
                      <Button
                        title={selected ? 'Retirar e pedir dinheiro' : 'Reincluir na troca'}
                        action={() =>
                          edit({
                            keep: selected
                              ? included.filter((y) => y !== x).map((y) => y.id)
                              : [...included.map((y) => y.id), x.id],
                            amount: Math.max(
                              0.1,
                              Math.round((draft.amount + (selected ? x.credit : -x.credit)) * 10) / 10,
                            ),
                          })
                        }
                      />
                    )}
                  </View>
                );
              })}
              <Line label="Dinheiro + jogadores" value={money(terms.amount + credit(included))} accent />
            </>
          )}
          {!draft && (
            <>
              {o.answer && <Text style={[css.reply, waiting ? css.mint : css.gold]}>{o.answer}</Text>}
              <Line
                label={o.exchanges?.length ? 'Em dinheiro' : 'Oferta recebida'}
                value={money(o.amount)}
                accent
              />
              <Line
                label="Pagamento"
                value={o.installments === 1 ? 'À vista' : o.installments + ' parcelas'}
              />
              <Line label="Revenda" value={(o.sellOn ?? 0) + '%'} />
            </>
          )}
          {draft && (
            <>
              <Text style={css.label}>
                Oferta original · {money(o.amount)} · {o.installments}× · {o.sellOn ?? 0}% de revenda
              </Text>
              <Amount
                label="Dinheiro"
                value={draft.amount}
                min={0.1}
                step={Math.max(0.1, Math.round(value * 0.5) / 10)}
                change={(amount) => edit({ amount })}
              />
              <View style={css.row}>
                {([1, 2, 3] as const).map((n) => (
                  <Button
                    key={n}
                    title={n === 1 ? 'À vista' : n + ' parcelas'}
                    active={draft.installments === n}
                    action={() => edit({ installments: n })}
                  />
                ))}
              </View>
              <Text style={css.kicker}>PARTE DA PRÓXIMA VENDA</Text>
              <View style={css.row}>
                {[0, 5, 10, 15, 20, 25, 30].map((n) => (
                  <Button
                    key={n}
                    title={n + '%'}
                    active={draft.sellOn === n}
                    action={() => edit({ sellOn: n })}
                  />
                ))}
              </View>
            </>
          )}
          {waiting && (
            <Text style={css.label}>
              O atleta continua disponível até a assinatura. A receita só entra se ele aceitar o contrato.
            </Text>
          )}
        </ScrollView>
        <ScrollView style={css.rightPanel} contentContainerStyle={css.pad}>
          <View style={css.line}>
            <Text style={css.kicker}>INTERESSE EM SAIR</Text>
            <ContractSignal kind="interest" value={interest.interest} />
          </View>
          <Text
            style={[css.bold, interest.level >= 3 ? css.mint : interest.level === 2 ? css.gold : css.red]}
          >
            {interest.label} · {interest.profile}
          </Text>
          <Line label="Potencial" value={pot.min === pot.max ? String(pot.min) : pot.min + '–' + pot.max} />
          <Line label="Valor de mercado" value={money(value)} />
          {c && (
            <>
              {c.askingPrice != null && <Line label="Preço pedido" value={money(c.askingPrice)} />}
              <Line label="Contrato até" value={contractDate(c.expires)} />
              <Line label="Multa" value={money(c.clause)} />
            </>
          )}
          <Text style={[css.kicker, css.divider]}>IMPACTO DA VENDA</Text>
          {!!share && (
            <Line label={'Repasse · ' + getTeamById(p.sellOn!.clubId).name} value={reais(share * 1e6)} />
          )}
          {!!bonus && <Line label="Luvas na assinatura" value={reais(bonus * 1e6)} />}
          <Line label="Valor líquido" value={reais(net * 1e6)} accent />
          <Line label="Entrada" value={reais(now * 1e6)} />
          {terms.installments > 1 && (
            <Line label="A receber" value={terms.installments - 1 + ' × ' + reais(later * 1e6)} />
          )}
          {c && (
            <Line
              label={relief >= 0 ? 'Economia mensal' : 'Aumento mensal'}
              value={reais(Math.abs(relief))}
              accent={relief >= 0}
              negative={room + relief < 0}
            />
          )}
          {!!included.length && !affordable && (
            <Text style={css.red}>Falta espaço na folha ou no caixa. Negocie a retirada de um atleta.</Text>
          )}
          <Line label="Caixa após entrada" value={reais((funds.available + now) * 1e6)} />
        </ScrollView>
      </View>
      <View style={css.footer}>
        {!waiting && !draft && (
          <Pressable accessibilityRole="button" style={css.cancel} onPress={() => reject(false)}>
            <Text style={[css.bold, css.red]}>Recusar</Text>
          </Pressable>
        )}
        <View style={css.grow}>
          {(o.decisionOn || o.expiresOn) && (
            <Text style={css.label}>
              {waiting ? 'Decisão em ' : 'Válida até '}
              {contractDate((o.decisionOn ?? o.expiresOn)!)}
            </Text>
          )}
          <Text style={css.bold}>Entrada · {reais(now * 1e6)}</Text>
        </View>
        {waiting ? (
          <Button title="Voltar ao mercado" action={onClose} />
        ) : draft ? (
          <>
            <Button title="Cancelar" action={() => setDraft(null)} />
            <Button
              primary
              disabled={!!included.length && !affordable}
              title="Enviar contraproposta"
              action={() => confirm(draft)}
            />
          </>
        ) : (
          <>
            <Button title="Negociar" action={() => setDraft(terms)} />
            <Button
              primary
              disabled={!!included.length && !affordable}
              title="Aceitar"
              action={() => confirm('accept')}
            />
          </>
        )}
      </View>
    </View>
  );
}
