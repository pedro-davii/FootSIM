import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatLeagueMoney, formatLeagueSalary } from '../data/world';

export function MarketFunds({
  room,
  available,
  leagueName,
}: {
  room: number;
  available: number;
  leagueName?: string;
}) {
  return (
    <View style={styles.funds}>
      <View style={styles.budgetPill}>
        <Text style={styles.budgetLabel}>FOLHA LIVRE / MÊS</Text>
        <Text style={styles.budgetVal}>{formatLeagueSalary(room, leagueName)}</Text>
      </View>
      <View style={styles.budgetPill}>
        <Text style={styles.budgetLabel}>CAIXA LIVRE</Text>
        <Text style={styles.budgetVal}>{formatLeagueMoney(available, leagueName)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  funds: { flexDirection: 'row', gap: 10 },
  budgetPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 4,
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
    fontSize: 13.5,
  },
});
