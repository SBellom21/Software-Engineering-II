import { PublicRegisterRole } from '@arriendos/api-types';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { colors } from '../../theme/colors';
import { ROLE_INFO } from './roles';

interface RoleCardProps {
  role: PublicRegisterRole;
  title: string;
  description: string;
  onPress: () => void;
  /** Con valor: se muestra como opción marcable. Sin valor: como botón que abre algo. */
  selected?: boolean;
  disabled?: boolean;
}

export function RoleCard({
  role,
  title,
  description,
  onPress,
  selected,
  disabled = false,
}: RoleCardProps) {
  const selectable = selected !== undefined;
  return (
    <Pressable
      accessibilityRole={selectable ? 'radio' : 'button'}
      accessibilityLabel={`${title}. ${description}`}
      accessibilityState={selectable ? { checked: selected, disabled } : { disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        selected && styles.cardSelected,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <View style={[styles.icon, role === PublicRegisterRole.LANDLORD && styles.iconLandlord]}>
        <Icon
          name={ROLE_INFO[role].icon}
          color={role === PublicRegisterRole.LANDLORD ? colors.accent : colors.primary}
        />
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
      {selectable ? (
        <View style={[styles.radio, selected && styles.radioSelected]}>
          {selected && <Icon name="check" color={colors.onPrimary} size={16} strokeWidth={3} />}
        </View>
      ) : (
        <Icon name="chevronRight" color={colors.textMuted} size={20} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 20,
    marginBottom: 16,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardSelected: { borderColor: colors.primary },
  dimmed: { opacity: 0.7 },
  icon: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  iconLandlord: { backgroundColor: colors.accentSoft },
  texts: { flex: 1 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  description: { marginTop: 4, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
});
