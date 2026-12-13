import React from 'react';

interface MentorMarkdownProps {
  content: string;
  compact?: boolean;
}

/**
 * Lightweight, zero-XSS React Markdown renderer for AI Mentor responses.
 * Renders headings, bold/italic, inline code, fenced code/formula blocks,
 * bullet & numbered lists, blockquotes, and markdown tables safely without raw HTML injection.
 */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b_${keyIdx++}`} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c_${keyIdx++}`}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`i_${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

export const MentorMarkdown: React.FC<MentorMarkdownProps> = React.memo(({ content, compact = false }) => {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code / formula block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`code_${blockKey++}`}
          className="my-2 p-3 rounded-xl bg-slate-900 text-slate-100 border border-slate-800 overflow-x-auto text-xs font-mono leading-relaxed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseRow(lines[i]));
        i++;
      }

      blocks.push(
        <div key={`tbl_${blockKey++}`} className="my-2 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx} className="border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/70">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-1.5 text-slate-700 dark:text-slate-300 tabular-nums">
                      {renderInline(r[cIdx] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls = compact
        ? level <= 2
          ? 'text-sm font-bold text-slate-900 dark:text-white mt-3 first:mt-0 mb-1'
          : 'text-xs font-bold text-slate-900 dark:text-slate-100 mt-2.5 first:mt-0 mb-1'
        : level <= 2
          ? 'text-base font-bold text-slate-900 dark:text-white mt-5 first:mt-0 mb-1.5 tracking-tight'
          : 'text-sm font-semibold text-slate-900 dark:text-slate-100 mt-4 first:mt-0 mb-1';
      blocks.push(
        <div key={`h_${blockKey++}`} className={cls}>
          {renderInline(text)}
        </div>,
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr_${blockKey++}`} className="my-2.5 border-slate-200 dark:border-slate-800" />);
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q_${blockKey++}`}
          className="my-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs italic text-slate-700 dark:text-slate-300"
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul_${blockKey++}`} className="my-2 pl-5 space-y-1.5 list-disc marker:text-slate-400 dark:marker:text-slate-500">
          {items.map((item, idx) => (
            <li key={idx} className={compact ? 'text-xs leading-relaxed' : 'text-sm md:text-[15px] leading-relaxed'}>
              {renderInline(item)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol_${blockKey++}`} className="my-2 pl-5 space-y-1.5 list-decimal marker:text-slate-500 dark:marker:text-slate-400 marker:font-mono marker:font-semibold">
          {items.map((item, idx) => (
            <li key={idx} className={compact ? 'text-xs leading-relaxed' : 'text-sm md:text-[15px] leading-relaxed'}>
              {renderInline(item)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|[-*•]\s+|\d+[.)]\s+|>\s?|---+|\*\*\*+)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p_${blockKey++}`} className={compact ? 'text-xs leading-relaxed my-1.5 first:mt-0 last:mb-0' : 'text-sm md:text-[15px] leading-7 my-2.5 first:mt-0 last:mb-0'}>
        {renderInline(paraLines.join(' '))}
      </p>,
    );
  }

  return <div className="text-slate-700 dark:text-slate-200 break-words">{blocks}</div>;
});

MentorMarkdown.displayName = 'MentorMarkdown';
