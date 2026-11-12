import { Dispatch, SetStateAction, useState } from 'react';

export const DUPLICATE_LINE_MESSAGE = 'המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת';

export function useLinesState<Line extends { resetTick?: number }, Key extends keyof Line>(
  lines: Line[], setLines: Dispatch<SetStateAction<Line[]>>, emptyLine: () => Line, key: Key,
  options: { clearOnChange?: boolean; mergeDuplicatePatch?: boolean } = {},
) {
  const [lineError, setLineError] = useState('');
  const setLine = (index: number, patch: Partial<Line>) => {
    const duplicate = patch[key] && lines.some((line, i) => i !== index && line[key] === patch[key]);
    setLineError(duplicate ? DUPLICATE_LINE_MESSAGE : '');
    setLines((current) => current.map((line, i) => {
      if (i !== index) return line;
      if (duplicate) return { ...line, ...(options.mergeDuplicatePatch ? patch : {}), [key]: emptyLine()[key], resetTick: (line.resetTick ?? 0) + 1 };
      return { ...line, ...patch };
    }));
  };
  const addLine = () => {
    if (options.clearOnChange) setLineError('');
    setLines((current) => [...current, emptyLine()]);
  };
  const removeLine = (index: number) => {
    if (options.clearOnChange) setLineError('');
    setLines((current) => current.filter((_, i) => i !== index));
  };
  return { lineError, setLine, addLine, removeLine };
}
