import React, { useEffect, useRef, useState } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type KeyboardEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { ChatBubble } from '../components/ChatBubble';
import { ChatHistorySheet, DRAWER_WIDTH } from '../components/ChatHistorySheet';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/Icon';
import { useConfirm } from '../components/ConfirmDialog';
import { Button, IconButton, Overlay } from '../components/ui';
import { PressFeedback } from '../components/Press';
import { askAi, PROVIDERS } from '../data/aiProvider';
import { NO_KEY_MESSAGE, PERSONA_DATA, PERSONA_GUIDE, type ChatTurn } from '../data/gemini';
import {
  appendChatMessage,
  createChat,
  deleteChat,
  deleteChatMessage,
  loadChatMessages,
  loadChats,
  newId,
  type ChatMessageRow,
  type ChatSummary,
} from '../data/repository';
import { buildModeContext } from '../domain/aiContext';
import { APP_GUIDE } from '../domain/appGuide';
import { MODES, defaultWindow, type AiChatState, type AiMode } from '../domain/aiModes';
import { parseMeta, prepareQuestion, resolveFollowUp, stripMeta, withMeta } from '../domain/aiQuestion';
import { todayIso } from '../domain/dates';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, touch, type } from '../theme/tokens';


type Msg = { id: string; role: 'user' | 'assistant' | 'error' | 'caption'; text: string }; // caption is local only, never saved

const TOPIC_MODES = (Object.keys(MODES) as AiMode[]).filter((m) => m !== 'guide');
const noMeta = (t: string) => t.replace(/\u2063\[\[m:[^\]]*\]\]/, '');

// The iOS keyboard curve; Android gives no curve, so a standard ease-out is used there.
const KEYBOARD_EASING = Easing.bezier(0.17, 0.59, 0.4, 0.77);
const STANDARD_TIMING = { duration: 250, easing: Easing.out(Easing.cubic) };

const titleOf = (q: string) => (q.length > 40 ? `${q.slice(0, 39).trimEnd()}…` : q);

