import { Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';

export function SeasonPicker({ seasons, onSelect }: { seasons: Season[]; onSelect: (s: Season) => void }) {
  return (
    <ComboBox
      label="עונה"
      placeholder="הקלד או בחר עונה..."
      items={seasons}
      getKey={(s) => s.id}
      getLabel={(s) => s.name}
      onSelect={onSelect}
    />
  );
}
