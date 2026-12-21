import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AssistantLocked } from './assistant-locked';

describe('AssistantLocked (Q560)', () => {
  it('says the assistant is not open yet, without an age reason', () => {
    render(<AssistantLocked />);
    expect(
      screen.getByText(
        'Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.',
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/tuổi|18/u);
  });

  it('shows a chat box that takes no input', () => {
    render(<AssistantLocked />);
    const box = screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });
    expect(box).toBeDisabled();
    expect(box).toHaveAttribute('aria-disabled', 'true');
    box.focus();
    expect(box).not.toHaveFocus();
    expect(screen.getByRole('button', { name: 'Gửi' })).toBeDisabled();
    expect(document.querySelector('form')).toBeNull();
  });
});
