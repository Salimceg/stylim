import React, { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { CircleAlert, Clock3 } from 'lucide-react-native';
import type { WardrobeItem } from '@stylim/shared';
import { currentGarmentJobs, garmentFlow } from '../services/garment-flow';
import { useAppStore } from '../state/store';
import { Button, palette, s } from './ui';

export function PreparationQueue({ onOpen }: { onOpen(item: WardrobeItem): void }) {
  const store = useAppStore();
  const [expanded, setExpanded] = useState(false);
  const jobs = currentGarmentJobs(store.items, store.jobs);
  if (!jobs.length) return null;
  const active = jobs.filter((job) => {
    const item = store.items.find((value) => value.id === job.itemId)!;
    return item.processingStatus === 'QUEUED' || item.processingStatus === 'PROCESSING';
  }).length;
  return (
    <View
      style={{
        padding: 20,
        gap: 16,
        borderWidth: 1,
        borderColor: '#DAE2D2',
        borderRadius: 16,
        backgroundColor: '#F0F3E9',
      }}
    >
      <View style={s.row}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={s.fieldLabel}>{active ? 'Parçaların hazırlanıyor' : 'Hazırlığı gözden geçir'}</Text>
          <Text style={s.caption}>
            {active} işlem sürüyor · {jobs.length - active} işlem tamamlanamadı
          </Text>
        </View>
        {active ? (
          <ActivityIndicator color={palette.green} />
        ) : (
          <CircleAlert size={24} color={palette.orange} />
        )}
      </View>
      {(expanded ? jobs : jobs.slice(0, 4)).map((job) => {
        const item = store.items.find((value) => value.id === job.itemId)!;
        const flow = garmentFlow(item, [job]);
        return (
          <View key={job.id} style={[s.row, { paddingTop: 12, borderTopWidth: 1, borderColor: '#DAE2D2' }]}>
            {flow.phase === 'failed' ? (
              <CircleAlert size={18} color={palette.orange} />
            ) : (
              <Clock3 size={18} color={palette.green} />
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.text}>{item.name}</Text>
              <Text style={s.caption}>{flow.label}</Text>
            </View>
            <Button label="İncele" small variant="outline" onPress={() => onOpen(item)} />
          </View>
        );
      })}
      {jobs.length > 4 && (
        <Button
          label={expanded ? 'Daha az göster' : `${jobs.length} işlemin tümünü göster`}
          variant="ghost"
          onPress={() => setExpanded(!expanded)}
        />
      )}
      <Text style={s.caption}>İşlem durumun saklanır. Hazır parçalarını kullanmaya devam edebilirsin.</Text>
      {store.mode === 'api' && (
        <Button
          label="Hazırlık durumunu yenile"
          variant="outline"
          disabled={store.busy}
          onPress={() => {
            void store.sync();
          }}
        />
      )}
    </View>
  );
}
