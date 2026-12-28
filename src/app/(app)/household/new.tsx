import { router } from 'expo-router';
import { useState } from 'react';

import { Header } from '@/components/Header';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { createHousehold, isValidName } from '@/features/households/api';
import { t } from '@/lib/i18n';
import { goBack } from '@/lib/navigation';

export default function NewHousehold() {
  const [name, setName] = useState('');
  const [listName, setListName] = useState(t('household.firstListDefault'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!isValidName(name) || !isValidName(listName)) {
      setError(t('household.invalidName'));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const id = await createHousehold(name, listName);
      router.replace({ pathname: '/household/[id]', params: { id } });
    } catch {
      setError(t('common.error'));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title={t('household.new.title')} />
      <TextField
        label={t('household.name')}
        placeholder={t('household.namePlaceholder')}
        value={name}
        onChangeText={setName}
        maxLength={60}
        error={error}
      />
      <TextField
        label={t('household.firstList')}
        value={listName}
        onChangeText={setListName}
        maxLength={60}
      />
      <Button label={t('common.save')} onPress={submit} loading={busy} />
      <Button variant="ghost" label={t('common.cancel')} onPress={() => goBack()} />
    </Screen>
  );
}
