import { AI_CHAT, AI_TEXT } from './ai-values';

/**
 * Q560: /learn/assistant for a learner without AI access (Q393). A dimmed
 * chat that takes no input; it calls no AI route and saves nothing.
 */
export function AssistantLocked() {
  return (
    <section className="ast-panel ast-locked" aria-labelledby="ast-panel-title">
      <header className="ast-head">
        <h2 id="ast-panel-title" className="ast-h2">
          {AI_TEXT.assistant}
        </h2>
      </header>
      <p className="ast-locked__note" role="status">
        {AI_TEXT.lockedNote}
      </p>
      <div className="ast-compose ast-locked__compose" aria-disabled="true">
        <label className="sr-only" htmlFor="ast-locked-input">
          {AI_CHAT.input}
        </label>
        <div className="ast-compose__row">
          <input
            id="ast-locked-input"
            className="input ast-input"
            type="text"
            placeholder={AI_CHAT.placeholder}
            disabled
            aria-disabled="true"
          />
          <button className="btn btn--primary" type="button" disabled>
            {AI_CHAT.send}
          </button>
        </div>
      </div>
    </section>
  );
}
