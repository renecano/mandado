import { usePowerSync, useQuery } from '@powersync/react';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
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
import { goBack } from '@/lib/navigation';
import { MIN_TOUCH, useTheme } from '@/lib/theme';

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
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('household.back')}
          onPress={() => goBack()}
          style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 28, color: theme.text }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 24, fontWeight: '700', color: theme.text }}
            numberOfLines={1}
          >
            {item?.name ?? ''}
          </Text>
          <Text style={{ fontSize: 14, color: theme.textMuted }}>{t('comments.title')}</Text>
        </View>
      </View>

      <FlatList
        ref={list}
        data={comments}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}
        ListEmptyComponent={
          <Text style={{ color: theme.textMuted, fontSize: 16 }}>{t('comments.empty')}</Text>
        }
        renderItem={({ item: c }) => {
          const mine = c.author_id === userId;
          return (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Avatar name={c.author_name ?? '?'} color={c.author_color ?? theme.textMuted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 14, color: theme.textMuted }}>
                  {c.author_name ?? '…'} · {activityTime(c.created_at)}
                </Text>
                <Text style={{ fontSize: 17, color: theme.text }} selectable>
                  {c.body}
                </Text>
              </View>
              {mine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('comments.delete')}
                  onPress={() => confirmDelete(c)}
                  style={{
                    minWidth: MIN_TOUCH,
                    minHeight: MIN_TOUCH,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 22, color: theme.textMuted }}>×</Text>
                </Pressable>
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
            style={{
              minHeight: MIN_TOUCH + 4,
              maxHeight: 120,
              borderWidth: 1,
              borderRadius: 12,
              paddingHorizontal: 14,
              paddingVertical: 10,
              fontSize: 17,
              color: theme.text,
              backgroundColor: theme.background,
              borderColor: tooLong ? theme.danger : theme.borderStrong,
            }}
          />
          {tooLong ? (
            <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 14 }}>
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
            paddingHorizontal: 16,
            borderRadius: 12,
            justifyContent: 'center',
            backgroundColor: theme.primary,
            opacity: text.trim().length === 0 || tooLong ? 0.5 : 1,
          }}
        >
          <Text style={{ color: theme.onPrimary, fontSize: 17, fontWeight: '600' }}>
            {t('comments.send')}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
