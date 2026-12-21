import Link from 'next/link';

import { LearnerBackButton } from '@/features/learner-auth/learner-back-button';
import { LearnerBrand } from '@/features/learner-shell/learner-brand';
import { LearnerPublicFooter } from '@/features/learner-shell/learner-public-footer';

import {
  parseLegalMarkdown,
  type LegalBlock,
  type LegalInline,
} from './legal-markdown';
import { LEGAL_TEXT } from './legal-text.generated';
import { PublicCursor } from '@/features/learner-shell/public-cursor';

const DOCUMENTS = [
  {
    type: 'terms',
    href: '/terms',
    title: 'Điều khoản sử dụng',
    bar: 'Điều khoản',
  },
  {
    type: 'privacy',
    href: '/privacy',
    title: 'Chính sách bảo mật',
    bar: 'Bảo mật',
  },
] as const;

function Inline({ parts }: { parts: LegalInline[] }) {
  return parts.map((part, index) => {
    if (part.href?.startsWith('/')) {
      return (
        <Link key={index} href={part.href}>
          {part.text}
        </Link>
      );
    }
    if (part.href) {
      return (
        <a key={index} href={part.href} rel="noreferrer">
          {part.text}
        </a>
      );
    }
    return part.bold ? <b key={index}>{part.text}</b> : part.text;
  });
}

function Block({ block }: { block: LegalBlock }) {
  switch (block.kind) {
    case 'heading': {
      const Heading = `h${block.level}` as const;
      return <Heading>{block.text}</Heading>;
    }
    case 'paragraph':
      return (
        <p>
          <Inline parts={block.content} />
        </p>
      );
    case 'list':
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>
              <Inline parts={item} />
            </li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <table>
          <thead>
            <tr>
              {block.head.map((cell, index) => (
                <th key={index} scope="col">
                  <Inline parts={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, column) => (
                  <td key={column}>
                    <Inline parts={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
}

/**
 * `/terms` and `/privacy` (M2.1f): the full text of docs/legal, one copy in the
 * DOM at every width. Below 1024px the mobile app bar; from 1024px the frame of
 * `docs/ui_reference/web/terms.html` (public nav, document list, footer).
 */
export function LegalPage({ type }: { type: 'terms' | 'privacy' }) {
  const [terms, privacy] = DOCUMENTS;
  const [current, other] =
    type === 'terms' ? [terms, privacy] : [privacy, terms];
  return (
    <div className="w-public">
      <PublicCursor />
      <header className="w-pubnav w-only">
        <LearnerBrand href="/" />
        <div className="w-pubnav__end">
          <Link className="btn w-btn btn--outline" href="/sign-in">
            Đăng nhập
          </Link>
        </div>
      </header>

      <div className="app">
        <header className="appbar m-only">
          <LearnerBackButton fallbackHref="/" className="icon-btn" />
          <span className="appbar__title">{current.bar}</span>
          <span></span>
        </header>

        <main className="static-page">
          <div className="w-wrap legal">
            <nav className="legal__toc w-only" aria-label="Tài liệu pháp lý">
              <p className="legal__toc-title" aria-hidden="true">
                Tài liệu pháp lý
              </p>
              <ul>
                {DOCUMENTS.map((item) => (
                  <li key={item.type}>
                    <Link
                      href={item.href}
                      aria-current={item.type === type ? 'page' : undefined}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-file-text" />
                      </svg>
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <article className="legal__doc">
              <LearnerBackButton
                fallbackHref="/"
                className="legal__back w-only"
              >
                Quay lại
              </LearnerBackButton>
              <div className="legal__text">
                {parseLegalMarkdown(LEGAL_TEXT[type]).map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </div>
              <p className="w-muted legal__see w-only">
                Xem thêm: <Link href={other.href}>{other.title}</Link>
              </p>
            </article>
          </div>
        </main>
      </div>

      <LearnerPublicFooter />
    </div>
  );
}
