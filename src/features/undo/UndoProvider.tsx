import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { t } from '@/lib/i18n';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

export const UNDO_MS = 5000;

export type UndoRequest = { message: string; onUndo: () => Promise<unknown> | void };

const UndoContext = createContext<(request: UndoRequest) => void>(() => undefined);

/** Muestra el aviso "Deshacer". Un aviso nuevo reemplaza al anterior. */
export const useUndo = () => useContext(UndoContext);

/**
 * Va por encima del navegador: el aviso sigue visible aunque la pantalla que borró se cierre.
 */
export function UndoProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<UndoRequest | null>(null);

  const show = useCallback((request: UndoRequest) => {
    setCurrent({ ...request });
    AccessibilityInfo.announceForAccessibility(`${request.message}. ${t('undo.action')}`);
  }, []);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // En Android respeta el "tiempo para actuar" de accesibilidad; en iOS devuelve el mismo.
    void Promise.resolve(AccessibilityInfo.getRecommendedTimeoutMillis?.(UNDO_MS)).then((ms) => {
      // Nunca menos de 5 s, devuelva lo que devuelva la plataforma.
      const wait = typeof ms === 'number' && ms > UNDO_MS ? ms : UNDO_MS;
      if (!cancelled) timer = setTimeout(() => setCurrent(null), wait);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [current]);

  return (
    <UndoContext.Provider value={show}>
      <View style={styles.fill}>
        {children}
        {current ? (
          <View
            style={[styles.bar, { bottom: insets.bottom + 12, backgroundColor: theme.text }]}
            testID="undo-bar"
          >
            <Text style={[styles.message, { color: theme.background }]} numberOfLines={2}>
              {current.message}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('undo.action')}
              onPress={() => {
                setCurrent(null);
                void Promise.resolve(current.onUndo()).catch((e) =>
                  console.warn('[undo] no se pudo deshacer', e),
                );
              }}
              style={styles.action}
            >
              <Text kind="strong" style={[styles.actionLabel, { color: theme.background }]}>
                {t('undo.action')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </UndoContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    maxWidth: 560,
    marginHorizontal: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 4,
    elevation: 4,
  },
  message: { flex: 1 },
  action: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { textDecorationLine: 'underline' },
});
