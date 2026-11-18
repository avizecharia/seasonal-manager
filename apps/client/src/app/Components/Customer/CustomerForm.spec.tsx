import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CustomerForm } from './CustomerForm';

describe('CustomerForm', () => {
  afterEach(() => vi.restoreAllMocks());

  it('מציג שגיאה בעברית ולא שולח כששם קצר מדי', async () => {
    const send = vi.spyOn(globalThis, 'fetch');
    render(<CustomerForm onCreated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/שם/), { target: { value: 'א' } });
    fireEvent.click(screen.getByRole('button', { name: 'הוסף לקוח' }));
    expect((await screen.findByRole('alert')).textContent).toContain('שם חייב להיות 2-100 תווים');
    expect(send).not.toHaveBeenCalled();
  });

  it('שולח לקוח תקין ומדווח על יצירה', async () => {
    const created = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 1, name: 'דוד', pendingChecks: 0, balance: 0 }), { status: 201 }));
    render(<CustomerForm onCreated={created} />);
    fireEvent.change(screen.getByLabelText(/שם/), { target: { value: 'דוד' } });
    fireEvent.click(screen.getByRole('button', { name: 'הוסף לקוח' }));
    await waitFor(() => expect(created).toHaveBeenCalled());
  });
});
