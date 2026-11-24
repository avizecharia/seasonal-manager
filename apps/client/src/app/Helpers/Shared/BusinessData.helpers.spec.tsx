import { render, act } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchBusinessDataChanged, useBusinessDataRefresh } from './BusinessData.helpers';

function Listener({
  onChange,
  domains = 'customer' as 'customer' | 'order' | 'purchase' | ('customer' | 'order' | 'purchase')[],
  seasonId,
  statuses,
}: {
  onChange: () => void;
  domains?: 'customer' | 'order' | 'purchase' | ('customer' | 'order' | 'purchase')[];
  seasonId?: number;
  statuses?: readonly string[];
}) {
  useBusinessDataRefresh(domains, onChange, seasonId, statuses);
  return null;
}

afterEach(cleanup);

describe('useBusinessDataRefresh', () => {
  it('fires on a matching domain event', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'customer', seasonId: null });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignores a different domain', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains="order" />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'customer', seasonId: null });
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('fires when any of several subscribed domains matches', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains={['customer', 'order']} seasonId={10} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10 });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignores an event pinned to a different season (late save / season switch)', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains="order" seasonId={10} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 9 });
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('fires on a matching season and on unpinned events', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains="order" seasonId={10} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10 });
      dispatchBusinessDataChanged({ domain: 'order', seasonId: null });
    });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('ignores events without a detail payload', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} />);
    act(() => {
      window.dispatchEvent(new Event('business-data-changed'));
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const onChange = vi.fn();
    const { unmount } = render(<Listener onChange={onChange} />);
    unmount();
    act(() => {
      dispatchBusinessDataChanged({ domain: 'customer', seasonId: null });
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('skips a draft order commit for active-only listeners, applies an active one', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains="order" seasonId={10} statuses={['active']} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10, status: 'draft' });
    });
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10, status: 'active' });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('applies the same status filter to purchase saves (inventory latest-cost contract)', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains={['order', 'purchase']} seasonId={10} statuses={['active']} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'purchase', seasonId: 10, status: 'draft' });
    });
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      dispatchBusinessDataChanged({ domain: 'purchase', seasonId: 10, status: 'active' });
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('applies an order event without a status conservatively, even for active-only listeners', () => {
    const onChange = vi.fn();
    render(<Listener onChange={onChange} domains="order" seasonId={10} statuses={['active']} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10 });
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10, status: null });
    });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('status filtering never narrows non-order domains or listeners without statuses', () => {
    const customerListener = vi.fn();
    const plainOrderListener = vi.fn();
    render(<Listener onChange={customerListener} domains="customer" statuses={['active']} />);
    render(<Listener onChange={plainOrderListener} domains="order" seasonId={10} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'customer', seasonId: null });
      dispatchBusinessDataChanged({ domain: 'order', seasonId: 10, status: 'draft' });
    });
    expect(customerListener).toHaveBeenCalledTimes(1);
    expect(plainOrderListener).toHaveBeenCalledTimes(1);
  });

  it('reads the latest callback without resubscribing on re-render', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Listener onChange={first} />);
    rerender(<Listener onChange={second} />);
    act(() => {
      dispatchBusinessDataChanged({ domain: 'customer', seasonId: null });
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
