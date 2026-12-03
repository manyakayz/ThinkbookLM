import { useState } from 'react';
import MarkdownViewer from './MarkdownViewer';

export default function SlidesView({ slides }) {
  const [i, setI] = useState(0);
  const s = slides[i];
  return (
    <div className="quiz-root" data-testid="slides-view">
      <div className="fc-toolbar">
        <span>
          Slide {i + 1} of {slides.length}
        </span>
      </div>
      <div className="slide-card">
        <h3>{s.title}</h3>
        <MarkdownViewer content={s.body} />
      </div>
      <div className="fc-actions">
        <button type="button" className="nlm-pill-btn" disabled={i === 0} onClick={() => setI(i - 1)}>
          ← Previous
        </button>
        <button type="button" className="nlm-pill-btn" disabled={i === slides.length - 1} onClick={() => setI(i + 1)}>
          Next →
        </button>
      </div>
    </div>
  );
}
