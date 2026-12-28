import { usePowerSync, useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { Empty } from '@/components/Empty';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import {
  addComment,
  COMMENTS_QUERY,
  type CommentRow,
  deleteComment,
  MAX_COMMENT,
} from '@/data/commentsRepo';
import { useSession } from '@/features/auth/session';
import { activityTime } from '@/features/activity/format';
import { t } from '@/lib/i18n';
import { COLUMN, FONTS, MIN_TOUCH, useTheme } from '@/lib/theme';

export default function CommentsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const db = usePowerSync();
  const { userId } = useSession();
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  const { data: items } = useQuery<{ name: string; household_id: string }>(
    'SELECT name, household_id FROM items WHERE id = ? AND deleted_at IS NULL',
    [itemId],
  );
  const { data: comments } = useQuery<CommentRow>(COMMENTS_QUERY, [itemId]);
  const item = items[0];
  const [text, setText] = useState('');
  const list = useRef<FlatList<CommentRow>>(null);
  const tooLong = text.length > MAX_COMMENT;

  async function send() {
    if (!item || !userId || tooLong) return;
    const id = await addComment(db, {
      itemId,
      householdId: item.household_id,
      userId,
      body: text,
    });
    if (id) {
      setText('');
      setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
    }
  }

  function confirmDelete(comment: CommentRow) {
    Alert.alert(t('comments.deleteConfirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('comments.delete'),
        style: 'destructive',
        onPress: () => void deleteComment(db, comment.id, userId ?? ''),
      },
    ]);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 12 }}
      behavior="padding"
    >
      <View style={{ ...COLUMN, paddingHorizontal: 20 }}>
        <Header title={item?.name ?? ''} subtitle={t('comments.title')} />
      </View>

      <FlatList
        ref={list}
        data={comments}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ ...COLUMN, padding: 20, gap: 14, flexGrow: 1 }}
        ListEmptyComponent={<Empty>{t('comments.empty')}</Empty>}
        renderItem={({ item: c }) => {
          const mine = c.author_id === userId;
          return (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Avatar
                name={c.author_name ?? '?'}
                color={c.author_color ?? theme.textMuted}
                size={34}
              />
              <View
                style={{
                  flex: 1,
                  gap: 2,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 16,
                  borderTopLeftRadius: 4,
                  backgroundColor: mine ? theme.primarySoft : theme.surface,
                }}
              >
                <Text kind="small" tone="textMuted">
                  {c.author_name ?? '…'} · {activityTime(c.created_at)}
                </Text>
                <Text selectable>{c.body}</Text>
              </View>
              {mine ? (
                <View style={{ marginHorizontal: -8 }}>
                  <IconButton
                    icon="trash-2"
                    size={18}
                    label={t('comments.delete')}
                    onPress={() => confirmDelete(c)}
                  />
                </View>
              ) : null}
            </View>
          );
        }}
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 8,
          padding: 12,
          paddingBottom: insets.bottom + 12,
          borderTopWidth: 1,
          borderColor: theme.border,
          backgroundColor: theme.surface,
        }}
      >
        <View style={{ flex: 1 }}>
          <TextInput
            accessibilityLabel={t('comments.placeholder')}
            placeholder={t('comments.placeholder')}
            placeholderTextColor={theme.textMuted}
            value={text}
            onChangeText={setText}
            multiline
            rows={1}
            style={{
              minHeight: MIN_TOUCH + 4,
              maxHeight: 120,
              borderWidth: 1,
              borderRadius: 12,
              paddingHorizontal: 14,
              paddingVertical: 10,
              fontFamily: FONTS.body,
              fontSize: 17,
              color: theme.text,
              backgroundColor: theme.background,
              borderColor: tooLong ? theme.danger : theme.borderStrong,
            }}
          />
          {tooLong ? (
            <Text accessibilityRole="alert" kind="small" tone="danger">
              {t('comments.tooLong', { max: MAX_COMMENT })}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('comments.send')}
          accessibilityState={{ disabled: text.trim().length === 0 || tooLong }}
          disabled={text.trim().length === 0 || tooLong}
          onPress={() => void send()}
          style={{
            minHeight: MIN_TOUCH + 4,
            width: MIN_TOUCH + 4,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.primary,
            opacity: text.trim().length === 0 || tooLong ? 0.5 : 1,
          }}
        >
          <Icon name="send-horizontal" color={theme.onPrimary} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
