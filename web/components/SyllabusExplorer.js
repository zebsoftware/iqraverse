'use client';
import React from 'react';
import { Glyph } from './Presentation.js';
import { syllabusView } from '../lib/syllabus-view.js';

function SubjectIcon({ name }) {
  const n = name.toLowerCase();
  const path = n.includes('network')
    ? 'M12 5v5M5 19v-5h14v5M12 14v5M3 19h4v3H3zm7 0h4v3h-4zm7 0h4v3h-4zM9 2h6v4H9z'
    : n.includes('programming')
      ? 'm8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18'
      : n.includes('operating')
        ? 'M3 4h18v13H3zM12 17v4M8 21h8'
        : n.includes('software')
          ? 'M9 3h6l1 3 3 1v6l-3 1-1 3H9l-1-3-3-1V7l3-1zM10 10h4'
          : n.includes('web')
            ? 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20'
            : n.includes('security')
              ? 'm12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6zm-4 10 3 3 5-5'
              : n.includes('database')
                ? 'M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0'
                : n.includes('problem')
                  ? 'M9 18h6m-5 3h4M8 15a7 7 0 1 1 8 0l-1 3H9z'
                  : n.includes('machine')
                    ? 'M4 4h6v6H4zM14 14h6v6h-6zM10 7h4a3 3 0 0 1 3 3v4M7 10v7h7'
                    : null;
  return path ? (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  ) : (
    <Glyph name="layers" size={21} />
  );
}
function Summary({ icon, value, label, detail, coverage, coral = false }) {
  return (
    <div className="syExplorerMetric">
      <span className={'premiumGlyph' + (coral ? ' coral' : '')}>
        <Glyph name={icon} size={25} />
      </span>
      <div>
        <strong>{value}</strong>
        <b>{label}</b>
        {detail && <small>{detail}</small>}
        {coverage !== null && coverage !== undefined && (
          <span className="syCoverage" aria-hidden="true">
            <span style={{ width: `${coverage}%` }} />
          </span>
        )}
      </div>
    </div>
  );
}
// Search and browse the selected published syllabus; delegate Learn and Practice actions to Workspace.
export default function SyllabusExplorer({
  variant,
  subjects,
  preferredSubject,
  progress,
  busy,
  canLearn,
  canPractice,
  onLearn,
  onPractice,
}) {
  const [query, setQuery] = React.useState('');
  const [subjectId, setSubjectId] = React.useState(preferredSubject);
  const { visible, current, total, assessed, coverage, records } = syllabusView(
    subjects,
    query,
    subjectId,
    variant,
    progress
  );
  const mode =
    progress?.mode === 'mock' ? 'Mock' : progress?.mode === 'practice' ? 'Practice' : 'Assessment';
  const count = visible.reduce((n, s) => n + s.rows.length, 0);
  return (
    <section className="syExplorer" aria-busy={busy}>
      <div className="syExplorerMetrics">
        <Summary icon="layers" value={subjects.length} label="Subjects" />
        <Summary icon="book" value={total} label="Topics" coral />
        <Summary
          icon="chart"
          value={coverage === null ? '—' : coverage + '%'}
          label="Topic coverage"
          detail={
            coverage === null
              ? busy
                ? 'Loading assessment data'
                : 'Assessment data unavailable'
              : `${assessed} of ${total} topics attempted (${mode.toLowerCase()})`
          }
          coverage={coverage}
        />
      </div>
      <label className="syExplorerSearch">
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="1.8"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 5 5" />
        </svg>
        <input
          type="search"
          aria-label="Search subjects or topics"
          placeholder="Search subjects or topics..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
            Clear
          </button>
        )}
      </label>
      {query.trim() && (
        <p className="sySearchCount" role="status">
          {count} matching {count === 1 ? 'topic' : 'topics'} in {visible.length}{' '}
          {visible.length === 1 ? 'subject' : 'subjects'}
        </p>
      )}
      {(!canLearn || !canPractice) && (
        <p className="sySearchCount">
          {!canLearn && !canPractice
            ? 'Learning and practice are not available for this exam yet.'
            : !canLearn
              ? 'Learning materials are not available for this exam yet.'
              : 'Practice is not available for this exam yet.'}
        </p>
      )}
      {!visible.length ? (
        <div className="panel syEmpty">
          <h3>{query.trim() ? 'No matching subjects or topics' : 'No subjects available yet'}</h3>
          <p>
            {query.trim() ? 'Try another search.' : 'Check again when the syllabus is published.'}
          </p>
          {query && (
            <button className="button secondary" type="button" onClick={() => setQuery('')}>
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div className="syExplorerGrid">
          <section className="panel sySubjects">
            <h3>
              Subjects <span>({visible.length})</span>
            </h3>
            <div className="sySubjectDesktop" aria-label="Choose a subject">
              {visible.map(({ subject, rows }) => (
                <button
                  type="button"
                  key={subject.id}
                  disabled={busy}
                  className={'sySubject' + (current?.subject.id === subject.id ? ' selected' : '')}
                  aria-pressed={current?.subject.id === subject.id}
                  onClick={() => setSubjectId(subject.id)}
                >
                  <span className="sySubjectIcon">
                    <SubjectIcon name={subject.name} />
                  </span>
                  <span>
                    <strong>{subject.name}</strong>
                    <small>
                      {rows.length}
                      {query.trim() ? ' matching' : ''} topics
                    </small>
                  </span>
                  <span className="syChevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
            </div>
            <label className="sySubjectMobile field">
              <span>Select a subject</span>
              <select
                value={current?.subject.id || ''}
                onChange={(e) => setSubjectId(e.target.value)}
                disabled={busy}
              >
                {visible.map(({ subject, rows }) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name} ({rows.length})
                  </option>
                ))}
              </select>
            </label>
          </section>
          <section className="panel syTopics">
            <div className="syTopicHead">
              <span className="sySubjectIcon">
                <SubjectIcon name={current.subject.name} />
              </span>
              <div>
                <h3>{current.subject.name}</h3>
                <p>
                  {current.rows.length}
                  {query.trim() ? ' matching' : ' syllabus'} topics
                </p>
              </div>
            </div>
            <div className="syTopicLabels" aria-hidden="true">
              <span>#</span>
              <span>Topic</span>
              <span>Activity status</span>
              <span>Actions</span>
            </div>
            {current.rows.length === 0 && <p>No topics available in this subject.</p>}
            {current.rows.map(({ topic, index }) => {
              const answered = records.get(topic.id);
              const done = answered !== undefined && answered > 0;
              return (
                <div className="syTopicRow" key={topic.id}>
                  <span className="syTopicNumber">{String(index).padStart(2, '0')}</span>
                  <strong className="syTopicName">{topic.name}</strong>
                  <span className={'syAssessment' + (done ? ' assessed' : '')}>
                    <span aria-hidden="true">
                      {done ? '✓' : answered === undefined ? '—' : '○'}
                    </span>
                    {done ? 'Attempted' : answered === undefined ? 'Unavailable' : 'Not attempted'}
                  </span>
                  <div className="syTopicActions">
                    <button
                      type="button"
                      className="syLearn"
                      disabled={busy || !canLearn}
                      aria-label={'Learn ' + topic.name}
                      onClick={() => onLearn(current.subject.id, topic.id)}
                    >
                      <Glyph name="book" size={16} /> Learn
                    </button>
                    <button
                      type="button"
                      className="syPractice"
                      disabled={busy || !canPractice}
                      aria-label={'Practice ' + topic.name}
                      onClick={() => onPractice(current.subject.id, topic.id)}
                    >
                      <Glyph name="target" size={16} /> Practice
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </section>
  );
}
