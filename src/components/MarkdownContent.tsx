import React, { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

export function MarkdownContent({ text }: { text: string }) {
  const html = useMemo(() => {
    const raw = marked.parse(text || '', { async: false, breaks: true }) as string;
    return DOMPurify.sanitize(raw);
  }, [text]);

  return (
    <div
      className="notebook-prose"
      // Sanitized with DOMPurify before rendering
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
