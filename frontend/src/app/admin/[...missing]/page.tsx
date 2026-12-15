import { notFound } from 'next/navigation';

/** Any /admin/... URL no other route matches (Q438). */
export default function MissingAdminPage(): never {
  notFound();
}
