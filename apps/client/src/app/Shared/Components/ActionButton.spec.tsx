import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActionButton, NoticeHost } from '@seasonal-manager/client-utils';


describe('ActionButton', () => {
  it('disables while running, runs once, then shows success', async () => {
    let finish: () => void = () => undefined;
    const action = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<><NoticeHost /><ActionButton action={action} pendingLabel="שומר..." successMessage="בוצע">שמור</ActionButton></>);
    const button = screen.getByRole('button', { name: 'שמור' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'שומר...' })).toHaveProperty('disabled', true);
    expect(screen.queryByRole('status')).toBeNull();
    finish();
    expect((await screen.findByRole('status')).textContent).toBe('בוצע');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('shows an error notice and becomes usable again on failure', async () => {
    render(<><NoticeHost /><ActionButton action={() => Promise.reject(new Error('נכשל'))} successMessage="בוצע">שמור</ActionButton></>);
    fireEvent.click(screen.getByRole('button', { name: 'שמור' }));
    expect((await screen.findByRole('alert')).textContent).toBe('נכשל');
    await waitFor(() => expect(screen.getByRole('button', { name: 'שמור' })).toHaveProperty('disabled', false));
  });
});
