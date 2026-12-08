'use client';
import React from 'react';
import { Glyph } from './Presentation.js';

// Presentation only. SecureMock owns the clock, integrity checks, API writes,
// saved answers and the server-controlled finalization of the attempt.
// Active mock presentation only; SecureMock owns timer synchronization, integrity and submission.
export default function MockSession({
  attempt,
  index,
  answers,
  busy,
  blocked,
  reviewOpen,
  error,
  onAnswer,
  onJump,
  onOpenReview,
  onCloseReview,
  onSubmit,
  onRetry,
}) {
  const dialog = React.useRef(null);
  const heading = React.useRef(null);
  const saving = React.useRef(false);
  const [pendingOption, setPendingOption] = React.useState(null);
  const [filter, setFilter] = React.useState('unanswered');
  const [reviewMode, setReviewMode] = React.useState(true);
  const question = attempt.items[index];
  const rows = attempt.items.map((item, i) => ({
    id: item.id,
    index: i,
    answered: Boolean(answers[item.id]),
  }));
  const total = rows.length;
  const answered = rows.filter((row) => row.answered).length;
  const unanswered = total - answered;
  const firstUnanswered = rows.find((row) => !row.answered);
  const page = Math.floor(index / 25);
  const start = page * 25;
  const end = Math.min(total, start + 25);
  const visible = rows.filter(
    (row) => filter === 'all' || (filter === 'answered' ? row.answered : !row.answered)
  );
  const locked = blocked || busy || pendingOption !== null;

  // The modal is mounted inside the fullscreen document, not a separate window.
  // If fullscreen/focus is lost, SecureMock unmounts this view and clears reviewOpen.
  React.useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (reviewOpen && !el.open) el.showModal();
    else if (!reviewOpen && el.open) el.close();
  }, [reviewOpen]);

  function openReview(forSubmission) {
    if (locked || saving.current || reviewOpen) return;
    setReviewMode(forSubmission);
    setFilter(unanswered ? 'unanswered' : 'all');
    onOpenReview();
  }
  function closeReview() {
    if (!busy && !saving.current) onCloseReview();
  }
  function jump(next) {
    if (locked || saving.current || next < 0 || next >= total) return;
    onJump(next);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }
  // Optimistic visual selection is not a saved answer. The saved counter and
  // review grid use only server-confirmed answers. Failure restores the old value.
  async function selectAnswer(optionId) {
    if (locked || reviewOpen || saving.current || answers[question.id] === optionId) return;
    saving.current = true;
    setPendingOption(optionId);
    try {
      await onAnswer(optionId);
    } finally {
      saving.current = false;
      setPendingOption(null);
    }
  }
  function numberButton(row) {
    return (
      <button
        type="button"
        key={row.id}
        disabled={locked}
        aria-current={index === row.index ? 'step' : undefined}
        aria-label={`Question ${row.index + 1}, ${row.answered ? 'answered' : 'unanswered'}`}
        className={`${index === row.index ? 'current ' : ''}${row.answered ? 'answered' : 'unanswered'}`}
        onClick={() => jump(row.index)}
      >
        {row.index + 1}
      </button>
    );
  }
  const selected = pendingOption ?? answers[question.id];
  return (
    <div className={`mockSessionBody${pendingOption !== null ? ' psSavingAnswer' : ''}`}>
      <div className="examUXGrid practiceQuizGrid">
        <section className="panel examUXQuestion" aria-label="Current question">
          <div className="examTrace" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i}>IQRA · {attempt.id.slice(-12).toUpperCase()}</span>
            ))}
          </div>
          <span className="eyebrow">Question {index + 1}</span>
          <h2 className="question" tabIndex={-1} ref={heading}>
            {question.prompt}
          </h2>
          <div className="examUXOptions">
            {question.options.map((option, i) => (
              <button
                type="button"
                key={option.id}
                disabled={locked || reviewOpen}
                aria-pressed={selected === option.id}
                className={`option ${selected === option.id ? 'selected' : ''}`}
                onClick={() => selectAnswer(option.id)}
              >
                <b>{String.fromCharCode(65 + i)}</b>
                <span>{option.label}</span>
                <i className="psChoiceIndicator" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
        <section className="panel examUXNavigator" aria-label="Question navigator">
          <div className="between psNavigatorTitle">
            <h3>
              <Glyph name="quiz" size={19} /> Question navigator
            </h3>
            <small>
              {start + 1}–{end} of {total}
            </small>
          </div>
          {total > 25 && (
            <div className="examUXPages">
              {Array.from({ length: Math.ceil(total / 25) }, (_, i) => (
                <button
                  type="button"
                  key={i}
                  disabled={locked || reviewOpen}
                  aria-pressed={page === i}
                  onClick={() => jump(i * 25)}
                >
                  {i * 25 + 1}–{Math.min(total, (i + 1) * 25)}
                </button>
              ))}
            </div>
          )}
          <div className="questionNav">{rows.slice(start, end).map(numberButton)}</div>
          <div className="examUXLegend">
            <span>
              <i className="saved" />
              Answered
            </span>
            <span>
              <i className="current" />
              Current
            </span>
            <span>
              <i />
              Unanswered
            </span>
          </div>
          <button
            type="button"
            className="psUnansweredLink"
            data-boundary={!unanswered}
            disabled={locked || !unanswered || reviewOpen}
            onClick={() => openReview(false)}
          >
            {unanswered ? `${unanswered} unanswered · View questions` : 'All questions answered'}
          </button>
        </section>
      </div>
      <div className="examUXActions">
        <div className="actions psStepButtons">
          <button
            type="button"
            className="button secondary"
            data-boundary={index === 0}
            disabled={locked || reviewOpen || index === 0}
            onClick={() => jump(index - 1)}
          >
            ← Previous
          </button>
          <button
            type="button"
            className="button"
            data-boundary={index === total - 1}
            disabled={locked || reviewOpen || index === total - 1}
            onClick={() => jump(index + 1)}
          >
            Next →
          </button>
        </div>
        <div className="examUXSubmit">
          <button
            type="button"
            className="psUnansweredLink psMobileUnanswered"
            data-boundary={!unanswered}
            disabled={locked || !unanswered || reviewOpen}
            onClick={() => openReview(false)}
          >
            {unanswered ? `${unanswered} unanswered · View questions` : 'All questions answered'}
          </button>
          <small className="psDesktopCount">{unanswered} unanswered</small>
          <button
            type="button"
            className="button"
            disabled={locked || reviewOpen}
            onClick={() => openReview(true)}
          >
            Review &amp; submit
          </button>
        </div>
      </div>
      <small className="examUXFoot">
        {pendingOption !== null ? 'Saving answer…' : 'Answers are saved automatically.'}
      </small>
      <dialog
        ref={dialog}
        className="psReviewDialog"
        aria-labelledby="mockReviewTitle"
        onCancel={(event) => {
          event.preventDefault();
          closeReview();
        }}
      >
        <div className="psReviewTop">
          <div>
            <h2 id="mockReviewTitle">{reviewMode ? 'Review your exam' : 'Unanswered questions'}</h2>
            <p>
              {reviewMode
                ? 'Check your saved answers before submitting.'
                : 'Choose a question to continue.'}
            </p>
          </div>
          <button
            type="button"
            className="psCloseReview"
            disabled={busy}
            aria-label="Close review"
            onClick={closeReview}
          >
            ×
          </button>
        </div>
        {error && (
          <div className="mockWarning" role="alert">
            {error}{' '}
            <button type="button" className="button secondary" disabled={busy} onClick={onRetry}>
              Try again
            </button>
          </div>
        )}
        <div className="psReviewStats">
          <div>
            <strong>{total}</strong>
            <small>Questions</small>
          </div>
          <div className="psReviewAnswered">
            <strong>{answered}</strong>
            <small>Answered</small>
          </div>
          <div className="psReviewPending">
            <strong>{unanswered}</strong>
            <small>Unanswered</small>
          </div>
        </div>
        <div
          className="examUXProgress"
          role="progressbar"
          aria-label="Saved answers"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
        >
          <i style={{ width: `${(100 * answered) / total}%` }} />
        </div>
        <p className={unanswered ? 'psReviewWarning' : 'psReviewComplete'}>
          {unanswered
            ? `You have ${unanswered} unanswered ${unanswered === 1 ? 'question' : 'questions'}.`
            : 'All questions have saved answers.'}
        </p>
        <div className="psReviewFilters" role="group" aria-label="Filter questions">
          {['all', 'unanswered', 'answered'].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
        <div className="psReviewQuestionList" tabIndex={0} aria-label="Review question numbers">
          <div className="questionNav psReviewNumbers">{visible.map(numberButton)}</div>
          {!visible.length && <p className="psReviewEmpty">No questions in this category.</p>}
        </div>
        <div className="examUXLegend">
          <span>
            <i className="saved" />
            Answered
          </span>
          <span>
            <i className="current" />
            Current
          </span>
          <span>
            <i />
            Unanswered
          </span>
        </div>
        <div className="psReviewActions">
          {firstUnanswered && (
            <button
              type="button"
              className="button psContinue"
              disabled={locked}
              onClick={() => jump(firstUnanswered.index)}
            >
              Continue unanswered questions
            </button>
          )}
          {reviewMode && (
            <>
              <button
                type="button"
                className="button psFinalSubmit"
                disabled={locked || !reviewOpen}
                onClick={() => {
                  if (!locked && !saving.current && reviewOpen) onSubmit();
                }}
              >
                {unanswered ? 'Submit exam anyway' : 'Submit exam'}
              </button>
              <p>
                After submitting, you cannot change your answers. The exam timer continues during
                review.
              </p>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
