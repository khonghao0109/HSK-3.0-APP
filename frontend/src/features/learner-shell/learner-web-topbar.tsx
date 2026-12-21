import Link from 'next/link';

import { SEARCH_QUERY_MAX_LENGTH } from '@/features/learner-dictionary/dictionary-display';

import { LearnerThemeButton } from './learner-theme-button';
import { ToastButton } from './learner-toast';
import { TOAST_NOTIFICATIONS } from './learner-toast-messages';
import { Icon } from '@/components/ui/icon';

/**
 * Top bar of the `.w-app` frame from 1024px (Q81), first in the page so Tab
 * runs sidebar → top bar → main. `search={false}` on Tra từ, which has its
 * own box (Q85). A header, so the chip and the buttons sit in a landmark
 * (axe region). `streakDays` only from the API the page already calls
 * (Q83); without it there is no chip.
 */
export function LearnerWebTopbar({
  search = true,
  streakDays = null,
}: {
  search?: boolean;
  streakDays?: number | null;
}) {
  return (
    <header className="w-top w-only">
      {search && (
        <form className="w-search" role="search" action="/learn/dictionary">
          <Icon name="search" />
          <input
            type="search"
            name="q"
            aria-label="Tra từ"
            placeholder="Tra từ"
            autoComplete="off"
            maxLength={SEARCH_QUERY_MAX_LENGTH}
          />
        </form>
      )}
      <div className="w-top__end">
        {streakDays !== null && (
          <span className="w-chip">
            <Icon name="flame" className="streak-icon" />
            <span className="sr-only">Chuỗi ngày học: </span>
            {streakDays}
            <span className="sr-only"> ngày</span>
          </span>
        )}
        <LearnerThemeButton />
        <ToastButton
          className="icon-btn"
          aria-label="Thông báo"
          message={TOAST_NOTIFICATIONS}
        >
          <Icon name="bell" />
        </ToastButton>
        <Link className="w-top__me" href="/learn/profile" aria-label="Hồ sơ">
          <Icon name="user" />
        </Link>
      </div>
    </header>
  );
}
