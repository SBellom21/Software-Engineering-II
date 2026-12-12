import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';
import { RuleKind } from './rules';

/** Íconos de las reglas del mockup 07, dibujados con Views (cuadrícula de 20×20). */
export function RuleIcon({ kind }: { kind: RuleKind }) {
  const color =
    kind === 'forbidden' ? colors.danger : kind === 'allowed' ? colors.primary : colors.text;
  const line = (style: ViewStyle) => (
    <View style={[styles.abs, { backgroundColor: color }, style]} />
  );
  const outline = (style: ViewStyle) => (
    <View style={[styles.abs, { borderColor: color }, style]} />
  );

  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.box}>
      {kind === 'forbidden' && (
        <>
          {line({ left: 2, top: 9, width: 16, height: 2.2, transform: [{ rotate: '45deg' }] })}
          {line({ left: 2, top: 9, width: 16, height: 2.2, transform: [{ rotate: '-45deg' }] })}
        </>
      )}
      {kind === 'allowed' && (
        <>
          {line({ left: 1.6, top: 11, width: 7.5, height: 2.2, transform: [{ rotate: '45deg' }] })}
          {line({ left: 5.4, top: 9, width: 13, height: 2.2, transform: [{ rotate: '-45deg' }] })}
        </>
      )}
      {kind === 'people' && (
        <>
          {outline({ left: 4, top: 2, width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.6 })}
          {outline({
            left: 1,
            top: 11,
            width: 13,
            height: 8,
            borderTopLeftRadius: 6.5,
            borderTopRightRadius: 6.5,
            borderWidth: 1.6,
            borderBottomWidth: 0,
          })}
          {outline({
            left: 12.5,
            top: 3,
            width: 5,
            height: 5.6,
            borderTopRightRadius: 3,
            borderBottomRightRadius: 3,
            borderWidth: 1.6,
            borderLeftWidth: 0,
          })}
          {outline({
            left: 15,
            top: 11.5,
            width: 4,
            height: 7.5,
            borderTopRightRadius: 4,
            borderWidth: 1.6,
            borderLeftWidth: 0,
            borderBottomWidth: 0,
          })}
        </>
      )}
      {kind === 'calendar' && (
        <>
          {outline({
            left: 2,
            top: 3.5,
            width: 16,
            height: 15,
            borderRadius: 2.5,
            borderWidth: 1.6,
          })}
          {line({ left: 2, top: 8, width: 16, height: 1.6 })}
          {line({ left: 6, top: 1.5, width: 1.6, height: 4, borderRadius: 1 })}
          {line({ left: 12.4, top: 1.5, width: 1.6, height: 4, borderRadius: 1 })}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 20, height: 20 },
  abs: { position: 'absolute', borderRadius: 1.1 },
});
