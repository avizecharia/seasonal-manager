import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActionButton, NoticeHost } from '@seasonal-manager/client-utils';
import { useOrders } from './Sale.controll';
import * as service from '../../Services/Sale/Sale.servise';

vi.mock('../../Services/Sale/Sale.servise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../Services/Sale/Sale.servise')>()),
  fetchOrders: vi.fn(async () => []),
  cancelOrder: vi.fn(),
  activateOrder: vi.fn(),
}));

function Harness() {
  const { cancel, activate } = useOrders(1);
  return (
    <>
      <NoticeHost />
      <ActionButton action={() => cancel(7)} successMessage="ההזמנה בוטלה">בטל</ActionButton>
      <ActionButton action={() => activate(7)} successMessage="ההזמנה הופעלה">הפעל</ActionButton>
    </>
  );
}

describe('useOrders with the shared action lifecycle', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the error and no success notice when the server rejects the action', async () => {
    vi.mocked(service.cancelOrder).mockRejectedValue(new Error('אי אפשר לבטל הזמנה שכבר נאספה'));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'בטל' }));
    expect((await screen.findByRole('alert')).textContent).toBe('אי אפשר לבטל הזמנה שכבר נאספה');
    expect(screen.queryByText('ההזמנה בוטלה')).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'בטל' })).toHaveProperty('disabled', false));
  });

  it('shows success only after the server accepted the action', async () => {
    vi.mocked(service.activateOrder).mockResolvedValue(undefined as never);
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'הפעל' }));
    expect((await screen.findByRole('status')).textContent).toBe('ההזמנה הופעלה');
  });
});
