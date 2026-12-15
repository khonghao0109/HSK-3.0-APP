import { notFound } from 'next/navigation';

/** Any URL no other route matches, outside /learn and /admin (Q438). */
export default function MissingPage(): never {
  notFound();
}
