import { act, fireEvent, render, screen } from '@testing-library/react';
import Link from 'next/link';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerAuthAlternatives } from './learner-auth-alternatives';

const DOCS = [
  { type: 'terms', version: '2.0', sha256: 'c'.repeat(64) },
  { type: 'privacy', version: '2.0', sha256: 'd'.repeat(64) },
] as const;

describe('LearnerAuthAlternatives', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders divider, social buttons, terms links, and status region', () => {
    render(<LearnerAuthAlternatives />);

    expect(screen.getByText('hoặc')).toHaveClass('divider-text');
    expect(
      screen.getByRole('button', { name: 'Tiếp tục với Google' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tiếp tục với Apple' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tiếp tục với Facebook' }),
    ).toBeInTheDocument();

    const termsLink = screen.getByRole('link', { name: 'Điều khoản sử dụng' });
    expect(termsLink).toHaveAttribute('href', '/terms');

    const privacyLink = screen.getByRole('link', {
      name: 'Chính sách bảo mật',
    });
    expect(privacyLink).toHaveAttribute('href', '/privacy');

    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows toast when clicking social login button and hides it after timeout', () => {
    render(<LearnerAuthAlternatives />);

    const googleBtn = screen.getByRole('button', {
      name: 'Tiếp tục với Google',
    });
    fireEvent.click(googleBtn);

    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toHaveTextContent('Tính năng sắp ra mắt.');

    act(() => {
      vi.advanceTimersByTime(2500);
    });

    expect(statusRegion).toBeEmptyDOMElement();
  });

  it('clears active toast timer on unmount without throwing errors', () => {
    const { unmount } = render(<LearnerAuthAlternatives />);

    const appleBtn = screen.getByRole('button', {
      name: 'Tiếp tục với Apple',
    });
    fireEvent.click(appleBtn);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Tính năng sắp ra mắt.',
    );

    unmount();

    act(() => {
      vi.advanceTimersByTime(2500);
    });
  });
});

