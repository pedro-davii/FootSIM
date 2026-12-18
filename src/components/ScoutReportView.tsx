import { MarketFunds } from './MarketFunds';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PitchMarkings } from './TacticsView';
import { contractDate, reais } from '../engine/contracts';
import { getTeamById } from '../engine/divisions';
import { formatMoneyBRL as money, RosterPlayer } from '../engine/marketEngine';
import type { ScoutReport } from '../engine/transferMarketEngine';
import { NewsIcon } from './Icons';
import { TeamCrest } from './TeamCrest';

// Mesmo sentido de ataque e zonas do campo da escalação.
const zones: Record<string, [number, number]> = {
  GOL: [10, 50],
  LE: [27, 17],
  ZAG: [25, 50],
  LD: [27, 83],
  VOL: [40, 50],
  ME: [53, 17],
  MC: [54, 50],
  MD: [53, 83],
  MEI: [68, 50],
  PE: [80, 17],
  ATA: [85, 50],
  PD: [80, 83],
};

function PositionMap({ positions }: { positions: string[] }) {
  return (
    <View style={st.pitch} accessible accessibilityLabel={'Posições: ' + positions.join(', ')}>
      <PitchMarkings />
      {positions.map((pos, i) => {
        const point = zones[pos];
        if (!point) return null;
        return (
          <View
            key={pos}
            style={[
              st.marker,
              { left: (point[0] + '%') as `${number}%`, top: (point[1] + '%') as `${number}%` },
              i === 0 && st.primary,
            ]}
          >
            <Text style={[st.position, i === 0 && st.dark]}>{pos}</Text>
          </View>
        );
      })}
    </View>
  );
}

interface Props {
  player: RosterPlayer;
  seller: string;
  report?: ScoutReport;
  profile: string;
  value: number;
  clause: number;
  available: number;
  room: number;
  competition?: string;
  starred: boolean;
  onStar: () => void;
  onClose: () => void;
  onStart: () => void;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.row}>
      <Text style={st.sub}>{label}</Text>
      <Text style={st.value}>{value}</Text>
    </View>
  );
}

export function MarketPlayerHeader({
  title,
  room,
  available,
  starred,
  onStar,
  onClose,
  backLabel='Mercado',accessory,
}: Pick<Props, 'room' | 'available' | 'onClose'> & {
  title: string;
  starred?: boolean;
  onStar?: () => void;
  backLabel?:string;accessory?: React.ReactNode;
}) {
  return (
    <View style={st.bar}>
      <Pressable accessibilityRole="button" onPress={onClose} style={st.back}>
        <Text style={st.link}>‹ {backLabel}</Text>
      </Pressable>
      <Text style={st.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {title}
      </Text>
      {onStar ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: starred }}
          accessibilityLabel={starred ? 'Remover da lista de interesses' : 'Adicionar à lista de interesses'}
          onPress={onStar}
          style={({ pressed }) => [st.star, pressed && st.pressed]}
        >
          <Text style={[st.symbol, starred && st.gold]}>{starred ? '★' : '☆'}</Text>
          <Text style={[st.value, starred && st.gold]}>{starred ? 'Na lista' : 'Favoritar'}</Text>
        </Pressable>
      ) : (
        accessory
      )}
      <MarketFunds room={room} available={available} />
    </View>
  );
}

