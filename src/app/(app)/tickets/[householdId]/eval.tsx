import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { Text } from '@/components/Text';
import { Header } from '@/components/Header';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { deviceScanDeps } from '@/features/receipts/capture';
import { chunk, idFromFileName, type OcrDump, toDump } from '@/features/receipts/evalDump';

import { recognizeText } from '../../../../../modules/ticket-scan';

const PER_SHARE = 8;

/**
 * Herramienta de DESARROLLO (solo con `__DEV__`): corre el OCR del teléfono sobre fotos de tu
 * galería y comparte el resultado como texto para armar el set de evaluación en la laptop.
 * No guarda nada en el teléfono ni sube nada: tú eliges a dónde compartirlo.
 */
export default function EvalScreen() {
  const [dumps, setDumps] = useState<OcrDump[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function pick() {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 40,
      quality: 1,
      exif: false,
    });
    if (picked.canceled) return;
    setBusy(true);
    const out: OcrDump[] = [];
    for (const [i, asset] of picked.assets.entries()) {
      setStatus(`Leyendo ${i + 1} de ${picked.assets.length}…`);
      try {
        out.push(toDump(idFromFileName(asset.fileName, i), await recognizeText(asset.uri)));
      } catch {
        setStatus(`No pude leer la foto ${i + 1}.`);
      } finally {
        await deviceScanDeps.discard(asset.uri);
      }
    }
    setDumps(out);
    setStatus(`Listo: ${out.length} tickets leídos.`);
    setBusy(false);
  }

  async function share() {
    for (const group of chunk(dumps, PER_SHARE)) {
      await Share.share({ message: JSON.stringify(group) });
    }
  }

  return (
    <Screen>
      <Header title="Evaluación de OCR" />
      <Text tone="textMuted">
        Herramienta de desarrollo. Elige las fotos de tickets; el OCR corre aquí y compartes el
        texto (sin las fotos) para evaluarlo en la laptop. Se comparte en tandas de {PER_SHARE}.
      </Text>
      <Button label="Elegir fotos" loading={busy} disabled={busy} onPress={() => void pick()} />
      {status ? <Text tone="text">{status}</Text> : null}
      {dumps.length > 0 ? (
        <View style={{ gap: 12 }}>
          <Button label={`Compartir ${dumps.length} lecturas`} onPress={() => void share()} />
          {dumps.map((d) => (
            <Text key={d.id} kind="small" tone="textMuted">
              {d.id} · {d.ocr.blocks.reduce((n, b) => n + b.lines.length, 0)} líneas
            </Text>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
