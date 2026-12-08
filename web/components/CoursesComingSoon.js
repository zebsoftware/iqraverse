'use client';
import React from 'react';
import { Glyph } from './Presentation.js';

// Student course placeholder. No course records or enrollment actions are fabricated.
const plannedFeatures = [
  { icon: 'video', title: 'Video lectures', description: 'Instructor-led explanations' },
  { icon: 'book', title: 'Structured lessons', description: 'Organised learning paths' },
  { icon: 'chart', title: 'Course progress', description: 'Track your learning journey' },
];

function FeatureIcon({ name }) {
  if (name !== 'video') return <Glyph name={name} size={23} />;
  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m10 9 5 3-5 3z" />
    </svg>
  );
}

// Placeholder for planned courses; do not present unavailable course content as published.
export default function CoursesComingSoon({ busy, learningAvailable, navigate }) {
  return (
    <div className="coursesPreview">
      <section className="panel coursesPreviewHero">
        <div className="coursesPreviewCopy">
          <span className="coursesPreviewTag">Coming soon</span>
          <h3>A more structured way to learn.</h3>
          <p>Instructor-guided courses designed to support your examination preparation.</p>
        </div>
        <div className="coursesPreviewArt" aria-hidden="true">
          <svg viewBox="0 0 160 128" width="160" height="128" fill="none">
            <rect x="15" y="7" width="130" height="114" rx="23" fill="currentColor" opacity=".07" />
            <path
              d="M80 23 145 49 80 76 15 49Z"
              fill="currentColor"
              opacity=".16"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M80 23 145 49 80 76 15 49Z"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M41 61v23c25 18 53 18 78 0V61"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path d="M145 49v34" stroke="var(--iq-coral)" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="145" cy="87" r="4" fill="var(--iq-coral)" />
          </svg>
        </div>
      </section>
      <section aria-labelledby="courses-planned-title" className="coursesPreviewFeatures">
        <h4 id="courses-planned-title">Planned course experience</h4>
        <div className="coursesPreviewGrid">
          {plannedFeatures.map((feature) => (
            <div className="panel coursesPreviewFeature" key={feature.title}>
              <span className="coursesPreviewIcon">
                <FeatureIcon name={feature.icon} />
              </span>
              <div>
                <h5>{feature.title}</h5>
                <p>{feature.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      <div className="coursesPreviewAction">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => navigate(learningAvailable ? '/student/learn' : '/student')}
        >
          {learningAvailable ? 'Explore Learning Hub' : 'Back to Overview'}{' '}
          <Glyph name="arrow" size={17} />
        </button>
      </div>
    </div>
  );
}
