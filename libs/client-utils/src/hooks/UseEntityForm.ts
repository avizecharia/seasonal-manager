import { FormEvent, useRef, useState } from 'react';
import { messageOf } from '../helpers/Errors';

type Checked<T> = { value: T } | { errors: string[] };

export function useEntityForm<State, Input, Result>(options: {
  initial: State | (() => State);
  validate: (values: State) => Checked<Input>;
  save: (input: Input) => Promise<Result>;
  onSaved: (result: Result) => void;
  reset?: (current: State) => State;
  errorsOf?: (error: unknown) => string[];
}) {
  const [values, setValues] = useState<State>(options.initial);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false); // blocks double-submit before the disabled state renders
  const setField = <K extends keyof State>(key: K, value: State[K]) => setValues((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const checked = options.validate(values);
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    inFlight.current = true;
    setSaving(true);
    try {
      const result = await options.save(checked.value);
      setValues((current) => options.reset ? options.reset(current) : typeof options.initial === 'function' ? (options.initial as () => State)() : options.initial);
      options.onSaved(result);
    } catch (error) {
      setErrors((options.errorsOf ?? messageOf)(error));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return { values, setValues, errors, saving, setField, submit };
}
