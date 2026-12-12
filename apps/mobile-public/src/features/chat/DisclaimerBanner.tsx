import { StyleSheet, Text, View } from 'react-native';
import { WarningIcon } from './ChatIcons';

const BROWN = '#7a2e0e';

/** BR-15: aviso legal fijo arriba del chat cuando showDisclaimer === true (mockup 09). */
export function DisclaimerBanner() {
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLabel="Aviso: este perfil no está verificado. La plataforma no ha validado la identidad de esta persona ni la propiedad del inmueble. Nunca envíes dinero antes de visitar el inmueble."
      style={styles.box}
    >
      <WarningIcon color={BROWN} />
      <Text style={styles.text}>
        <Text style={styles.bold}>Este perfil no está verificado. </Text>
        La plataforma no ha validado la identidad de esta persona ni la propiedad del inmueble.
        Nunca envíes dinero antes de visitar el inmueble.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#f2c4a8',
    backgroundColor: '#fdeee5',
  },
  text: { flex: 1, fontSize: 14, lineHeight: 20, color: BROWN },
  bold: { fontWeight: '800' },
});
