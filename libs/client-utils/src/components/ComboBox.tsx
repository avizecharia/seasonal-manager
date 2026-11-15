import { useEffect, useId, useMemo, useRef, useState } from 'react';

interface ComboBoxProps<T> {
  label?: string;
  ariaLabel?: string;
  selectedKey?: string | number;
  onClear?: () => void;
  placeholder?: string;
  items: T[];
  getKey: (item: T) => string | number;
  getLabel: (item: T) => string;
  onSelect: (item: T) => void;
}

export function ComboBox<T>({ label, ariaLabel, selectedKey, onClear, placeholder, items, getKey, getLabel, onSelect }: ComboBoxProps<T>) {
  const id = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const userEdited = useRef(false);
  const previousKey = useRef(selectedKey);

  useEffect(() => {
    if (selectedKey === undefined) return;
    const editedByUser = userEdited.current;
    userEdited.current = false;
    if (selectedKey === '') {
      if (previousKey.current !== '' && !editedByUser) setText('');
    } else {
      const selected = items.find((item) => String(getKey(item)) === String(selectedKey));
      if (selected) setText(getLabel(selected));
    }
    previousKey.current = selectedKey;
    // items.length: a preselected key must show its label once async items arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, items.length]);

  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase();
    // The text of an already-selected item is not a search: show the whole list so another item can be picked.
    const selectedItem = selectedKey === undefined || selectedKey === '' ? undefined : items.find((i) => String(getKey(i)) === String(selectedKey));
    if (selectedItem && getLabel(selectedItem).trim().toLowerCase() === q) return items;
    return q ? items.filter((i) => getLabel(i).toLowerCase().includes(q)) : items;
  }, [items, text, getLabel, getKey, selectedKey]);

  const choose = (item: T) => {
    setText(getLabel(item));
    setOpen(false);
    onSelect(item);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open && filtered[active]) {
      e.preventDefault();
      choose(filtered[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="combobox">
      {label && <label htmlFor={id}>{label}</label>}
      <input
        id={id}
        aria-label={label ? undefined : ariaLabel}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          userEdited.current = true;
          onClear?.();
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" className="combobox-list">
          {filtered.length === 0 && <li className="combobox-empty">לא נמצאו תוצאות</li>}
          {filtered.map((item, i) => (
            <li
              key={getKey(item)}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
              onMouseEnter={() => setActive(i)}
            >
              {getLabel(item)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
