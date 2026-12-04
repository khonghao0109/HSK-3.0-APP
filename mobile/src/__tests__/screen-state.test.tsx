/**
 * The shared state blocks (M7.7c-F1): iOS VoiceOver reads an `accessible` view as one element, so a
 * button inside such a wrapper cannot take the focus. The message is grouped, the button is not.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from '../ui/button';
import { ScreenState, StaleBanner, STATE_TEXT, StateBlock } from '../ui/screen-state';

type Node = ReturnType<typeof screen.getByText>;
/** The nearest ancestor VoiceOver would take as one element, if any. */
const groupOf = (node: Node) => {
  let up = node.parent;
  while (up && up.props.accessible !== true) up = up.parent;
  return up;
};
const retry = () => screen.getByRole('button', { name: 'Thử lại' });

describe('a state with a way out', () => {
  it.each([
    ['offline', STATE_TEXT.offline],
    ['error', STATE_TEXT.error],
  ] as const)('keeps "Thử lại" its own element on the whole-screen %s state', async (status, message) => {
    const onRetry = jest.fn();
    await render(<ScreenState status={status} onRetry={onRetry} />);
    expect(groupOf(retry())).toBeNull();
    expect(groupOf(screen.getByText(message))?.props.accessibilityRole).toBe('alert');
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps "Thử lại" its own element on the banner over stale data', async () => {
    await render(<StaleBanner status="offline" onRetry={() => undefined} />);
    expect(groupOf(retry())).toBeNull();
    const message = groupOf(screen.getByText(STATE_TEXT.offline));
    expect(message?.props.accessibilityRole).toBe('alert');
    expect(message?.props.accessibilityLiveRegion).toBe('polite');
  });

  it('does the same for a warning block with its own action', async () => {
    await render(
      <StateBlock icon="alert-triangle" tone="warn" title="Không tải được" text="Thử lại sau.">
        <Button label="Thử lại" onPress={() => undefined} />
      </StateBlock>,
    );
    expect(groupOf(retry())).toBeNull();
    expect(groupOf(screen.getByText('Không tải được'))?.props.accessibilityRole).toBe('alert');
    expect(groupOf(screen.getByText('Thử lại sau.'))?.props.accessibilityRole).toBe('alert');
  });

  it('does not announce a calm block as an alert', async () => {
    await render(<StateBlock icon="info" text="Sắp có" />);
    expect(groupOf(screen.getByText('Sắp có'))).toBeNull();
  });
});
