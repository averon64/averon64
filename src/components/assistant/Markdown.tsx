import type { ReactNode } from 'react';

/**
 * The small part of Markdown the model writes, as React elements: paragraphs, lists, headings,
 * bold, italics, inline code, code blocks, links and e-mail addresses. Model output is untrusted,
 * so nothing is ever inserted as HTML, and links go only to http(s) and mailto addresses.
 * Half-finished text (mid-stream) renders sensibly: an unclosed code block is shown as code.
 */

type List = { type: 'ul' | 'ol'; items: string[]; /** An ordered list's first number. */ start: number };
type Block = { type: 'p' | 'h' | 'code'; text: string } | List;

function blocks(source: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  let list: List | null = null;
  let code: string[] | null = null;
  const endPara = () => {
    if (para.length) out.push({ type: 'p', text: para.join(' ') });
    para = [];
  };
  const endList = () => {
    if (list) out.push(list);
    list = null;
  };
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (code) {
      if (/^\s*```/.test(line)) {
        out.push({ type: 'code', text: code.join('\n') });
        code = null;
      } else code.push(line);
      continue;
    }
    if (/^\s*```/.test(line)) {
      endPara();
      endList();
      code = [];
      continue;
    }
    const bullet = /^\s*[-*+•]\s+(.*)$/.exec(line);
    const number = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (bullet || number) {
      endPara();
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) {
        endList();
        list = { type, items: [], start: number ? Number(number[1]) : 1 };
      }
      list.items.push(bullet ? bullet[1] : number![2]);
      continue;
    }
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      endPara();
      endList();
      out.push({ type: 'h', text: heading[1] });
      continue;
    }
    // a blank line ends a paragraph, but not a list: the model often leaves one between items,
    // and the list goes on if the next line is another item (or indented under the last one)
    if (!line.trim()) {
      endPara();
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    endList();
    para.push(line.trim());
  }
  if (code) out.push({ type: 'code', text: code.join('\n') });
  endPara();
  endList();
  return out;
}

const TOKEN =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\s\n][^*\n]*\*)|(\[[^\]\n]+\]\([^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function link(href: string, label: ReactNode, key: string): ReactNode {
  const external = !href.startsWith('mailto:');
  return (
    <a key={key} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>
      {label}
    </a>
  );
}

function inline(text: string, prefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const match of text.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const token = match[0];
    const key = `${prefix}-${i++}`;
    if (match[1]) out.push(<code key={key}>{token.slice(1, -1)}</code>);
    else if (match[2] || match[3]) out.push(<strong key={key}>{inline(token.slice(2, -2), key)}</strong>);
    else if (match[4]) out.push(<em key={key}>{inline(token.slice(1, -1), key)}</em>);
    else if (match[5]) {
      const [, label, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token) ?? [];
      const href = url ? safeHref(url) : null;
      out.push(href ? link(href, inline(label, key), key) : label);
    } else if (match[6]) {
      const href = safeHref(token);
      out.push(href ? link(href, token.replace(/^https?:\/\//, ''), key) : token);
    } else if (match[7]) out.push(link(`mailto:${token}`, token, key));
    last = start + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ text }: { text: string }) {
  return (
    <>
      {blocks(text).map((block, i) => {
        const key = `b${i}`;
        switch (block.type) {
          case 'p':
            return <p key={key}>{inline(block.text, key)}</p>;
          case 'h':
            return (
              <p key={key}>
                <strong>{inline(block.text, key)}</strong>
              </p>
            );
          case 'code':
            return (
              <pre key={key}>
                <code>{block.text}</code>
              </pre>
            );
          case 'ul':
          case 'ol': {
            const items = block.items.map((item, j) => <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>);
            // a list that picks up after a paragraph keeps its numbering ("2." stays 2)
            return block.type === 'ol' ? (
              <ol key={key} start={block.start === 1 ? undefined : block.start}>
                {items}
              </ol>
            ) : (
              <ul key={key}>{items}</ul>
            );
          }
        }
      })}
    </>
  );
}
