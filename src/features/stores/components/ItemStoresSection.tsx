import { usePowerSync, useQuery } from '@powersync/react';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { TextField } from '@/components/TextField';
import {
  addCustomStore,
  DuplicateStoreError,
  ITEM_STORES_QUERY,
  type ItemStoreRow,
  linkItemStore,
  setItemStorePrice,
  STORES_QUERY,
  unlinkItemStore,
} from '@/data/storesRepo';
import { useSession } from '@/features/auth/session';
import { t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { UNIT_LABELS, type Unit } from '@/features/items/model';

import {
  formatMxn,
  isStalePrice,
  localDate,
  parsePrice,
  priceAge,
  STORE_KIND_LABELS,
  STORE_KINDS,
  type Store,
  type StoreKind,
} from '../model';

type Props = { itemId: string; householdId: string; unit: Unit };

/**
 * Tiendas donde se consigue el artículo y su último precio. Cada cambio se guarda al momento
 * (no espera al botón Guardar del artículo) y funciona sin conexión.
 */
export function ItemStoresSection({ itemId, householdId, unit }: Props) {
  const theme = useTheme();
  const db = usePowerSync();
  const { userId } = useSession();
  const { data: stores } = useQuery<Store>(STORES_QUERY, [householdId]);
  const { data: links } = useQuery<ItemStoreRow>(ITEM_STORES_QUERY, [itemId]);
  const [adding, setAdding] = useState(false);

  const linked = new Set(links.map((l) => l.store_id));

  return (
    <View style={{ gap: 12 }}>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, fontWeight: '700', color: theme.text }}
      >
        {t('stores.title')}
      </Text>
      <Text style={{ fontSize: 14, color: theme.textMuted }}>{t('stores.hint')}</Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {stores.map((s) => (
          <Chip
            key={s.id}
            role="checkbox"
            label={s.name}
            accessibilityLabel={t(linked.has(s.id) ? 'stores.toggleOn' : 'stores.toggleOff', {
              store: s.name,
            })}
            selected={linked.has(s.id)}
            onPress={() =>
              void (linked.has(s.id)
                ? unlinkItemStore(db, itemId, s.id)
                : linkItemStore(db, { itemId, storeId: s.id, householdId }))
            }
          />
        ))}
        <Chip label={t('stores.add')} selected={false} onPress={() => setAdding((v) => !v)} />
      </View>

      {adding ? (
        <NewStoreForm
          householdId={householdId}
          userId={userId ?? ''}
          onCreated={async (storeId) => {
            await linkItemStore(db, { itemId, storeId, householdId });
            setAdding(false);
          }}
        />
      ) : null}

      {links.map((link) => (
        <PriceRow
          key={link.id}
          link={link}
          unit={unit}
          onSave={(price) =>
            setItemStorePrice(db, { itemId, storeId: link.store_id, householdId, price })
          }
        />
      ))}
    </View>
  );
}

const AUTOSAVE_MS = 700;

function PriceRow({
  link,
  unit,
  onSave,
}: {
  link: ItemStoreRow;
  unit: Unit;
  onSave: (price: number | null) => Promise<void>;
}) {
  const theme = useTheme();
  const [text, setText] = useState(link.price === null ? '' : String(link.price));
  const [error, setError] = useState<string | null>(null);
  const today = localDate();

  // Último precio ya mandado a guardar: evita repetir la escritura (campo + temporizador + salida).
  const persisted = useRef<number | null>(link.price);
  useEffect(() => {
    persisted.current = link.price;
  }, [link.price]);
  async function persist(price: number | null) {
    if (persisted.current === price) return;
    persisted.current = price;
    await onSave(price);
  }

  async function commit() {
    if (text.trim() === '') {
      setError(null);
      await persist(null);
      return;
    }
    const price = parsePrice(text);
    if (price === null) {
      setError(t('stores.priceInvalid'));
      return;
    }
    setError(null);
    setText(String(price));
    await persist(price);
  }

  // «Se guarda al momento»: el teclado de Android se cierra con «atrás» sin soltar el campo, y entonces
  // `onEndEditing` no corre. Por eso también se guarda sola unos instantes después de escribir un
  // precio válido y, si se sale de la pantalla antes, al desmontar.
  const latest = useRef({ text, persist });
  useEffect(() => {
    latest.current = { text, persist };
  });
  useEffect(() => {
    const price = parsePrice(text);
    if (text.trim() === '' || price === null) return;
    const timer = setTimeout(() => void latest.current.persist(price), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(
    () => () => {
      const price = parsePrice(latest.current.text);
      if (latest.current.text.trim() !== '' && price !== null) void latest.current.persist(price);
    },
    [],
  );

  const stale = link.price_date !== null && isStalePrice(link.price_date, today);
  const note =
    link.price === null || link.price_date === null
      ? t('stores.noPrice')
      : t(stale ? 'stores.priceStale' : 'stores.priceSeen', {
          age: priceAge(link.price_date, today),
        });

  return (
    <View style={{ gap: 4 }}>
      <TextField
        label={`${t('stores.priceLabel', { store: link.store_name })} · ${t('stores.price', {
          unit: UNIT_LABELS[unit],
        })}`}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setError(null);
        }}
        onEndEditing={() => void commit()}
        onSubmitEditing={() => void commit()}
        keyboardType="decimal-pad"
        placeholder={t('stores.pricePlaceholder')}
        maxLength={10}
        error={error}
      />
      <Text style={{ fontSize: 14, color: stale ? theme.danger : theme.textMuted }}>
        {link.price !== null ? `${formatMxn(link.price)} · ` : ''}
        {note}
      </Text>
    </View>
  );
}

export function NewStoreForm({
  householdId,
  userId,
  onCreated,
}: {
  householdId: string;
  userId: string;
  onCreated: (storeId: string) => void | Promise<void>;
}) {
  const theme = useTheme();
  const db = usePowerSync();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<StoreKind>('tienda');
  const [error, setError] = useState<string | null>(null);

  async function create() {
    const clean = name.trim();
    if (clean.length === 0 || clean.length > 40) {
      setError(t('stores.invalidName'));
      return;
    }
    try {
      const id = await addCustomStore(db, { householdId, userId, name: clean, kind });
      setName('');
      setError(null);
      await onCreated(id);
    } catch (e) {
      if (e instanceof DuplicateStoreError) {
        setError(t('stores.duplicate', { name: e.existing.name }));
      } else {
        throw e;
      }
    }
  }

  return (
    <View
      style={{
        gap: 12,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.surface,
      }}
    >
      <TextField
        label={t('stores.newName')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
        maxLength={40}
        error={error}
        onSubmitEditing={() => void create()}
      />
      <Text style={{ fontSize: 14, fontWeight: '500', color: theme.textMuted }}>
        {t('stores.newKind')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {STORE_KINDS.map((k) => (
          <Chip
            key={k}
            label={STORE_KIND_LABELS[k]}
            selected={k === kind}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      <Button label={t('stores.create')} onPress={() => void create()} />
    </View>
  );
}
