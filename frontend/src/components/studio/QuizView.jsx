import { useState } from 'react';

const LETTERS = 'ABCDEFGH';

export default function QuizView({ questions }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [done, setDone] = useState(false);

  const q = questions[step];
  const answeredAll = questions.every((_, i) => answers[i] !== undefined);
  const score = questions.reduce((n, item, i) => n + (answers[i] === item.answer ? 1 : 0), 0);

  const restart = () => {
    setAnswers({});
    setStep(0);
    setDone(false);
  };

  if (done) {
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="quiz-root" data-testid="quiz-results">
        <div className="quiz-score">
          <div className="quiz-score-num">
            {score} / {questions.length}
          </div>
          <div className="quiz-score-pct">{pct}% correct</div>
        </div>
        {questions.map((item, i) => {
          const ok = answers[i] === item.answer;
          return (
            <div key={i} className={`quiz-review ${ok ? 'ok' : 'bad'}`}>
              <div className="quiz-q">
                {ok ? '✅' : '❌'} {i + 1}. {item.question}
              </div>
              <div className="quiz-line">
                Your answer:{' '}
                <strong>{answers[i] !== undefined ? `${LETTERS[answers[i]]}. ${item.options[answers[i]]}` : 'Skipped'}</strong>
              </div>
              {!ok && (
                <div className="quiz-line">
                  Correct answer:{' '}
                  <strong>
                    {LETTERS[item.answer]}. {item.options[item.answer]}
                  </strong>
                </div>
              )}
              {item.explanation && <div className="quiz-expl">💡 {item.explanation}</div>}
            </div>
          );
        })}
        <div className="fc-actions">
          <button type="button" className="nlm-pill-btn" onClick={() => setDone(false)}>
            Review questions
          </button>
          <button type="button" className="nlm-pill-btn-white" onClick={restart}>
            Retake quiz
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="quiz-root" data-testid="quiz-view">
      <div className="fc-toolbar">
        <span>
          Question {step + 1} of {questions.length}
        </span>
        <span>{Object.keys(answers).length} answered</span>
      </div>
      <div className="quiz-progress">
        <div style={{ width: `${((step + 1) / questions.length) * 100}%` }} />
      </div>
      <div className="quiz-q">{q.question}</div>
      <div className="quiz-options" role="radiogroup">
        {q.options.map((opt, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={answers[step] === i}
            className={`quiz-option${answers[step] === i ? ' selected' : ''}`}
            onClick={() => setAnswers((a) => ({ ...a, [step]: i }))}
          >
            <span className="quiz-letter">{LETTERS[i]}</span>
            <span>{opt}</span>
          </button>
        ))}
      </div>
      <div className="fc-actions">
        <button type="button" className="nlm-pill-btn" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
          ← Back
        </button>
        {step < questions.length - 1 ? (
          <button type="button" className="nlm-pill-btn-white" disabled={answers[step] === undefined} onClick={() => setStep((s) => s + 1)}>
            Next →
          </button>
        ) : (
          <button type="button" className="nlm-pill-btn-white" disabled={!answeredAll} onClick={() => setDone(true)}>
            Submit quiz
          </button>
        )}
      </div>
    </div>
  );
}
