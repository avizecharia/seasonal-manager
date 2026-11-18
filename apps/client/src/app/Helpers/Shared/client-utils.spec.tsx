import { act, renderHook, waitFor } from '@testing-library/react';
import { FormEvent, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, DUPLICATE_LINE_MESSAGE, messageOf, useEntityForm, useLinesState, useReloadable, useSelectedReport } from '@seasonal-manager/client-utils';

const event = () => ({ preventDefault: vi.fn() } as unknown as FormEvent);

describe('client-utils', () => {
  it('keeps API validation errors and supports a fixed fallback', () => {
    expect(messageOf(new ApiError('bad', ['שם קיים']))).toEqual(['שם קיים']);
    expect(messageOf(new Error('network'))).toEqual(['network']);
    expect(messageOf(new Error('network'), 'שגיאה', false)).toEqual(['שגיאה']);
    expect(messageOf(null)).toEqual(['שגיאה בשמירה']);
  });

  it('validates before saving and preserves selected fields on reset', async () => {
    const save = vi.fn().mockResolvedValue(7);
    const onSaved = vi.fn();
    const { result } = renderHook(() => useEntityForm({
      initial: { name: '', supplierId: '2' },
      validate: (values) => values.name ? { value: values } : { errors: ['חסר שם'] },
      save, onSaved,
      reset: (current) => ({ name: '', supplierId: current.supplierId }),
    }));
    await act(() => result.current.submit(event()));
    expect(save).not.toHaveBeenCalled();
    expect(result.current.errors).toEqual(['חסר שם']);
    act(() => result.current.setField('name', 'אתרוג'));
    await act(() => result.current.submit(event()));
    expect(onSaved).toHaveBeenCalledWith(7);
    expect(result.current.values).toEqual({ name: '', supplierId: '2' });
    expect(result.current.saving).toBe(false);
  });

  it('reports a save failure without resetting the form', async () => {
    const { result } = renderHook(() => useEntityForm({ initial: { name: 'דוד' }, validate: (value) => ({ value }), save: async () => { throw new ApiError('bad', ['שם קיים']); }, onSaved: vi.fn() }));
    await act(() => result.current.submit(event()));
    expect(result.current.errors).toEqual(['שם קיים']);
    expect(result.current.values.name).toBe('דוד');
    expect(result.current.saving).toBe(false);
  });

  it('blocks duplicate lines, clears only the duplicate key and keeps line amounts', () => {
    const { result } = renderHook(() => {
      const [lines, setLines] = useState([{ productId: '1', quantity: '2', resetTick: 0 }, { productId: '2', quantity: '3', resetTick: 0 }]);
      return { lines, ...useLinesState(lines, setLines, () => ({ productId: '', quantity: '1', resetTick: 0 }), 'productId', { clearOnChange: true }) };
    });
    act(() => result.current.setLine(1, { productId: '1' }));
    expect(result.current.lineError).toBe(DUPLICATE_LINE_MESSAGE);
    expect(result.current.lines[1]).toEqual({ productId: '', quantity: '3', resetTick: 1 });
    act(() => result.current.addLine());
    expect(result.current.lines).toHaveLength(3);
    expect(result.current.lineError).toBe('');
    act(() => result.current.removeLine(2));
    expect(result.current.lines).toHaveLength(2);
  });

  it('reloads data only after a successful action', async () => {
    const load = vi.fn().mockResolvedValue(['one']);
    const { result } = renderHook(() => useReloadable(load));
    await waitFor(() => expect(result.current.data).toEqual(['one']));
    load.mockResolvedValue(['two']);
    await act(() => result.current.runAndReload(async () => 8));
    await waitFor(() => expect(result.current.data).toEqual(['two']));
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => { await expect(result.current.runAndReload(async () => { throw new Error('failed'); })).rejects.toThrow('failed'); });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('loads a report only when selected and closes it', async () => {
    const load = vi.fn().mockResolvedValue({ count: 2 });
    const { result } = renderHook(() => useSelectedReport(load, 4));
    expect(load).not.toHaveBeenCalled();
    act(() => result.current.open(9));
    await waitFor(() => expect(result.current.report).toEqual({ count: 2 }));
    expect(load).toHaveBeenCalledWith(9, 4);
    act(() => result.current.close());
    await waitFor(() => expect(result.current.report).toBeNull());
    expect(result.current.isOpen).toBe(false);
  });
});
