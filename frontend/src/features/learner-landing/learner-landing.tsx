import Link from 'next/link';

import { Icon } from '@/components/ui/icon';

import { LandingDemo } from './landing-demo';
import {
  LANDING_FAQ,
  LANDING_FEATURES,
  LANDING_HERO,
  LANDING_LEVELS,
  LANDING_SIGN_IN_HREF,
  LANDING_SIGN_UP_HREF,
  LANDING_STATS,
  LANDING_STEPS,
  LANDING_TRIAL,
} from './learner-landing-content';

/** `hanzi` is the large faint character behind the heading (CSS content). */
function SectionHead({
  id,
  hanzi,
  title,
  children,
}: {
  id: string;
  hanzi: string;
  title: string;
  children?: string;
}) {
  return (
    <div className="lp2-head" data-hanzi={hanzi} data-reveal>
      <h2 id={id}>{title}</h2>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

function StartLink() {
  return (
    <Link
      className="btn btn--primary lp2-btn"
      href={LANDING_SIGN_UP_HREF}
      data-pull
    >
      Bắt đầu học
      <Icon name="chevron-right" />
    </Link>
  );
}

/**
 * Sections of `/` at every width from 360px (Q540): one tree, rendered on the
 * server. Motion comes from `LandingShell`; nothing here depends on it.
 */
export function LearnerLanding() {
  return (
    <>
      <section className="lp2-hero" aria-labelledby="hero-title">
        <div className="lp2-hero__pin">
          <div className="lp2-wrap lp2-hero__grid">
            <div className="lp2-hero__text">
              <p className="lp2-tag">{LANDING_HERO.tag}</p>
              <h1 id="hero-title">
                {LANDING_HERO.lines.map((line) => (
                  <span key={line} className="lp2-line">
                    <span>{line}</span>{' '}
                  </span>
                ))}
              </h1>
              <p className="lp2-hero__lead">{LANDING_HERO.lead}</p>
              <div className="lp2-hero__cta">
                <StartLink />
                <Link
                  className="btn lp2-btn lp2-btn--ghost"
                  href={LANDING_SIGN_IN_HREF}
                  data-pull
                >
                  Đăng nhập
                </Link>
              </div>
            </div>
            <div className="lp2-stage">
              {/* landing-hero.ts draws the particles in these two cells. */}
              <p className="lp2-stage__hanzi" lang="zh-Hans" aria-hidden="true">
                {Array.from(LANDING_HERO.hanzi, (char) => (
                  <span key={char} className="lp2-cell">
                    <span>{char}</span>
                  </span>
                ))}
              </p>
              <p className="lp2-stage__pinyin">
                <span className="sr-only" lang="zh-Hans">
                  {LANDING_HERO.hanzi}
                </span>{' '}
                <span lang="zh-Latn-pinyin">{LANDING_HERO.pinyin}</span> · Hán
                Lộ
              </p>
              <ul className="lp2-chips" aria-hidden="true">
                {LANDING_HERO.chips.map((chip) => (
                  <li key={chip}>{chip}</li>
                ))}
              </ul>
            </div>
          </div>
          <ul className="lp2-wrap lp2-stats" aria-label="Hán Lộ qua vài con số">
            {LANDING_STATS.map((stat) => (
              <li key={stat.label}>
                <b>{stat.value}</b> <span>{stat.label}</span>
              </li>
            ))}
          </ul>
          {/* Only where the hero is pinned; the same words are in step 4. */}
          <p className="lp2-closing" aria-hidden="true">
            {LANDING_HERO.closing.map((line) => (
              <span key={line} className="lp2-line">
                <span>{line}</span>
              </span>
            ))}
          </p>
        </div>
      </section>

      <section
        className="lp2-wrap lp2-sec"
        id="levels"
        aria-labelledby="levels-title"
      >
        <SectionHead id="levels-title" hanzi="路" title="Lộ trình HSK 3.0">
          Chín cấp theo chuẩn HSK 3.0 (GF0025-2021). Cấp 7–9 học chung một lộ
          trình. Số từ vựng là số tích luỹ tới hết cấp.
        </SectionHead>
        <ol className="lp2-levels">
          {LANDING_LEVELS.map((level) => (
            <li
              key={level.code}
              className="lp2-card lp2-level"
              data-no={level.code.replace('HSK ', '')}
              data-tilt
              data-reveal
            >
              <h3>{level.code}</h3>
              <b>{level.words}</b>
              <p>{level.stage}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        className="lp2-band"
        id="features"
        aria-labelledby="features-title"
      >
        <div className="lp2-wrap lp2-sec">
          <SectionHead id="features-title" hanzi="学" title="Tính năng">
            Những gì bạn dùng được sau khi đăng ký.
          </SectionHead>
          <ul className="lp2-features">
            {LANDING_FEATURES.map((feature) => (
              <li
                key={feature.title}
                className="lp2-card"
                data-tilt
                data-reveal
              >
                <Icon name={feature.icon} size={24} />
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </li>
            ))}
          </ul>
          <div className="lp2-trial" data-reveal>
            <Icon name={LANDING_TRIAL.icon} size={24} />
            <h3>{LANDING_TRIAL.title}</h3>
            <p>{LANDING_TRIAL.text}</p>
            <span className="lp2-tag">Thử nghiệm</span>
          </div>
        </div>
      </section>

      <section
        className="lp2-wrap lp2-sec lp2-demo"
        aria-labelledby="demo-title"
      >
        <SectionHead id="demo-title" hanzi="字" title="Một từ trong bài học">
          Mỗi từ đi từ chữ Hán sang pinyin, nghĩa tiếng Việt rồi một câu ví dụ.
        </SectionHead>
        <LandingDemo />
      </section>

      <section
        className="lp2-wrap lp2-sec lp2-how"
        aria-labelledby="steps-title"
      >
        <SectionHead id="steps-title" hanzi="步" title="Bắt đầu trong 4 bước">
          Từ lúc tạo tài khoản tới bài học đầu tiên.
        </SectionHead>
        <ol className="lp2-steps">
          {LANDING_STEPS.map((step, index) => (
            <li key={step.title} className="lp2-step" data-reveal>
              <span className="lp2-step__no" aria-hidden="true">
                {index + 1}
              </span>
              <h3>
                <span className="sr-only">Bước {index + 1}: </span>
                {step.title}
              </h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="lp2-final" aria-labelledby="final-title">
        <div className="lp2-wrap">
          <h2 id="final-title" data-reveal>
            Sẵn sàng bắt đầu?
          </h2>
          <p data-reveal>
            Học 15 phút mỗi ngày giúp bạn nhớ lâu hơn và tiến bộ bền vững.
          </p>
          <StartLink />
        </div>
      </section>

      <section
        className="lp2-wrap lp2-sec lp2-faq"
        id="faq"
        aria-labelledby="faq-title"
      >
        <SectionHead id="faq-title" hanzi="问" title="Câu hỏi thường gặp">
          Chưa thấy câu trả lời bạn cần? Bắt đầu học thử, bài đầu tiên của mỗi
          cấp luôn mở.
        </SectionHead>
        <div className="lp2-faq__list">
          {LANDING_FAQ.map((item) => (
            <details key={item.question} data-reveal>
              <summary>
                {item.question}
                <Icon name="chevron-down" />
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
