'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SUGGESTIONS } from '@/lib/assistant/config';
import { MODELS } from '@/lib/assistant/models';
import { assistant, type AssistantState, type ChatMessage } from '@/lib/assistant/store';
import { MicIcon, PlayIcon, SendIcon, StopIcon } from './icons';
import Markdown from './Markdown';
import styles from './Panel.module.css';

function Meta({ message, canSpeak }: { message: ChatMessage; canSpeak: boolean }) {
  if (message.status === 'streaming') return null;
  const stats = message.stats;
  return (
    <div className={styles.meta}>
      {message.status === 'stopped' && <span>Stopped</span>}
      {message.status === 'error' && <span>{message.error}</span>}
      {message.sources && message.sources.length > 0 && (
        <>
          <span>From</span>
          {message.sources.map((s) => (
            <span key={s} className={styles.source}>
              {s}
            </span>
          ))}
        </>
      )}
      {stats?.decodeRate ? (
        <span
          title={`Read ${stats.promptTokens} tokens${stats.prefillRate ? ` at ${Math.round(stats.prefillRate)}/s` : ''}, first word after ${stats.firstTokenMs !== null ? (stats.firstTokenMs / 1000).toFixed(1) : '?'} s, wrote ${stats.completionTokens} tokens, ${(stats.totalMs / 1000).toFixed(1)} s in all, on this device`}
        >
          {Math.round(stats.decodeRate)} tokens/s · {(stats.totalMs / 1000).toFixed(1)} s
        </span>
      ) : null}
      {canSpeak && message.text && message.status !== 'error' && (
        <button type="button" className={styles.metaButton} onClick={() => assistant.readAloud(message.text)}>
          <PlayIcon />
          Read aloud
        </button>
      )}
    </div>
  );
}

function Message({ message, canSpeak }: { message: ChatMessage; canSpeak: boolean }) {
  if (message.role === 'user') return <p className={styles.user}>{message.text}</p>;
  const thinking = message.status === 'streaming' && !message.text;
  return (
    <div className={styles.answer} data-status={message.status}>
      <p className={styles.from}>Averon AI</p>
      {thinking ? (
        <span className={styles.thinking}>
          <i />
          <i />
          <i />
          Thinking
        </span>
      ) : (
        <>
          <Markdown text={message.text} />
          {message.status === 'streaming' && <span className={styles.caret} aria-hidden="true" />}
        </>
      )}
      <Meta message={message} canSpeak={canSpeak} />
    </div>
  );
}

export default function ChatView({ state }: { state: AssistantState }) {
  const { messages, generating, voice } = state;
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const typingTimer = useRef(0);
  const canSpeak = voice.outputSupported && !!voice.voiceId;

  // keep the newest words in view, unless the visitor has scrolled up to read
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => () => window.clearTimeout(typingTimer.current), []);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const submit = (text: string) => {
    if (!text.trim() || generating) return;
    window.clearTimeout(typingTimer.current);
    assistant.setTyping(false);
    stick.current = true;
    setDraft('');
    void assistant.send(text);
  };

  const onChange = (value: string) => {
    setDraft(value);
    assistant.setTyping(value.trim().length > 0);
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => assistant.setTyping(false), 1600);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(draft);
    }
  };

  const asked = new Set(messages.filter((m) => m.role === 'user').map((m) => m.text));
  const suggestions = SUGGESTIONS.filter((s) => !asked.has(s)).slice(0, messages.length ? 3 : SUGGESTIONS.length);
  const last = messages[messages.length - 1];
  const announced = last?.role === 'assistant' && (last.status === 'done' || last.status === 'stopped') ? last.text : '';
  const engine = state.engine.status === 'ready' ? state.engine : null;

  return (
    <>
      <div ref={scrollRef} className={styles.scroll} onScroll={onScroll}>
        <div className={styles.log} role="log" aria-live="off" aria-label="Conversation with Averon AI">
          {messages.length === 0 && (
            <div className={styles.welcome}>
              <h3>Averon AI is ready</h3>
              <p>
                Ask about Averon&apos;s skills, current experiments, how this site was built, or how to get in touch. Answers are written on your device by {engine ? MODELS[engine.tier].name : 'an open-source model'}, from what Averon has published here, and can be wrong.
              </p>
            </div>
          )}
          {messages.map((m) => (
            <Message key={m.id} message={m} canSpeak={canSpeak} />
          ))}
        </div>
        {!generating && suggestions.length > 0 && (
          <div className={styles.suggestions} aria-label="Suggested questions" role="group">
            {suggestions.map((s) => (
              <button key={s} type="button" className={styles.suggestion} onClick={() => submit(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className={styles.sr} aria-live="polite">
        {announced}
      </p>

      {voice.askConsent && (
        <div className={styles.consent} role="dialog" aria-label="About voice input">
          <span>
            <strong>Voice input uses your browser&apos;s speech service.</strong> Chrome and Edge send the recording to Google or Microsoft to turn it into text, and Safari may use Apple&apos;s servers. Only the text reaches Averon AI, which stays on your device.
          </span>
          <div className={styles.actions}>
            <button type="button" className={`${styles.primary} ${styles.small}`} onClick={() => assistant.answerConsent(true)} data-autofocus>
              Use voice input
            </button>
            <button type="button" className={`${styles.secondary} ${styles.small}`} onClick={() => assistant.answerConsent(false)}>
              Not now
            </button>
          </div>
        </div>
      )}

      <form
        className={styles.composer}
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        {voice.listening && (
          <p className={styles.hear} aria-live="polite">
            Listening{voice.onDevice ? ' (on this device)' : ''}… {voice.interim && <q>{voice.interim}</q>}
          </p>
        )}
        {voice.error && (
          <p className={styles.hear} role="alert">
            {voice.error}{' '}
            <button type="button" className={styles.linkButton} onClick={() => assistant.dismissVoiceError()}>
              OK
            </button>
          </p>
        )}
        <div className={styles.inputRow}>
          <textarea
            className={styles.input}
            value={draft}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => assistant.setTyping(false)}
            rows={1}
            maxLength={800}
            placeholder="Ask about Averon's work…"
            aria-label="Message Averon AI"
            enterKeyHint="send"
            data-autofocus
          />
          {voice.inputSupported && (
            <button
              type="button"
              className={styles.round}
              aria-pressed={voice.listening}
              aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'}
              title={voice.listening ? 'Stop listening' : 'Ask by voice'}
              onClick={() => (voice.listening ? assistant.stopListening() : void assistant.listen())}
            >
              <MicIcon />
            </button>
          )}
          {generating ? (
            <button type="button" className={`${styles.round} ${styles.send}`} onClick={() => assistant.stop()} aria-label="Stop the answer" title="Stop">
              <StopIcon />
            </button>
          ) : (
            <button type="submit" className={`${styles.round} ${styles.send}`} disabled={!draft.trim()} aria-label="Send" title="Send">
              <SendIcon />
            </button>
          )}
        </div>
        <p className={styles.footnote}>
          <span>On-device AI · answers can be wrong</span>
          {messages.length > 0 && (
            <button type="button" className={styles.linkButton} onClick={() => assistant.clear()}>
              Clear conversation
            </button>
          )}
        </p>
      </form>
    </>
  );
}
