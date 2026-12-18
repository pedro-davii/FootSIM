import React from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {formatMoneyBRL as millions} from '../engine/marketEngine';
export function Button({
  title,
  action,
  active,
  primary,
  disabled,
  description,
}: {
  title: string;
  action: () => void;
  active?: boolean;
  primary?: boolean;
  disabled?: boolean;
  description?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ?? title}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={action}
      style={({ pressed }) => [
        css.button,
        active != null && css.option,
        active && css.selected,
        primary && css.primary,
        (pressed || disabled) && css.dim,
      ]}
    >
      <Text style={[primary ? css.bold : css.choice, (primary || active) && css.dark]}>{title}</Text>
    </Pressable>
  );
}
export function Line({
  label,
  value,
  accent = false,
  negative = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
  negative?: boolean;
}) {
  return (
    <View style={css.line}>
      <Text style={css.label}>{label}</Text>
      <Text style={[css.bold, css.right, accent && css.mint, negative && css.red]}>{value}</Text>
    </View>
  );
}
export function Amount({
  label,
  value,
  step,
  change,
  format = millions,
  min = 0,
}: {
  label: string;
  value: number;
  step: number;
  change: (n: number) => void;
  format?: (n: number) => string;
  min?: number;
}) {
  const adjust = (dir: number) => change(Math.max(min, Math.round((value + dir * step) * 10) / 10));
  return (
    <View style={css.line}>
      <Text style={[css.label, css.grow]}>{label}</Text>
      <Button description={'Diminuir ' + label} title="−" action={() => adjust(-1)} disabled={value <= min} />
      <Text style={[css.bold, css.amount]}>{format(value)}</Text>
      <Button description={'Aumentar ' + label} title="+" action={() => adjust(1)} />
    </View>
  );
}
const panel = {
  backgroundColor: '#131F30',
  borderRadius: 9,
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.07)',
};
export const css = StyleSheet.create({
  root: { flex: 1, minHeight: 0, gap: 7 },
  grow: { flex: 1, minWidth: 0 },
  identity: {
    ...panel,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 8 },
  left: { ...panel, flex: 1.4, minWidth: 0 },
  rightPanel: { ...panel, flex: 1, minWidth: 0 },
  pad: { flexGrow: 1, padding: 10, gap: 7 },
  stack: { flexGrow: 1, gap: 6 },
  row: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5, justifyContent: 'space-between' },
  label: { fontFamily: 'Outfit_500Medium', color: '#A6BBD2', fontSize: 11.5, flexShrink: 1 },
  kicker: {
    fontFamily: 'Outfit_700Bold',
    color: '#9CB0C9',
    fontSize: 9.5,
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  bold: { fontFamily: 'Outfit_700Bold', color: '#F3F7FF', fontSize: 12, fontVariant: ['tabular-nums'] },
  name: { fontFamily: 'Outfit_800ExtraBold', fontSize: 16, color: '#F8FAFC' },
  step: { fontFamily: 'Outfit_700Bold', fontSize: 11, color: '#9CB0C9' },
  current: {
    backgroundColor: '#16443F',
    color: '#5CE1B8',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 5,
    overflow: 'hidden',
  },
  button: {
    minHeight: 34,
    minWidth: 34,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: '#213A53',
  },
  option: { flexGrow: 1 },
  choice: { fontFamily: 'Outfit_700Bold', fontSize: 11, color: '#E4EEF9', textAlign: 'center' },
  selected: { backgroundColor: '#5CE1B8' },
  primary: { backgroundColor: '#5CE1B8', minHeight: 40, paddingHorizontal: 16 },
  mint: { color: '#5CE1B8' },
  gold: { color: '#FFD36F' },
  red: { color: '#FDA4AF' },
  dark: { color: '#06201A' },
  dim: { opacity: 0.5 },
  amount: { minWidth: 94, textAlign: 'center', fontVariant: ['tabular-nums'], fontSize: 14 },
  right: { flexShrink: 1, textAlign: 'right' },
  reply: { fontFamily: 'Outfit_600SemiBold', fontSize: 12, lineHeight: 16 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: '#2B405A' },
  fill: { height: 4 },
  divider: { borderTopWidth: 1, borderColor: '#2B405A', paddingTop: 9, marginTop: 3 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cancel: { minHeight: 40, paddingHorizontal: 10, justifyContent: 'center' },
});
