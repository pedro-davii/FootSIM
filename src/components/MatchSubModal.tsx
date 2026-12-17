import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { computeFormationLabel, getPositionForSlot, POSITION_ZONE_OPTIONS, Player } from '../data/squadMock';
import { applySubstitutions2D, liveSlots, Sim2DWorld } from '../engine/matchSim2D';
import { Team } from '../types/game';
import { DraggablePlayerMarker, PitchMarkings } from './TacticsView';

interface Props {
  world: Sim2DWorld;
  team: Team;
  onConfirm: () => void;
  onDismiss: () => void;
}

type Selection = { field: number } | { bench: Player } | null;

export function MatchSubModal({ world, team, onConfirm, onDismiss }: Props) {
  const [slots, setSlots] = useState(() => liveSlots(world));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [selected, select] = useState<Selection>(null);
  // A vaga mantém o ID original até a confirmação, inclusive após arrastes.
  const [incoming, setIncoming] = useState<Record<number, Player>>({});
  const tracker = world.subs[world.userSide];
  const { phase, clockLabel } = world.state;
  const free = phase === 'pre_match' || phase === 'half_time';
  const windows = tracker.maxWindows - tracker.windowsUsed;
  const entries = Object.entries(incoming);
  const remaining = tracker.max - tracker.used - entries.length;
  const canSub = remaining > 0 && (free || windows > 0);
  const stop = world.pendingInterruption;
  const injured = stop?.type === 'injury' ? slots.findIndex(s => s.player.id === stop.playerId) : -1;
  const mandatory = injured >= 0 && tracker.used < tracker.max &&
    (free || windows > 0) && tracker.bench.length > 0;
  const needsSub = mandatory && !incoming[injured];
  const index = selected && 'field' in selected ? selected.field : -1;
  const current = slots[index];
  const roles = current ? POSITION_ZONE_OPTIONS[getPositionForSlot(current.x, current.y)]
    .filter(r => (r === 'GOL') === (current.position === 'GOL')) : [];
  const condition = (p: Player) => Math.round(world.initialCondition[p.id] ?? 100);
  const reset = () => {
    setSlots(liveSlots(world));
    setIncoming({});
    select(null);
  };
  const queue = (i: number, p: Player) => {
    if (!canSub || (needsSub && injured !== i)) return;
    setIncoming(prev => ({ ...prev, [i]: p }));
    select(null);
  };
  const tapBench = (p: Player) => {
    const queued = entries.find(([, player]) => player.id === p.id);
    if (queued) {
      const next = { ...incoming };
      delete next[Number(queued[0])];
      setIncoming(next);
      select(null);
    } else if (needsSub) queue(injured, p);
    else if (current) queue(index, p);
    else select(selected && 'bench' in selected && selected.bench.id === p.id ? null : { bench: p });
  };
  const tapField = (i: number) => {
    if (selected && 'bench' in selected) return queue(i, selected.bench);
    if (!current) return select({ field: i });
    if (index !== i) {
      setSlots(slots.map((slot, j) => {
        if (j !== i && j !== index) return slot;
        const { x, y, position } = slots[j === i ? index : i];
        return { ...slot, x, y, position };
      }));
    }
    select(null);
  };
  const apply = () => {
    if (needsSub) return;
    const changes = entries.map(([key, player]) => ({
      outPlayerId: slots[Number(key)].player.id, inPlayerId: player.id,
    }));
    const result = applySubstitutions2D(world, world.userSide, changes, undefined, slots);
    if (!result.ok) return Alert.alert('Não foi possível aplicar', result.error);
    onConfirm();
  };
  const unavailable = injured >= 0 && !incoming[injured];
  const warning = stop?.type === 'red_card' ? 'Expulso · ' + stop.playerName
    : unavailable ? stop?.playerName + (needsSub ? ' lesionado · escolha um reserva' : ' saiu por lesão') : '';
  const hint = current ? (incoming[index] ?? current.player).name + ' · Energia ' +
    (incoming[index] ? condition(incoming[index]) : Math.round(current.stamina)) + '%'
    : selected && 'bench' in selected ? selected.bench.name + ' entra · toque em quem sai'
    : 'Arraste para mover · Toque em duas camisas para inverter ou em uma e no reserva para substituir';

  return (
    <Modal visible supportedOrientations={['landscape']} animationType="fade"
      onRequestClose={() => { if (!mandatory) onDismiss(); else reset(); }}>
      <View style={s.root}>
        <View style={s.bar}>
          <Text style={s.accent}>{clockLabel}  ·  {computeFormationLabel(slots
            .filter((_, i) => i !== injured || !unavailable).map(slot => slot.position))}</Text>
          <Text style={[s.hint, !!warning && s.warning]} numberOfLines={2}>{warning || hint}</Text>
          <Text style={s.label}>Trocas {remaining}  ·  {free ? 'Parada livre' : 'Paradas ' + windows}</Text>
        </View>
        <View style={s.body}>
          <View style={s.pitch} onLayout={({ nativeEvent: { layout } }) => setSize(layout)}>
            <PitchMarkings />
            {size.width > 0 && slots.map((slot, i) => {
              const player = incoming[i] ?? slot.player;
              const hurt = i === injured && unavailable;
              if (hurt && !needsSub) return null;
              return (
                <DraggablePlayerMarker key={slot.player.id} player={player} team={team}
                  compact={size.width < 490 || size.height < 265}
                  slot={slot} currentPos={slot.position} pitchSize={size}
                  unavailable={hurt ? 'LESÃO' : undefined}
                  booked={!incoming[i] && world.agents.some(a => a.id === player.id && a.yellowCards === 1)}
                  condition={incoming[i] ? condition(player) : slot.stamina}
                  isSelected={index === i} onTap={() => tapField(i)}
                  onMove={point => {
                    const x = slot.position === 'GOL' ? Math.min(17, point.x) : Math.max(18, point.x);
                    const y = point.y;
                    select({ field: i });
                    setSlots(prev => prev.map((item, j) => i === j
                      ? { ...item, x, y, position: getPositionForSlot(x, y) } : item));
                  }}
                />
              );
            })}
          </View>
          <View style={s.panel}>
            <Text style={s.heading}>BANCO  ·  {tracker.bench.length}</Text>
            <ScrollView>
              {tracker.bench.map(p => {
                const queued = entries.find(([, player]) => player.id === p.id);
                const active = selected && 'bench' in selected && selected.bench.id === p.id;
                const disabled = !queued && !canSub;
                return (
                  <Pressable key={p.id} disabled={disabled} onPress={() => tapBench(p)}
                    style={[s.row, active && s.active, !!queued && s.pending, disabled && s.disabled]}>
                    <View style={s.bar}>
                      <Text style={s.pos}>{p.position}</Text>
                      <Text numberOfLines={1} style={s.name}>{p.name}</Text>
                      <Text style={s.label}>{p.ovr}</Text>
                    </View>
                    <Text numberOfLines={1} style={queued ? s.accent : s.detail}>
                      {queued ? 'Sai ' + slots[Number(queued[0])].player.name + ' · desfazer'
                        : '#' + p.number + '   Energia ' + condition(p) + '%'}
                    </Text>
                  </Pressable>
                );
              })}
              {!tracker.bench.length && <Text style={s.hint}>Sem reservas</Text>}
            </ScrollView>
          </View>
        </View>
        <View style={s.bar}>
          <View style={s.roles}>
            {current ? roles.map(role => (
              <Pressable key={role} style={[s.button, current.position === role && s.active]}
                onPress={() => setSlots(slots.map((slot, i) => i === index ? { ...slot, position: role } : slot))}>
                <Text style={s.label}>{role}</Text>
              </Pressable>
            )) : <Text style={s.hint}>{entries.length ? 'Toque na troca no banco para desfazer' : 'Tática e substituições'}</Text>}
          </View>
          <Pressable style={s.button} onPress={reset}><Text style={s.label}>Restaurar</Text></Pressable>
          {!mandatory && <Pressable style={s.button} onPress={onDismiss}><Text style={s.label}>Cancelar</Text></Pressable>}
          <Pressable style={[s.button, s.active, needsSub && s.disabled]} disabled={needsSub} onPress={apply}>
            <Text style={s.label}>{entries.length ? 'Aplicar (' + entries.length + ')' : 'Aplicar'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#091520', paddingHorizontal: '5%', paddingVertical: 12, gap: 7 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  body: { flex: 1, flexDirection: 'row', gap: 8 },
  pitch: { flex: 1, borderRadius: 10, overflow: 'hidden' },
  panel: { width: '25%', minWidth: 142, maxWidth: 225, backgroundColor: '#122436', borderRadius: 9, overflow: 'hidden' },
  heading: { color: '#A6BCD2', fontWeight: '800', fontSize: 10, padding: 8 },
  roles: { flex: 1, flexDirection: 'row', gap: 4 },
  button: { paddingHorizontal: 9, paddingVertical: 10, borderRadius: 7, backgroundColor: '#20384B' },
  row: { padding: 7, borderTopWidth: 1, borderColor: '#274056', gap: 3 },
  active: { backgroundColor: '#08725F' },
  pending: { backgroundColor: '#13423F' },
  disabled: { opacity: 0.45 },
  hint: { flex: 1, color: '#ACC4D8', fontSize: 11 },
  name: { flex: 1, color: '#F1F7FF', fontSize: 11 },
  label: { color: '#F1F7FF', fontSize: 11, fontWeight: '700' },
  detail: { color: '#ACC4D8', fontSize: 10 },
  warning: { color: '#FFAC8B', fontWeight: '700' },
  pos: { color: '#7EDBDD', fontSize: 10, fontWeight: '700' },
  accent: { color: '#5CE1B8', fontSize: 11, fontWeight: '700' },
});
