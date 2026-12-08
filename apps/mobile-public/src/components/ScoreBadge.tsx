import { StyleSheet, Text, View } from 'react-native';

interface ScoreBadgeProps {
  score: number | null;
  verified?: boolean;
  label?: string;
}

export function ScoreBadge({ score, verified = false, label = 'Puntaje' }: ScoreBadgeProps) {
  const display = score !== null ? `${score}/100` : 'Sin encuesta';
  const palette =
    score === null
      ? { bg: '#E5E7EB', fg: '#1F2937' }
      : score >= 75
        ? { bg: '#166534', fg: '#FFFFFF' }
        : score >= 50
          ? { bg: '#92400E', fg: '#FFFFFF' }
          : { bg: '#991B1B', fg: '#FFFFFF' };

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label}: ${display}${verified ? ', verificado' : ''}`}
      style={[styles.badge, { backgroundColor: palette.bg }]}
    >
      <Text style={[styles.text, { color: palette.fg }]}>
        {label}: {display}
        {verified ? ' ✓' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
  },
});
