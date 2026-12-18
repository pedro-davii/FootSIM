import React from 'react';
import { Alert, FlatList, Text, View, StyleSheet } from 'react-native';
import { contractDate, reais } from '../engine/contracts';
import { getTeamById } from '../engine/divisions';
import { formatMoneyBRL as money } from '../engine/marketEngine';
import { ProposalEvent, withdraw } from '../engine/marketLedger';
import type { SeasonState } from '../engine/seasonEngine';

export function abandon(s: SeasonState, id: string, update: (next: SeasonState) => void) {
  Alert.alert(
    'Desistir da negociação?',
    'O dinheiro reservado será liberado. Você poderá tentar de novo a partir de amanhã, se o jogador continuar disponível.',
    [
      { text: 'Continuar negociando', style: 'cancel' },
      { text: 'Desistir', style: 'destructive', onPress: () => update(withdraw(s, id)) },
    ],
  );
}
export function competitionLabel(s: SeasonState, id: string) {
  const race = s.competitions?.[id];
  return race
    ? 'Em disputa com ' +
        race.bids.map((b) => getTeamById(b.buyer).name).join(' e ') +
        ' · até ' +
        contractDate(race.until)
    : 'Sem concorrentes no momento';
}
function details({ club: c, personal: p }: ProposalEvent) {
  if (c)
    return [
      c.mode === 'loan' ? 'Empréstimo' : c.mode === 'clause' ? 'Multa' : 'Compra',
      money(c.fee),
      c.exchanges?.map(x=>x.name).join(" + "),
      c.installments > 1 ? c.installments + ' parcelas' : 'à vista',
      c.sellOn ? c.sellOn + '% de repasse' : '',
      c.buyOptionFee ? 'Opção de ' + money(c.buyOptionFee) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  if (p)
    return [
      reais(p.salary) + '/mês',
      p.years === 1 ? '1 ano' : p.years + ' anos',
      p.role,
      'Luvas ' + reais(p.bonus),
      'Multa ' + money(p.clause),
    ].join(' · ');
}
export function ProposalLog({ events }: { events?: ProposalEvent[] }) {
  return (
    <FlatList
      data={events ?? []}
      initialNumToRender={6}
      keyExtractor={(_, i) => String(i)}
      ListEmptyComponent={<Text style={css.sub}>Nenhuma proposta registrada.</Text>}
      renderItem={({ item }) => (
        <View style={css.card}>
          <Text style={css.label}>
            {contractDate(item.date)} · {item.action} ·{' '}
            {item.clubId === 'free-agent' ? 'Sem clube' : getTeamById(item.clubId).name}
          </Text>
          <Text style={css.title}>{item.playerName}</Text>
          {(item.club || item.personal) && <Text style={css.sub}>{details(item)}</Text>}
          <Text style={css.result}>{item.result}</Text>
          {item.counter && (
            <Text style={css.sub}>
              Contraproposta · {details({ ...item, club: undefined, personal: item.counter })}
            </Text>
          )}
        </View>
      )}
    />
  );
}
const css = StyleSheet.create({
  card: { backgroundColor: '#131F30', padding: 12, borderRadius: 9, marginBottom: 7, gap: 4 },
  label: { color: '#5CE1B8', fontSize: 11, fontFamily: 'Outfit_700Bold' },
  title: { color: '#fff', fontSize: 15, fontFamily: 'Outfit_700Bold' },
  sub: { color: '#AEBED2', fontSize: 12 },
  result: { color: '#E2E8F0', fontSize: 12 },
});
