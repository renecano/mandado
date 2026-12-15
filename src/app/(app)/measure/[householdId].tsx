import { usePowerSync, useQuery } from '@powersync/react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Share, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { addItem, softDeleteItem } from '@/data/itemsRepo';
import { useSession } from '@/features/auth/sessionContext';
import { MEASURE_ENABLED } from '@/features/measure/enabled';
import { buildReport, type Report, runMeasurement } from '@/features/measure/rtt';
import { goBack } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

const COUNT = 100;
const INTERVAL_MS = 1200;
const WAIT_MS = 30_000;
const NETWORKS = ['Wi-Fi', 'Datos móviles'] as const;

/** Herramienta de medición (no es producto, sin traducciones): ver docs/MEDICION_CELULAR.md. */
export default function MeasureScreen() {
  if (!MEASURE_ENABLED) return <Redirect href="/" />;
  return <Measure />;
}

function Measure() {
  const theme = useTheme();
  const db = usePowerSync();
  const { userId } = useSession();
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const { data: lists } = useQuery<{ id: string }>(
    'SELECT id FROM lists WHERE household_id = ? AND deleted_at IS NULL ORDER BY created_at LIMIT 1',
    [householdId],
  );
  const [network, setNetwork] = useState<(typeof NETWORKS)[number]>('Wi-Fi');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const stop = useRef(false);
  const listId = lists[0]?.id;

  function waitBought(id: string): Promise<{ note: string | null } | null> {
    return new Promise((resolve) => {
      const ac = new AbortController();
      const timer = setTimeout(() => {
        ac.abort();
        resolve(null);
      }, WAIT_MS);
      db.watch(
        'SELECT status, note FROM items WHERE id = ?',
        [id],
        {
          onResult: (res) => {
            const row = res.rows?._array?.[0] as
              { status: string; note: string | null } | undefined;
            if (row?.status === 'bought') {
              clearTimeout(timer);
              ac.abort();
              resolve({ note: row.note });
            }
          },
          onError: () => {
            clearTimeout(timer);
            resolve(null);
          },
        },
        { signal: ac.signal },
      );
    });
  }

  async function start() {
    if (!listId || !userId || !householdId) return;
    stop.current = false;
    setRunning(true);
    setReport(null);
    setProgress(0);
    const runId = Date.now().toString(36);
    const startedAt = new Date().toISOString();
    const { samples, ids } = await runMeasurement({
      count: COUNT,
      intervalMs: INTERVAL_MS,
      runId,
      add: (_i, name) => addItem(db, { listId, householdId, userId, name }),
      waitBought,
      now: () => performance.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      onProgress: (done) => setProgress(done),
      shouldStop: () => stop.current,
    });
    for (const id of ids) await softDeleteItem(db, id);
    setReport(buildReport({ runId, network, startedAt, requested: COUNT, samples }));
    setRunning(false);
  }

  const body = { fontSize: 16, color: theme.text } as const;
  return (
    <Screen>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 26, fontWeight: '700', color: theme.text }}
      >
        Medir ida y vuelta
      </Text>
      <Text style={body}>
        Usa un hogar de prueba que solo tengas tú y el script de la laptop (npm run measure:phone).
        Agrega {COUNT} artículos «lat-…», uno cada 1.2 s, y espera a que la laptop los palomee. Al
        terminar los borra.
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {NETWORKS.map((n) => (
          <View key={n} style={{ flex: 1 }}>
            <Button
              variant={n === network ? 'primary' : 'secondary'}
              label={n}
              disabled={running}
              onPress={() => setNetwork(n)}
            />
          </View>
        ))}
      </View>
      <Button
        label={running ? `Midiendo… ${progress}/${COUNT}` : 'Empezar'}
        loading={running}
        disabled={!listId || running}
        onPress={() => void start()}
      />
      {running ? (
        <Button variant="secondary" label="Detener" onPress={() => (stop.current = true)} />
      ) : null}
      {report ? (
        <View style={{ gap: 8 }}>
          <Text style={body}>
            Muestras: {report.net.n}/{report.requested} ({report.lost} perdidas)
          </Text>
          <Text style={body}>
            Red ida y vuelta: p50 {Math.round(report.net.p50)} ms · p95 {Math.round(report.net.p95)}{' '}
            ms · máx. {Math.round(report.net.max)} ms
          </Text>
          <Button
            label="Compartir resultado (JSON)"
            onPress={() => void Share.share({ message: JSON.stringify(report, null, 2) })}
          />
        </View>
      ) : null}
      <Button variant="secondary" label="Volver" disabled={running} onPress={() => goBack()} />
    </Screen>
  );
}
