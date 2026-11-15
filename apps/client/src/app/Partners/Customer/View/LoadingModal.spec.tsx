import { fireEvent, render, screen } from '@testing-library/react';
import { LoadingModal } from '@seasonal-manager/client-utils';

describe('LoadingModal', () => {
  const base = { title: 'דוח', onClose: () => undefined, onRetry: () => undefined };

  it('נפתח מיד עם מצב טעינה ובלי התוכן', () => {
    render(<LoadingModal {...base} loading error={false}><p>תוכן</p></LoadingModal>);
    expect(screen.getByRole('dialog', { name: 'דוח' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/טוען/);
    expect(screen.queryByText('תוכן')).toBeNull();
  });

  it('בשגיאה מציג הודעה וכפתור נסה שוב שקורא ל-retry', () => {
    const onRetry = vi.fn();
    render(<LoadingModal {...base} onRetry={onRetry} loading={false} error><p>תוכן</p></LoadingModal>);
    expect(screen.getByRole('alert').textContent).toMatch(/שגיאה בטעינה/);
    fireEvent.click(screen.getByRole('button', { name: 'נסה שוב' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('תוכן')).toBeNull();
  });

  it('אחרי הטעינה מציג את התוכן', () => {
    render(<LoadingModal {...base} loading={false} error={false}><p>תוכן</p></LoadingModal>);
    expect(screen.getByText('תוכן')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
