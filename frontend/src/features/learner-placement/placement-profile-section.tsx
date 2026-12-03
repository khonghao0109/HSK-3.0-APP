import Link from 'next/link';

import { Icon } from '@/components/ui/icon';
import { formatExamDate } from '@/features/learner-exam/exam-result-model';

import { PLACEMENT_RESULT_HREF, PLACEMENT_TEST_HREF } from './placement-model';
import {
  CONFIDENCE_LABELS,
  recommendedLabel,
  type PlacementResult,
} from './placement-result-model';

function Row({
  href,
  icon,
  title,
  detail,
}: {
  href: string;
  icon: string;
  title: string;
  detail: string;
}) {
  return (
    <Link className="privacy-rights__link" href={href}>
      <Icon name={icon} />
      <span className="grow">
        <b>{title}</b>
        <small>{detail}</small>
      </span>
      <Icon name="chevron-right" className="privacy-rights__chev" />
    </Link>
  );
}

/**
 * M2.3b Pha B: the profile entry (spec §1.1), for every course kind (Q374).
 * The profile mockups have no placement row, so it reuses the settings rows.
 */
export function PlacementProfileSection({
  latest,
}: {
  latest: PlacementResult | null;
}) {
  return (
    <section
      className="profile__placement"
      aria-labelledby="profile-placement-title"
    >
      <h2 className="profile__h2" id="profile-placement-title">
        Xếp trình độ
      </h2>
      <div className="privacy-rights">
        <Row
          href={PLACEMENT_TEST_HREF}
          icon="clipboard-check"
          title="Làm bài xếp trình độ"
          detail="~15 phút · tối đa 20 câu"
        />
        {latest ? (
          <Row
            href={PLACEMENT_RESULT_HREF}
            icon="award"
            title="Xem kết quả"
            detail={`${latest.atLeast ? 'Ít nhất ' : ''}${recommendedLabel(latest)} · ${CONFIDENCE_LABELS[latest.confidence]} · ${formatExamDate(latest.completedAt)}`}
          />
        ) : null}
      </div>
    </section>
  );
}