// M2.10c: dòng `.wa-switch` chỉ có ở bản web và do trang truyền vào, ở đúng vị
// trí DOM giữa khối social và `.wa-terms` để thứ tự Tab trùng thứ tự nhìn.
describe('LearnerAuthAlternatives — slot switchLink (M2.10c)', () => {
  it('renders no switch line without the slot (mobile parity)', () => {
    const { container } = render(<LearnerAuthAlternatives />);
    expect(container.querySelector('.wa-switch')).toBeNull();
  });

  it('renders the slot between the social buttons and the legal links', () => {
    const { container } = render(
      <LearnerAuthAlternatives
        switchLink={
          <p className="wa-switch w-only">
            Chưa có tài khoản? <Link href="/sign-up">Tạo tài khoản</Link>
          </p>
        }
      />,
    );

    const social = container.querySelector('.auth__social')!;
    const switchLine = container.querySelector('.wa-switch')!;
    const terms = container.querySelector('.auth__terms')!;
    const children = [...container.querySelectorAll('*')];
    expect(children.indexOf(social)).toBeLessThan(children.indexOf(switchLine));
    expect(children.indexOf(switchLine)).toBeLessThan(children.indexOf(terms));
    expect(screen.getByRole('link', { name: 'Tạo tài khoản' })).toHaveAttribute(
      'href',
      '/sign-up',
    );
  });

  describe('Google and Facebook (M2.1e, Q451)', () => {
    beforeEach(() => {
      vi.useRealTimers();
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('sign-up: does nothing but ask for the checkbox until it is ticked', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      render(
        <LearnerAuthAlternatives
          oauth={{ intent: 'signup', consented: false }}
        />,
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Google' }),
      );
      expect(
        await screen.findByText(
          'Hãy đánh dấu đồng ý Điều khoản và Chính sách trước.',
        ),
      ).toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('starts the provider with a same-origin POST, then navigates to it', async () => {
      const assign = vi.fn();
      vi.stubGlobal('location', { assign });
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({
          success: true,
          authorizationUrl: 'https://accounts.example/auth',
        }),
      );
      render(
        <LearnerAuthAlternatives
          oauth={{
            intent: 'signup',
            consented: true,
            acceptedDocuments: DOCS,
          }}
        />,
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Facebook' }),
      );
      await vi.waitFor(() =>
        expect(assign).toHaveBeenCalledWith('https://accounts.example/auth'),
      );
      // F11: exactly the versions the page showed, like the password form.
      expect(fetchSpy).toHaveBeenCalledWith('/api/auth/oauth/facebook/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ intent: 'signup', acceptedDocuments: DOCS }),
      });
    });

    it('sign-up with no current legal version sends an explicit empty list (R3)', async () => {
      vi.stubGlobal('location', { assign: vi.fn() });
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({
          success: true,
          authorizationUrl: 'https://accounts.example/auth',
        }),
      );
      render(
        <LearnerAuthAlternatives
          oauth={{ intent: 'signup', consented: true, acceptedDocuments: [] }}
        />,
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Google' }),
      );
      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      expect(fetchSpy).toHaveBeenCalledWith('/api/auth/oauth/google/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ intent: 'signup', acceptedDocuments: [] }),
      });
    });

    it('sign-up whose legal read failed starts nothing and says the start failed (R3)', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      render(
        <LearnerAuthAlternatives
          oauth={{
            intent: 'signup',
            consented: true,
            acceptedDocuments: [],
            legalReadFailed: true,
          }}
        />,
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Facebook' }),
      );
      expect(
        await screen.findByText(
          'Không mở được trang đăng nhập. Vui lòng thử lại.',
        ),
      ).toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('sign-in passes the allowlisted next on to the provider start (R7)', async () => {
      vi.stubGlobal('location', { assign: vi.fn() });
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({
          success: true,
          authorizationUrl: 'https://accounts.example/auth',
        }),
      );
      render(
        <LearnerAuthAlternatives
          oauth={{ intent: 'signin', next: '/learn/profile#nhac-hoc' }}
        />,
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Google' }),
      );
      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      expect(fetchSpy).toHaveBeenCalledWith('/api/auth/oauth/google/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          intent: 'signin',
          next: '/learn/profile#nhac-hoc',
        }),
      });
    });

    it('reloads sign-up with the Q469 sentence when the terms changed since the page was shown (F11)', async () => {
      const assign = vi.fn();
      vi.stubGlobal('location', { assign });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json(
          { success: false, error: { code: 'LEGAL_DOCUMENT_MISMATCH' } },
          { status: 409 },
        ),
      );
      render(
        <LearnerAuthAlternatives
          oauth={{
            intent: 'signup',
            consented: true,
            acceptedDocuments: DOCS,
          }}
        />,
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Google' }),
      );
      await vi.waitFor(() =>
        expect(assign).toHaveBeenCalledWith(
          '/sign-up?oauth=LEGAL_DOCUMENT_MISMATCH',
        ),
      );
    });

    it('shows the Q469 sentence for ?oauth=LEGAL_DOCUMENT_MISMATCH', () => {
      render(
        <LearnerAuthAlternatives
          oauth={{ intent: 'signup', error: 'LEGAL_DOCUMENT_MISMATCH' }}
        />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Điều khoản vừa được cập nhật. Hãy tải lại trang và đồng ý lại.',
      );
    });

    it('keeps "coming soon" for a provider that is not configured, and for Apple', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response('{}', { status: 404 }));
      render(<LearnerAuthAlternatives oauth={{ intent: 'signin' }} />);
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Google' }),
      );
      expect(
        await screen.findByText('Tính năng sắp ra mắt.'),
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: 'Tiếp tục với Apple' }),
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('explains the ?oauth= code, with a sign-up link when the account does not exist', () => {
      const { unmount } = render(
        <LearnerAuthAlternatives
          oauth={{ intent: 'signin', error: 'OAUTH_ACCOUNT_NOT_FOUND' }}
        />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Tài khoản Google/Facebook này chưa có trên Hán Lộ.',
      );
      expect(
        screen.getByRole('link', { name: 'Tạo tài khoản' }),
      ).toHaveAttribute('href', '/sign-up');
      unmount();
      render(
        <LearnerAuthAlternatives
          oauth={{ intent: 'signin', error: 'SOMETHING_ELSE' }}
        />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Đăng nhập không thành công. Vui lòng thử lại.',
      );
    });
  });
});
