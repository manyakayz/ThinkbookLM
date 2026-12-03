import { useState } from 'react';

export default function FlashcardsView({ cards }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState({});
  const [grid, setGrid] = useState(false);
  const card = cards[index];
  const knownCount = Object.values(known).filter(Boolean).length;

  const go = (d) => {
    setIndex((i) => (i + d + cards.length) % cards.length);
    setFlipped(false);
  };

  return (
    <div className="fc-root" data-testid="flashcards-view">
      <div className="fc-toolbar">
        <span>
          {grid ? `${cards.length} cards` : `Card ${index + 1} of ${cards.length}`} · {knownCount} known
        </span>
        <button type="button" className="nlm-pill-btn" onClick={() => setGrid((g) => !g)}>
          {grid ? 'Study mode' : 'View all'}
        </button>
      </div>

      {grid ? (
        <div className="fc-grid">
          {cards.map((c, i) => (
            <FlipCard key={i} card={c} small />
          ))}
        </div>
      ) : (
        <>
          <FlipCard card={card} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
          <div className="fc-actions">
            <button type="button" className="nlm-pill-btn" onClick={() => go(-1)}>
              ← Previous
            </button>
            <button
              type="button"
              className="nlm-pill-btn"
              onClick={() => setKnown((k) => ({ ...k, [index]: !k[index] }))}
              style={known[index] ? { borderColor: '#4ade80', color: '#4ade80' } : undefined}
            >
              {known[index] ? '✓ Known' : 'Mark as known'}
            </button>
            <button type="button" className="nlm-pill-btn" onClick={() => go(1)}>
              Next →
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function FlipCard({ card, flipped: controlled, onFlip, small = false }) {
  const [own, setOwn] = useState(false);
  const flipped = controlled ?? own;
  const toggle = onFlip || (() => setOwn((f) => !f));
  return (
    <button
      type="button"
      className={`fc-card${flipped ? ' is-flipped' : ''}${small ? ' fc-small' : ''}`}
      onClick={toggle}
      aria-label={flipped ? 'Show question' : 'Show answer'}
    >
      <span className="fc-inner">
        <span className="fc-face fc-front">
          <span className="fc-label">Question</span>
          <span className="fc-text">{card.front}</span>
          <span className="fc-hint">Click to flip</span>
        </span>
        <span className="fc-face fc-back">
          <span className="fc-label">Answer</span>
          <span className="fc-text">{card.back}</span>
        </span>
      </span>
    </button>
  );
}
