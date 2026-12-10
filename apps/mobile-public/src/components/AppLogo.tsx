import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { Icon } from './Icon';

/** Logo de los mockups, sin nombre mientras el equipo no defina uno. */
export function AppLogo() {
  return (
    <View style={styles.box} accessible={false} importantForAccessibility="no-hide-descendants">
      <Icon name="houseSimple" color={colors.onPrimary} size={22} strokeWidth={2.2} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 42,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
});
