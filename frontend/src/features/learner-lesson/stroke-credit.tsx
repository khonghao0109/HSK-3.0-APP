import { ExternalLink } from '@/features/learner-dictionary/source-credit';

import type { StrokeSource } from './stroke-data';

// Q365: the fixed credit line; the licence is the copy upstream ships at the
// commit pinned in DataSource.version (migration 20261119130000).
const MAKEMEAHANZI_URL = 'https://github.com/skishore/makemeahanzi';
const ARPHIC_LICENSE_URL =
  'https://github.com/skishore/makemeahanzi/blob/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/APL/english/ARPHICPL.TXT';

const isArphicStrokes = (source: StrokeSource) =>
  source.code === 'MAKEMEAHANZI_GRAPHICS' &&
  source.license === 'Arphic Public License';

/** Credit of the stroke data, under every screen that draws it (Q365). */
export function StrokeCredit({ source }: { source: StrokeSource }) {
  if (isArphicStrokes(source))
    return (
      <>
        Dữ liệu nét chữ:{' '}
        <ExternalLink href={MAKEMEAHANZI_URL}>Make Me a Hanzi</ExternalLink>{' '}
        (Shaunak Kishore), từ font Arphic PL KaitiM GB / UKai,{' '}
        <ExternalLink href={ARPHIC_LICENSE_URL}>
          Arphic Public License
        </ExternalLink>
      </>
    );
  return source.referenceUrl ? (
    <ExternalLink href={source.referenceUrl}>{source.attribution}</ExternalLink>
  ) : (
    <>{source.attribution}</>
  );
}
