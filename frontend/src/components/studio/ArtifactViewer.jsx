import MarkdownViewer from './MarkdownViewer';
import FlashcardsView from './FlashcardsView';
import QuizView from './QuizView';
import MindMapView from './MindMapView';
import SlidesView from './SlidesView';
import DataTableView from './DataTableView';
import { parseFlashcards, parseQuiz, parseMindmap, parseSlides, parseDataTable } from './parsers';

// Picks the right component for a studio artifact. Anything that cannot be
// parsed into the structured form falls back to formatted Markdown.
export default function ArtifactViewer({ artifact }) {
  const { tool_id: tool, content } = artifact;
  if (tool === 'flashcards') {
    const cards = parseFlashcards(content);
    if (cards) return <FlashcardsView key={artifact.id} cards={cards} />;
  } else if (tool === 'quiz') {
    const questions = parseQuiz(content);
    if (questions) return <QuizView key={artifact.id} questions={questions} />;
  } else if (tool === 'mindmap') {
    const root = parseMindmap(content);
    if (root) return <MindMapView key={artifact.id} root={root} />;
  } else if (tool === 'slides') {
    const slides = parseSlides(content);
    if (slides) return <SlidesView key={artifact.id} slides={slides} />;
  } else if (tool === 'datatable') {
    const tables = parseDataTable(content);
    if (tables) return <DataTableView key={artifact.id} tables={tables} />;
  }
  return <MarkdownViewer content={content} />;
}
