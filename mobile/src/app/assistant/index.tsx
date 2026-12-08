import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { deleteConversation, listConversations, readOpening } from '../../ai/ai-api';
import { conversationRows, LIST, type ConversationRow } from '../../ai/ai-model';
import type { AiConversation } from '../../api/ai-contract';
import { useSession } from '../../auth/session-context';
import { openConversation } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { color, font, fontSize, hanText, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, semantic, space } from '../../theme/tokens';
import { ErrorAlert } from '../../ui/alert';
import { AssistantGate } from '../../ui/assistant-gate';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Dialog } from '../../ui/profile-privacy-rights';
import { ScreenState } from '../../ui/screen-state';

/** `/assistant`: mockup assistant-list.html, without its search box (no route behind it). */
export default function AssistantListScreen() {
  return <AssistantGate>{() => <Conversations />}</AssistantGate>;
}

type Opening = { title: string; preview: string };

function Conversations() {
  const session = useSession();
  // Set by the chat when its conversation turned out to be deleted elsewhere.
  const { gone } = useLocalSearchParams<{ gone?: string }>();
  // The sentence about a conversation that is gone has been read once the learner moves on.
  const open = (id: number | 'new') => {
    if (gone) router.setParams({ gone: undefined });
    openConversation(id);
  };
  const openNew = () => open('new');
  const first = useResource((s) => listConversations(s));
  // The pages after the first; dropped when the first is read again.
  const [tail, setTail] = useState<{ items: AiConversation[]; nextCursor: number | null } | null>(null);
  const [removed, setRemoved] = useState<number[]>([]);
  const [openings, setOpenings] = useState<Record<number, Opening>>({});
  const asked = useRef(new Set<number>());
  const loadingMore = useRef(false);
  const [doomed, setDoomed] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const deleting = useRef(false);
  const { bottom } = useSafeAreaInsets();

  // Coming back from a chat: a new conversation, or new first messages, may be there.
  useRefocus(() => {
    setTail(null);
    asked.current.clear();
    first.retry();
  });

  const items = useMemo(() => [...(first.data?.items ?? []), ...(tail?.items ?? [])].filter((item) => !removed.includes(item.id)), [first.data, tail, removed]);
  const rows = useMemo(() => conversationRows(items), [items]);

  // The route has no title: a row shows the first question and the first answer (PO 07/12).
  useEffect(() => {
    // No per-run guard: an answer that lands after the list changed (a row deleted, a page added) still belongs to its row.
    for (const { id } of items) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      readOpening(session, id)
        .then((messages) => {
          const title = messages.find((message) => message.role === 'user')?.text;
          if (title) setOpenings((now) => ({ ...now, [id]: { title, preview: messages.find((message) => message.role === 'model')?.text ?? '' } }));
        })
        // The row keeps its fallback title and still opens the conversation.
        .catch(() => undefined);
    }
  }, [session, items]);

  const more = async () => {
    const cursor = tail ? tail.nextCursor : first.data?.nextCursor;
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const next = await listConversations(session, cursor);
      setTail((now) => ({ items: [...(now?.items ?? []), ...next.items], nextCursor: next.nextCursor }));
    } catch {
      // The end of the list is reached again on the next scroll.
    } finally {
      loadingMore.current = false;
    }
  };

  const remove = async () => {
    if (doomed === null || deleting.current) return;
    deleting.current = true;
    const id = doomed;
    try {
      await deleteConversation(session, id);
      setRemoved((now) => [...now, id]);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      deleting.current = false;
      setDoomed(null);
    }
  };

  const row = ({ item }: { item: ConversationRow }) => {
    if (item.type === 'label') {
      return (
        <Text accessibilityRole="header" style={styles.label}>
          {item.text}
        </Text>
      );
    }
    const { id } = item.conversation;
    const opening = openings[id];
    const title = opening?.title ?? LIST.fresh;
    return (
      <View testID={`assistant-row-${id}`} style={styles.conv}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${item.when}`} onPress={() => open(id)} style={styles.convText}>
          <View style={styles.convTop}>
            <Text style={styles.convTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.convTime}>{item.when}</Text>
          </View>
          {item.conversation.kind !== 'assistant' ? <Text style={styles.kind}>{LIST.kinds[item.conversation.kind]}</Text> : null}
          {opening?.preview ? (
            <Text style={styles.convPreview} numberOfLines={2}>
              {opening.preview}
            </Text>
          ) : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={LIST.remove} accessibilityHint={title} onPress={() => setDoomed(id)} style={styles.trash}>
          <Icon name="trash" size={20} color={semantic.textMuted} />
        </Pressable>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={LIST.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={styles.barBtn}>
          <Icon name="arrow-left" size={22} strokeWidth={2} color="#ffffff" />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1} maxFontSizeMultiplier={2}>
          {LIST.title}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={LIST.fresh} onPress={openNew} style={styles.barBtn}>
          <Icon name="plus" size={22} strokeWidth={2} color="#ffffff" />
        </Pressable>
      </View>
      <FlatList
        testID="assistant-list"
        style={styles.body}
        contentContainerStyle={[styles.content, { paddingBottom: space[4] + bottom }]}
        data={rows}
        keyExtractor={(item) => item.key}
        renderItem={row}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            <Button label={LIST.fresh} size="md" leading={<Icon name="message-square" color="#ffffff" />} onPress={openNew} />
            <ErrorAlert message={failed ? LIST.removeFailed : gone ? LIST.gone : null} />
          </View>
        }
        ListEmptyComponent={
          first.data ? (
            <View style={styles.empty}>
              <Icon name="message-square" size={36} color={semantic.textSubtle} />
              <Text style={styles.emptyTitle}>{LIST.emptyTitle}</Text>
              <Text style={styles.emptyText}>{LIST.emptyText}</Text>
              <Button label={LIST.first} size="md" onPress={openNew} />
            </View>
          ) : (
            <ScreenState status={first.status} onRetry={first.retry} />
          )
        }
      />
      <Dialog open={doomed !== null} testID="assistant-delete-dialog" title={LIST.removeTitle} onClose={() => setDoomed(null)}>
        <Text style={styles.dialogText}>{LIST.removeBody}</Text>
        <View style={styles.dialogActions}>
          <Button label={LIST.cancel} size="md" variant="outline" onPress={() => setDoomed(null)} />
          <Button label={LIST.removeConfirm} size="md" style={styles.danger} onPress={() => void remove()} />
        </View>
      </Dialog>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 6, backgroundColor: color.navy900 },
  barBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: '#ffffff' },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { flexGrow: 1, width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[4], gap: space[2] },
  header: { marginBottom: space[2] },
  // `.uxa-label`.
  label: { marginTop: space[2], fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textMuted },
  // `.uxa-conv`: a card with the title and the time on one line, the preview under them.
  conv: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  convText: { flex: 1, minHeight: 64, justifyContent: 'center', gap: 2, paddingVertical: space[3], paddingLeft: space[4] },
  convTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space[2] },
  convTitle: { ...hanText, flex: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  convTime: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  kind: { alignSelf: 'flex-start', paddingVertical: 1, paddingHorizontal: space[2], borderRadius: radius.sm, overflow: 'hidden', backgroundColor: '#efecfb', fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: '#5b4fc2' },
  convPreview: { ...hanText, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  trash: { width: MIN_TOUCH, minHeight: MIN_TOUCH, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  // `.uxa-empty`.
  empty: { alignItems: 'center', gap: space[2], paddingVertical: space[8], paddingHorizontal: space[4] },
  emptyTitle: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong, textAlign: 'center' },
  emptyText: { marginBottom: space[2], fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted, textAlign: 'center' },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3], marginTop: space[2] },
  danger: { backgroundColor: '#c73429' },
});
