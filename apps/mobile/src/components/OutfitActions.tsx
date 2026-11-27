import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { CalendarDays } from 'lucide-react-native';
import { localCalendarDate } from '@stylim/shared';
import { useAppStore } from '../state/store';
import { Button, Chip, Field, Sheet, s } from './ui';
export function PlanSheet({
  visible,
  onClose,
  outfitId,
  initialDate,
}: {
  visible: boolean;
  onClose: () => void;
  outfitId?: string;
  initialDate?: string;
}) {
  const store = useAppStore();
  const [date, setDate] = useState(() => initialDate || localCalendarDate());
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState(outfitId || '');
  const [error, setError] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title="Bir güne yakıştır">
      <Field label="Tarih (YYYY-AA-GG)" value={date} onChangeText={setDate} />
      <Field
        label="Planın adı"
        value={title}
        onChangeText={setTitle}
        placeholder="Arkadaşlarla akşam yemeği"
      />
      {!outfitId && (
        <View style={{ gap: 10 }}>
          <Text style={s.fieldLabel}>Kombin seç</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {store.outfits.map((o) => (
              <Chip key={o.id} label={o.name} active={chosen === o.id} onPress={() => setChosen(o.id)} />
            ))}
          </View>
        </View>
      )}
      {!!error && <Text style={s.error}>{error}</Text>}
      <Button
        label="Takvime ekle"
        icon={CalendarDays}
        disabled={!title.trim()}
        onPress={() => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) {
            setError('Geçerli bir tarih gir. Örnek: 2026-10-12');
            return;
          }
          const id = outfitId || chosen;
          if (!id) {
            setError('Önce bir kombin seç.');
            return;
          }
          void store.planOutfit(id, date, title).then(() => {
            if (!useAppStore.getState().error) onClose();
          });
        }}
      />
    </Sheet>
  );
}
export { AvatarOnboarding as Onboarding } from './AvatarOnboarding';
