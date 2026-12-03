import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { stripThink } from './parsers';

// Renders LLM output as formatted Markdown. React escapes raw HTML by default
// (react-markdown does not render it), so model output cannot inject markup.
export default function MarkdownViewer({ content }) {
  return (
    <div className="md-viewer">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _n, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
          table: ({ node: _n, ...props }) => (
            <div className="md-table-wrap">
              <table {...props} />
            </div>
          ),
        }}
      >
        {stripThink(content)}
      </ReactMarkdown>
    </div>
  );
}
