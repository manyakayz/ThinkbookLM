import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFlashcards, parseQuiz, parseMindmap, parseSlides } from './parsers.js';

test('flashcards: JSON, fenced JSON and legacy text', () => {
  assert.equal(parseFlashcards('{"cards":[{"front":"a","back":"b"}]}').length, 1);
  assert.equal(parseFlashcards('<think>x</think>```json\n{"cards":[{"question":"a","answer":"b"}]}\n```')[0].back, 'b');
  const legacy = 'Card 1:\nQ: What is X?\nA: It is Y.\n\nCard 2:\nQ: What is Z?\nA: It is W.';
  const c = parseFlashcards(legacy);
  assert.equal(c.length, 2);
  assert.equal(c[1].front, 'What is Z?');
  assert.equal(parseFlashcards('nothing useful'), null);
});

test('quiz: JSON with letter answer and legacy answer key', () => {
  const q = parseQuiz('{"questions":[{"question":"q","options":["A) x","B) y"],"answer":"B","explanation":"e"}]}');
  assert.equal(q[0].answer, 1);
  assert.equal(q[0].options[0], 'x');
  const legacy = '1. What is 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\n\n2. Capital of France?\nA) Rome\nB) Paris\nC) Oslo\nD) Bern\n\n**Answer Key**\n1. B - Basic arithmetic.\n2. B - Paris is the capital.';
  const l = parseQuiz(legacy);
  assert.equal(l.length, 2);
  assert.equal(l[0].answer, 1);
  assert.match(l[1].explanation, /Paris/);
  assert.equal(parseQuiz('hello'), null);
});

test('mindmap: JSON tree and markdown outline', () => {
  const m = parseMindmap('{"title":"T","children":[{"title":"A","children":[{"title":"A1","children":[]}]},{"title":"B"}]}');
  assert.equal(m.title, 'T');
  assert.equal(m.children[0].children[0].title, 'A1');
  const md = '# Photosynthesis\n## Inputs\n- Sunlight\n- Water\n## Outputs\n- Glucose';
  const o = parseMindmap(md);
  assert.equal(o.title, 'Photosynthesis');
  assert.equal(o.children.length, 2);
  assert.equal(o.children[0].children.length, 2);
  assert.equal(parseMindmap('plain text'), null);
});

test('slides: splits on Slide N headings', () => {
  const s = parseSlides('Slide 1: Intro\n- a\n- b\n\nSlide 2: Body\n- c');
  assert.equal(s.length, 2);
  assert.equal(s[0].title, 'Intro');
  assert.equal(parseSlides('no slides here'), null);
});
