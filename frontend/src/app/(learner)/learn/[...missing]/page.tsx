import { notFound } from 'next/navigation';

/** Any /learn/... URL no other route matches (Q414). */
export default function MissingLearnPage(): never {
  notFound();
}
