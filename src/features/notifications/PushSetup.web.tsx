import { usePowerSync, useQuery } from '@powersync/react';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { bridge, phone } from '@/demo/bridge';
import { useTheme } from '@/lib/theme';

import type { PushMessage } from '../../../supabase/functions/_shared/push';

import { refreshPushRegistration } from './push';
import { hrefForNotification } from './routing';

const VISIBLE_MS = 8000;

/** Dibuja el aviso push como lo haría Android, encima de la app. */
export function PushSetup() {
  const db = usePowerSync();
  const theme = useTheme();
  const [message, setMessage] = useState<PushMessage | null>(null);

  // La demo abre directo en la lista: es lo que hay que ver primero.
  const { data: lists } = useQuery<{ id: string }>('SELECT id FROM lists WHERE deleted_at IS NULL');
  const opened = useRef(false);
  const firstList = lists[0]?.id;
  useEffect(() => {
    if (!firstList || opened.current) return;
    opened.current = true;
    router.push({ pathname: '/list/[id]', params: { id: firstList } });
    bridge.ready(phone);
  }, [firstList]);

  useEffect(() => {
    refreshPushRegistration().catch(() => undefined);
    return bridge.onPush(phone, setMessage);
  }, []);

  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(null), VISIBLE_MS);
    return () => clearTimeout(id);
  }, [message]);

  if (!message) return null;

  async function open() {
    const href = await hrefForNotification(db, message?.data);
    setMessage(null);
    if (href) router.push(href);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${message.title}: ${message.body}`}
      accessibilityLiveRegion="polite"
      onPress={() => void open()}
      style={{
        position: 'absolute',
        top: 10,
        left: 10,
        right: 10,
        zIndex: 10,
        padding: 14,
        gap: 2,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: theme.borderStrong,
        backgroundColor: theme.surface,
      }}
    >
      <Text style={{ fontSize: 13, color: theme.textMuted }}>Mandado · {message.title}</Text>
      <Text style={{ fontSize: 15, color: theme.text }}>{message.body}</Text>
    </Pressable>
  );
}
