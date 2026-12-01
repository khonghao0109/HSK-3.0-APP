import type { ReactNode } from 'react';

// Q196: Zod-free so the client word page, the review card and the public
// footer (server) can all import it (client-bundle-guard.spec.ts).

export const CEDICT_URL =
  'https://www.mdbg.net/chinese/dictionary?page=cc-cedict';

const CC_BY_SA_4_DEED = 'https://creativecommons.org/licenses/by-sa/4.0/';

/** Only licences the data really carries; anything else shows no licence. */
export const LICENSE_DEEDS: Readonly<Record<string, string>> = {
  'CC BY-SA 4.0': CC_BY_SA_4_DEED,
};

export type CreditSource = {
  name: string;
  license: string | null;
  attribution: string | null;
};

export function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children} <span className="sr-only">(mở tab mới)</span>
    </a>
  );
}

/** "Tên · attribution · giấy phép" when the licence maps to a deed, else the name. */
export function SourceCredit({ source }: { source: CreditSource }) {
  const deed = source.license ? LICENSE_DEEDS[source.license] : undefined;
  if (!deed || !source.license) return <>{source.name}</>;
  return (
    <>
      {source.name}
      {source.attribution ? ` · ${source.attribution}` : null}
      {' · '}
      <ExternalLink href={deed}>{source.license}</ExternalLink>
    </>
  );
}

/** Q196: the public footer line (TL wording). */
export function CedictFooterCredit() {
  return (
    <p className="src-credit">
      Dữ liệu nghĩa tiếng Anh:{' '}
      <ExternalLink href={CEDICT_URL}>CC-CEDICT</ExternalLink> (MDBG), giấy phép{' '}
      <ExternalLink href={CC_BY_SA_4_DEED}>CC BY-SA 4.0</ExternalLink>
    </p>
  );
}

/** Q196: the line under an English (CC-CEDICT) meaning. */
export function CedictMeaningCredit() {
  return (
    <p className="src-credit">
      Nghĩa tiếng Anh: <ExternalLink href={CEDICT_URL}>CC-CEDICT</ExternalLink>
      {', '}
      <ExternalLink href={CC_BY_SA_4_DEED}>CC BY-SA 4.0</ExternalLink>
    </p>
  );
}