export function ScoutReportView({
  player: p,
  seller,
  report,
  profile,
  value,
  clause,
  available,
  room,
  competition,
  starred,
  onStar,
  onClose,
  onStart,
}: Props) {
  const team = seller === 'free-agent' ? undefined : getTeamById(seller);
  const contract = team && p.contract;
  const positions = [...new Set([p.position, ...(p.positions ?? [])])];
  const potential =
    report?.completed && report.estPotMin != null && report.estPotMax != null
      ? report.estPotMin === report.estPotMax
        ? String(report.estPotMin)
        : report.estPotMin + '–' + report.estPotMax
      : '—';
  const notes = [report?.scoutName, report?.expiresOn && 'Válido até ' + contractDate(report.expiresOn)]
    .filter(Boolean)
    .join('  ·  ');
  return (
    <View style={st.root}>
      <MarketPlayerHeader title="Relatório" {...{ room, available, starred, onStar, onClose }} />
      <ScrollView style={st.grow} contentContainerStyle={st.body}>
        <View style={st.identity}>
          {team && <TeamCrest team={team} size={34} />}
          <View style={st.grow}>
            <View style={st.nameRow}>
              <Text style={st.badge}>{p.position}</Text>
              <Text style={st.name}>{p.name}</Text>
            </View>
            <Text style={st.sub}>
              {[team?.name ?? 'Sem clube', p.age + ' anos', p.nationality].filter(Boolean).join('  ·  ')}
            </Text>
          </View>
          <View style={st.metric}>
            <Text style={st.label}>OVR</Text>
            <Text style={[st.score, st.mint]}>{p.ovr}</Text>
          </View>
          <View style={st.metric}>
            <Text style={st.label}>POT</Text>
            <Text style={st.score}>{potential}</Text>
          </View>
          <View style={st.price}>
            <Text style={st.label}>VALOR DE MERCADO</Text>
            <Text style={st.score}>{money(value)}</Text>
          </View>
        </View>
        <View style={st.columns}>
          <PositionMap positions={positions} />
          <View style={st.contract}>
            <Text style={st.section}>{team ? 'CONTRATO ATUAL' : 'SEM CLUBE'}</Text>
            {contract ? (
              <>
                <Row label="Salário mensal" value={reais(contract.monthly)} />
                <Row label="Multa rescisória" value={money(clause)} />
                <Row label="Contrato até" value={contractDate(contract.expires)} />
                <Row label="Papel no clube" value={contract.role} />
              </>
            ) : (
              !team && <Row label="Transferência" value="Sem custo" />
            )}
            {report?.completed && <Row label="Personalidade" value={profile} />}
          </View>
        </View>
      </ScrollView>
      <View style={st.bar}>
        <View style={st.grow}>
          {!!notes && (
            <View style={st.nameRow}>
              <NewsIcon size={14} />
              <Text style={st.sub}>{notes}</Text>
            </View>
          )}
          {!!competition && <Text style={[st.value, st.gold]}>{competition}</Text>}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onStart}
          style={({ pressed }) => [st.action, pressed && st.pressed]}
        >
          <Text style={st.actionText}>{team ? 'Negociar com o clube' : 'Negociar contrato'} ›</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0, gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  back: {
    minHeight: 38,
    justifyContent: 'center',
    paddingRight: 10,
    borderRightWidth: 1,
    borderColor: '#243850',
  },
  link: { fontFamily: 'Outfit_700Bold', fontSize: 13, color: '#5CE1B8' },
  title: { flex: 1, fontFamily: 'Outfit_800ExtraBold', fontSize: 20, color: '#F8FAFC' },
  star: {
    minHeight: 38,
    minWidth: 90,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 7,
    backgroundColor: '#20334C',
  },
  symbol: { fontSize: 22, color: '#E4EEF9' },
  gold: { color: '#FFD36F' },
  pressed: { opacity: 0.75 },
  body: { flexGrow: 1, gap: 8 },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#131F30',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  badge: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  name: { flexShrink: 1, fontFamily: 'Outfit_800ExtraBold', fontSize: 17, color: '#F8FAFC' },
  sub: { fontFamily: 'Outfit_500Medium', fontSize: 11.5, color: '#A6BBD2', flexShrink: 1 },
  metric: { alignItems: 'center', minWidth: 34 },
  price: { alignItems: 'flex-end', borderLeftWidth: 1, borderColor: '#2B405A', paddingLeft: 12 },
  label: { color: '#9CB0C9', fontFamily: 'Outfit_700Bold', fontSize: 9.5 },
  score: { fontFamily: 'Outfit_800ExtraBold', fontSize: 17, color: '#F3F7FF', fontVariant: ['tabular-nums'] },
  mint: { color: '#5CE1B8' },
  columns: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'stretch', gap: 8 },
  pitch: {
    flexBasis: 246,
    flexGrow: 1.45,
    minHeight: 134,
    overflow: 'hidden',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#243850',
  },
  marker: {
    position: 'absolute',
    width: 31,
    height: 21,
    marginLeft: -15.5,
    marginTop: -10.5,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#68839F',
    backgroundColor: '#0C1524',
  },
  primary: { backgroundColor: '#5CE1B8', borderColor: '#5CE1B8' },
  position: { fontFamily: 'Outfit_800ExtraBold', fontSize: 10, color: '#E4EEF9' },
  dark: { color: '#06201A' },
  contract: {
    flexBasis: 212,
    flexGrow: 1,
    backgroundColor: '#131F30',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    overflow: 'hidden',
  },
  section: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    color: '#9CB0C9',
    letterSpacing: 0.8,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: '#162436',
  },
  row: {
    flexGrow: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderColor: '#243850',
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  value: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    color: '#E4EEF9',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  action: {
    minHeight: 38,
    paddingHorizontal: 15,
    justifyContent: 'center',
    borderRadius: 7,
    backgroundColor: '#5CE1B8',
  },
  actionText: { fontFamily: 'Outfit_800ExtraBold', fontSize: 12, color: '#06201A' },
});
