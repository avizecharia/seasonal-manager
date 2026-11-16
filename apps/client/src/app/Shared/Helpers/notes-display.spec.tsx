import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotesSection } from '@seasonal-manager/client-utils';

afterEach(cleanup);
const edit = async (text: string) => {
  fireEvent.click(screen.getByRole('button', { name: /הוסף הערה|ערוך הערה/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'הערות' }), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'שמור הערה' }));
};

describe('saved notes display', () => {
  it('shows the saved note immediately even while the parent still holds the old record', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<NotesSection value={null} save={save} />);
    await edit('  new note  ');
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(save).toHaveBeenCalledWith('new note');
    expect(screen.getByText('new note')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ערוך הערה' }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('new note');
  });

  it('shows a cleared note immediately', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<NotesSection value="old note" save={save} />);
    await edit('   ');
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(save).toHaveBeenCalledWith(null);
    expect(screen.getByText('אין הערות')).toBeTruthy();
  });

  it('keeps a failed save editable and leaves the previous note on cancel', async () => {
    render(<NotesSection value="old note" save={vi.fn().mockRejectedValue(new Error('save failed'))} />);
    await edit('new note');
    await screen.findByRole('alert');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('new note');
    fireEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(screen.getByText('old note')).toBeTruthy();
  });

  it('accepts a later refreshed value from the parent', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<NotesSection value="old" save={save} />);
    await edit('saved');
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    rerender(<NotesSection value="refreshed" save={save} />);
    expect(screen.getByText('refreshed')).toBeTruthy();
  });
});
