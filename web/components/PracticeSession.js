'use client';
import React from 'react';
import { Glyph } from './Presentation.js';

// Saved answers are the source of truth; a skipped question remains unanswered.
// Derive review rows from available questions and saved-answer state.
function getReviewRows(items, answers) {
  return items.map((item, index) => ({
    id: item.id,
    index,
    answered: Boolean(answers[item.id]),
  }));
}

// Untimed practice presentation: question navigation, answer selection and pre-submit review.
export default function PracticeSession({
  attempt,
  index,
  answers,
  code,
  busy,
  onJump,
  onAnswer,
  onSubmit,
}) {
  const dialog = React.useRef(null);
  const questionHeading = React.useRef(null);
  const [filter, setFilter] = React.useState('all');
  const [reviewMode, setReviewMode] = React.useState(true);
  const [pendingOption, setPendingOption] = React.useState(null);
  const savingRef = React.useRef(false);
  const locked = busy || pendingOption !== null;
  const rows = getReviewRows(attempt.items, answers);
  const total = rows.length;
  const answered = rows.filter((row) => row.answered).length;
  const unanswered = total - answered;
  const firstUnanswered = rows.find((row) => !row.answered);
  const question = attempt.items[index];
  const page = Math.floor(index / 25);
  const start = page * 25;
  const end = Math.min(total, start + 25);
  const visibleRows = rows.filter(
    (row) => filter === 'all' || (filter === 'answered' ? row.answered : !row.answered)
  );

  // Native dialog provides keyboard focus containment and Escape-to-close.
  function openReview(isReview, initialFilter = 'all') {
    if (locked || !dialog.current || dialog.current.open) return;
    setReviewMode(isReview);
    setFilter(initialFilter);
    dialog.current.showModal();
  }

  function closeReview() {
    dialog.current?.close();
  }

  function jumpToQuestion(next) {
    if (locked || next < 0 || next >= total) return;
    closeReview();
    onJump(next);
    // Bring the question back into view after choosing a number on mobile.
    requestAnimationFrame(() => questionHeading.current?.focus());
  }

  function confirmSubmission() {
    if (locked || !dialog.current?.open || !reviewMode) return;
    closeReview();
    onSubmit();
  }

  // Show the chosen option immediately, but only count server-confirmed answers.
  // A failed request restores the previous saved selection and Workspace shows the error.
  async function selectAnswer(optionId) {
    if (locked || savingRef.current || answers[question.id] === optionId) return;
    savingRef.current = true;
    setPendingOption(optionId);
    try {
      await onAnswer(optionId);
    } finally {
      savingRef.current = false;
      setPendingOption(null);
    }
  }

  function questionButton(row) {
    return (
      <button
        type="button"
        key={row.id}
        disabled={locked}
        aria-current={index === row.index ? 'step' : undefined}
        aria-label={`Question ${row.index + 1}, ${row.answered ? 'answered' : 'unanswered'}`}
        className={`${index === row.index ? 'current ' : ''}${row.answered ? 'answered' : 'unanswered'}`}
        onClick={() => jumpToQuestion(row.index)}
      >
        {row.index + 1}
      </button>
    );
  }

  if (!question) return null;
  const displayedAnswer = pendingOption ?? answers[question.id];

  return (
    <main
      className={`assessment practiceUX examUX practiceSessionV2 psReviewV3 psPolishV4${pendingOption !== null ? ' psSavingAnswer' : ''}`}
    >
      {/* Header: real saved-answer progress, independent of question position. */}
      <header className="examUXHeader">
        <div>
          <span className="tag">{code} · Untimed practice</span>
          <h2>
            Question {index + 1} of {total}
          </h2>
        </div>
        <div className="practiceSaved" role="status">
          <strong>
            {answered}/{total}
          </strong>
          <small>
            {pendingOption !== null ? 'Saving answer…' : busy ? 'Working…' : 'Answers saved'}
          </small>
        </div>
      </header>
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

      <div className="examUXGrid practiceQuizGrid">
        <section className="panel examUXQuestion" aria-label="Current question">
          <span className="eyebrow">Question {index + 1}</span>
          <h2 className="question" ref={questionHeading} tabIndex={-1}>
            {question.prompt}
          </h2>
          <div className="examUXOptions">
            {question.options.map((option, i) => (
              <button
                type="button"
                aria-disabled={locked}
                aria-pressed={displayedAnswer === option.id}
                key={option.id}
                className={`option ${displayedAnswer === option.id ? 'selected' : ''}`}
                onClick={() => selectAnswer(option.id)}
              >
                <b>{String.fromCharCode(65 + i)}</b>
                <span>{option.label}</span>
                <i className="psChoiceIndicator" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Desktop navigator. Page groups keep large quizzes compact. */}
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
                  aria-pressed={page === i}
                  disabled={locked}
                  onClick={() => jumpToQuestion(i * 25)}
                >
                  {i * 25 + 1}–{Math.min(total, (i + 1) * 25)}
                </button>
              ))}
            </div>
          )}
          <div className="questionNav">{rows.slice(start, end).map(questionButton)}</div>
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
            disabled={locked || !unanswered}
            onClick={() => openReview(false, 'unanswered')}
          >
            <Glyph name="quiz" size={17} />{' '}
            {unanswered ? `${unanswered} unanswered · View questions` : 'All questions answered'}
          </button>
        </section>
      </div>

      {/* A student can skip, return, or revise saved answers before submitting. */}
      <div className="examUXActions">
        <div className="actions psStepButtons">
          <button
            type="button"
            className="button secondary"
            data-boundary={index === 0}
            disabled={locked || index === 0}
            onClick={() => onJump(index - 1)}
          >
            ← Previous
          </button>
          <button
            type="button"
            className="button"
            data-boundary={index === total - 1}
            disabled={locked || index === total - 1}
            onClick={() => onJump(index + 1)}
          >
            Next →
          </button>
        </div>
        <div className="examUXSubmit">
          <button
            type="button"
            className="psUnansweredLink psMobileUnanswered"
            disabled={locked || !unanswered}
            onClick={() => openReview(false, 'unanswered')}
          >
            {unanswered ? `${unanswered} unanswered · View questions` : 'All questions answered'}
          </button>
          <small className="psDesktopCount">{unanswered} unanswered</small>
          <button
            type="button"
            className="button"
            disabled={locked}
            onClick={() => openReview(true, unanswered ? 'unanswered' : 'all')}
          >
            Review &amp; submit
          </button>
        </div>
      </div>
      <small className="examUXFoot">
        Practice is untimed. Review your answers after submission.
      </small>

      {/* Review dialog: all counts and question statuses come from saved answers. */}
      <dialog ref={dialog} className="psReviewDialog" aria-labelledby="psReviewTitle">
        <div className="psReviewTop">
          <div>
            <h2 id="psReviewTitle">{reviewMode ? 'Review your quiz' : 'Jump to question'}</h2>
            <p>
              {reviewMode
                ? 'Check your saved answers before submitting.'
                : 'Choose a question to continue practising.'}
            </p>
          </div>
          <button
            type="button"
            className="psCloseReview"
            aria-label="Close review"
            onClick={closeReview}
          >
            ×
          </button>
        </div>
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
        <div className="psReviewQuestionList" aria-label="Review question numbers" tabIndex={0}>
          <div className="questionNav psReviewNumbers">{visibleRows.map(questionButton)}</div>
          {!visibleRows.length && (
            <p className="psReviewEmpty">No {filter === 'all' ? 'matching' : filter} questions.</p>
          )}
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
              onClick={() => jumpToQuestion(firstUnanswered.index)}
            >
              Continue unanswered questions
            </button>
          )}
          {reviewMode && (
            <>
              <p>After submitting, you cannot change your answers.</p>
              <button
                type="button"
                className="button psFinalSubmit"
                disabled={locked}
                onClick={confirmSubmission}
              >
                {unanswered ? 'Submit quiz anyway' : 'Submit quiz'}
              </button>
            </>
          )}
        </div>
      </dialog>
    </main>
  );
}
