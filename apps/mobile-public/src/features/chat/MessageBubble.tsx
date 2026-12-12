import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';
import { formatTime } from './format';
import { UiMessage } from './useChat';

interface MessageBubbleProps {
  message: UiMessage;
  onRetry: (message: UiMessage) => void;
}

export function MessageBubble({ message, onRetry }: MessageBubbleProps) {
  const { mine, state } = message;
  const status =
    state === 'sending'
      ? 'Enviando…'
      : state === 'failed'
        ? 'No se envió · Toca para reintentar'
        : formatTime(message.createdAt);

  const bubble = (
    <View
      style={[
        styles.bubble,
        mine ? styles.mine : styles.theirs,
        state === 'failed' && styles.failed,
      ]}
    >
      <Text style={[styles.body, mine && styles.bodyMine]}>{message.body}</Text>
    </View>
  );

  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      {state === 'failed' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Mensaje no enviado: ${message.body}. Toca para reintentar`}
          onPress={() => onRetry(message)}
        >
          {bubble}
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={`${mine ? 'Tú' : 'Mensaje recibido'}: ${message.body}. ${status}`}
        >
          {bubble}
        </View>
      )}
      <Text
        style={[styles.time, mine && styles.timeMine, state === 'failed' && styles.timeFailed]}
        importantForAccessibility="no"
      >
        {status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: 12, maxWidth: '82%' },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16 },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  theirs: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  failed: { opacity: 0.6 },
  body: { fontSize: 16, lineHeight: 22, color: colors.text },
  bodyMine: { color: colors.onPrimary },
  time: { marginTop: 4, fontSize: 12, color: colors.textMuted },
  timeMine: { textAlign: 'right' },
  timeFailed: { color: colors.danger, fontWeight: '700' },
});