// Chat with the experimental assistant. Each page opening starts a new chat; saved chats are reached from the history sheet.
export function AssistantScreen({
  onClose,
  onOpenSettings,
  startMode,
  origin,
}: {
  onClose: () => void;
  onOpenSettings: () => void;
  startMode?: AiMode;
  origin?: string;
}) {
  const c = useColors();
  const { snap, settings } = useStore();
  const { ask, dialog } = useConfirm();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [chats, setChats] = useState<ChatSummary[] | null>(null); // non-null while the history sheet is open
  const chatId = useRef<string | null>(null); // null until the first message is sent; empty chats are not saved
  const listRef = useRef<FlatList<Msg>>(null);
  const [showExamples, setShowExamples] = useState(false); // the "Try asking" list
  const [chatState, setChatState] = useState<AiChatState>(() => ({
    mode: startMode ?? 'guide',
    window: defaultWindow(startMode ?? 'guide', todayIso()),
  }));
  const lastChats = useRef<ChatSummary[]>([]);
  if (chats) lastChats.current = chats;
  const drawerP = useSharedValue(0);
  const cardStyle = useAnimatedStyle(() => ({
    flex: 1,
    backgroundColor: c.canvas,
    overflow: 'hidden',
    borderRadius: drawerP.value * 24,
    transform: [{ translateX: drawerP.value * (DRAWER_WIDTH - 24) }],
  }));

  // The page lives in an edge-to-edge Modal, which Android does not resize for the keyboard,
  // so the input bar is lifted by hand: bottom padding is the keyboard's top edge, or the safe area when it is closed.
  const insets = useSafeAreaInsets();
  const kbLift = useSharedValue(0);
  const dragging = useRef(false);
  const [kbOpen, setKbOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const timingFor = (e: KeyboardEvent) =>
      e.duration > 0 ? { duration: e.duration, easing: ios ? KEYBOARD_EASING : STANDARD_TIMING.easing } : STANDARD_TIMING;
    const onShow = (e: KeyboardEvent) => {
      // Android reports the height above the navigation bar; this page draws behind the bar, so add it back.
      const lift = ios ? e.endCoordinates.height : e.endCoordinates.height + insets.bottom;
      kbLift.value = withTiming(lift, timingFor(e));
      setKbOpen(true);
    };
    const onHide = (e: KeyboardEvent) => {
      kbLift.value = withTiming(0, timingFor(e));
      setKbOpen(false);
    };
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [insets.bottom, kbLift]);
  const bodyStyle = useAnimatedStyle(() => ({
    flex: 1,
    paddingBottom: Math.max(insets.bottom, kbLift.value),
  }));

  const addMsg = (cid: string, role: ChatMessageRow['role'], text: string) => {
    const id = newId('msg');
    // Saved even if the owner has switched chats meanwhile; shown only while that chat is open.
    void appendChatMessage({ id, chatId: cid, role, body: text });
    if (chatId.current === cid) setMessages((prev) => [...prev, { id, role, text }]);
  };

  // prior holds the earlier messages of this chat; only the last 10 go to the model.
  const run = async (cid: string, question: string, prior: Msg[], state: AiChatState) => {
    setBusy(true);
    try {
      const guide = state.mode === 'guide';
      const history: ChatTurn[] = guide ? [] : prior
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-10)
        .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: noMeta(m.text) }));
      const context = guide ? APP_GUIDE : buildModeContext(snap, settings, state, settings.aiDetail, todayIso()).text;
      const res = await askAi({ history, question, context, persona: guide ? PERSONA_GUIDE : PERSONA_DATA });
      addMsg(cid, res.ok ? 'assistant' : 'error', res.ok ? res.text : res.error);
    } finally {
      setBusy(false);
    }
  };

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setDraft('');
    const prior = messages.filter((m) => m.role !== 'caption');
    let cid = chatId.current;
    if (!cid) {
      cid = await createChat(titleOf(q));
      chatId.current = cid;
    }
    if (!settings.aiEnabled) {
      addMsg(cid, 'user', q);
      addMsg(cid, 'error', 'Munim AI is off. Turn it on in Settings › Experimental › Munim AI.');
      return;
    }
    const today = todayIso();
    const prep = prepareQuestion(q, chatState.mode, today);
    if (!prep.ok) {
      addMsg(cid, 'user', q);
      addMsg(cid, 'assistant', prep.reply);
      return;
    }
    let latest: string | undefined;
    let oldest: string | undefined;
    for (const t of snap.transactions) {
      if (latest === undefined || t.occurredOn > latest) latest = t.occurredOn;
      if (oldest === undefined || t.occurredOn < oldest) oldest = t.occurredOn;
    }
    const fu = resolveFollowUp(prep.question, chatState, today, latest, oldest);
    if (fu.outOfRange) {
      addMsg(cid, 'user', withMeta(fu.question, chatState));
      addMsg(cid, 'assistant', fu.outOfRange);
      return;
    }
    setChatState(fu.state);
    addMsg(cid, 'user', withMeta(fu.question, fu.state));
    void run(cid, fu.question, prior, fu.state);
  };

  const pickMode = (mode: AiMode) => {
    const next: AiMode = chatState.mode === mode ? 'guide' : mode;
    setChatState({ mode: next, window: defaultWindow(next, todayIso()) });
    if (next !== 'guide') setMessages((prev) => [...prev, { id: newId('cap'), role: 'caption', text: `Topic: ${MODES[next].label}` }]);
  };

  const retry = (m: Msg) => {
    const cid = chatId.current;
    const idx = messages.findIndex((x) => x.id === m.id);
    let ai = idx - 1;
    while (ai >= 0 && messages[ai].role === 'caption') ai -= 1;
    const asked = ai >= 0 ? messages[ai] : undefined;
    if (busy || !cid || !asked || asked.role !== 'user') return;
    // Drop the error bubble; the user's bubble stays and everything before it is the history.
    void deleteChatMessage(m.id);
    setMessages(messages.slice(0, idx));
    void run(cid, noMeta(asked.text), messages.slice(0, ai).filter((x) => x.role !== 'caption'), parseMeta(asked.text) ?? chatState);
  };

  const newChat = () => {
    chatId.current = null;
    setMessages([]);
    setChatState({ mode: 'guide', window: defaultWindow('guide', todayIso()) });
    setChats(null);
  };

  const openHistory = async () => setChats(await loadChats());

  const openChat = async (id: string) => {
    const rows = await loadChatMessages(id);
    chatId.current = id;
    setMessages(rows.map((r) => ({ id: r.id, role: r.role, text: r.body })));
    const lastUser = [...rows].reverse().find((r) => r.role === 'user');
    setChatState((lastUser && parseMeta(lastUser.body)) || { mode: 'guide', window: defaultWindow('guide', todayIso()) });
    setChats(null);
  };

  const removeChat = (ch: ChatSummary) =>
    ask({
      title: 'Delete this chat?',
      body: 'The messages in it will be removed from this device.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteChat(ch.id);
        if (chatId.current === ch.id) {
          chatId.current = null;
          setMessages([]);
          setChatState({ mode: 'guide', window: defaultWindow('guide', todayIso()) });
        }
        setChats(await loadChats());
      },
    });

  return (
    <Overlay
      title="Munim AI"
      onClose={onClose}
      headerRight={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s1 }}>
          <IconButton icon="clock" label="Chat history" onPress={() => void openHistory()} />
          <IconButton icon="plus" label="New chat" onPress={newChat} />
        </View>
      }
    >
      <Animated.View style={cardStyle}>
      <Animated.View style={bodyStyle}>
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modeRow}>
            {TOPIC_MODES.map((m) => {
              const on = chatState.mode === m;
              return (
                <PressFeedback
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={MODES[m].label}
                  onPress={() => pickMode(m)}
                  style={[styles.topic, { borderColor: on ? c.text : c.border, backgroundColor: on ? c.text : 'transparent', opacity: on || chatState.mode === 'guide' ? 1 : 0.45 }]}
                >
                  <Text style={[type.caption, { color: on ? c.canvas : c.text, fontWeight: '500' }]}>{MODES[m].label}</Text>
                </PressFeedback>
              );
            })}
          </ScrollView>
          <Text style={[type.caption, { color: c.text2, paddingHorizontal: space.screen }]}>
            {MODES[chatState.mode].shareLine(PROVIDERS[settings.aiProvider].label, settings.aiDetail === 'names')}
          </Text>
        </View>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ paddingVertical: space.s2, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          // The list shrinks as the keyboard rises; keep the last message in view.
          onLayout={() => {
            if (messages.length) listRef.current?.scrollToEnd({ animated: false });
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          // A tap anywhere on the list (not a scroll) closes the keyboard, including taps on selectable bubbles.
          onScrollBeginDrag={() => {
            dragging.current = true;
          }}
          onTouchStart={() => {
            dragging.current = false;
          }}
          onTouchEnd={() => {
            if (!dragging.current) Keyboard.dismiss();
          }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={[type.title, { color: c.text }]}>Hey{settings.name ? ` ${settings.name}` : ''}</Text>
              <Text style={[type.body, { color: c.text2 }]}>I'm Munim. Ask me anything about your money. Pick a topic for ideas.{origin ? ` Opened from ${origin}.` : ''}</Text>
              <View style={styles.chips}>
                <PressFeedback
                  accessibilityRole="button"
                  accessibilityLabel="Try asking"
                  onPress={() => setShowExamples(true)}
                  style={[styles.topic, { borderColor: c.border }]}
                >
                  <Icon name="help-circle" size={16} color={c.text2} />
                  <Text style={[type.caption, { color: c.text, fontWeight: '500' }]}>Try asking</Text>
                </PressFeedback>
              </View>
            </View>
          }
          renderItem={({ item }) =>
            item.role === 'caption' ? (
              <Text style={[type.caption, { color: c.text3, textAlign: 'center', paddingVertical: space.s1 }]}>{item.text}</Text>
            ) : (
            <ChatBubble
              variant={item.role}
              text={item.role === 'user' ? stripMeta(item.text) : item.text}
              actionLabel={item.role === 'error' ? (item.text === NO_KEY_MESSAGE ? 'Open Settings' : 'Retry') : undefined}
              onAction={item.role === 'error' ? (item.text === NO_KEY_MESSAGE ? onOpenSettings : () => retry(item)) : undefined}
            />
            )
          }
          ListFooterComponent={
            busy ? (
              <View style={styles.typing} accessibilityLabel="Assistant is typing">
                <ActivityIndicator size="small" color={c.text2} />
              </View>
            ) : null
          }
        />
        <View style={[styles.inputBar, { borderTopColor: c.divider }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            placeholder={MODES[chatState.mode].placeholder}
            placeholderTextColor={c.text2}
            accessibilityLabel="Message"
            style={[type.body, styles.input, { color: c.text, backgroundColor: c.surface }]}
          />
          <IconButton icon="send" label="Send" onPress={() => void send(draft)} disabled={busy || !draft.trim()} />
        </View>
        {kbOpen ? null : (
          <Text style={[type.caption, { color: c.text3, textAlign: 'center', paddingBottom: space.s1 }]}>Can make mistakes</Text>
        )}
      </Animated.View>
      </Animated.View>
      {dialog}
      <Sheet visible={showExamples} onClose={() => setShowExamples(false)} title="Try asking" height="half">
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.s3, paddingBottom: space.s3, gap: space.s1 }}>
          {MODES[chatState.mode].examples.map((ex) => (
            <View key={ex} style={styles.exampleRow}>
              <Text style={[type.body, { color: c.text, flex: 1 }]}>{ex}</Text>
              <Button
                label="Use"
                variant="secondary"
                onPress={() => {
                  setDraft(ex);
                  setShowExamples(false);
                }}
              />
            </View>
          ))}
        </ScrollView>
      </Sheet>
      <ChatHistorySheet
          open={chats !== null}
          progress={drawerP}
          chats={chats ?? lastChats.current}
          currentId={chatId.current}
          onOpen={(id) => void openChat(id)}
          onDelete={removeChat}
          onNew={newChat}
          onClose={() => setChats(null)}
        />
    </Overlay>
  );
}

const styles = StyleSheet.create({
  empty: { paddingHorizontal: space.screen, paddingTop: space.s4, gap: space.s1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s1, marginTop: space.s2 },
  topic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.s2,
    minHeight: touch,
  },
  modeRow: { paddingHorizontal: space.screen, paddingVertical: space.s1, gap: space.s1 },
  exampleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s2, minHeight: touch },
  typing: { paddingHorizontal: space.screen, paddingVertical: space.s1, alignItems: 'flex-start' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.s1,
    paddingHorizontal: space.screen,
    paddingVertical: space.s1,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, maxHeight: 120, minHeight: 44, borderRadius: radius.lg, paddingHorizontal: space.s2, paddingVertical: space.s1 },
});
