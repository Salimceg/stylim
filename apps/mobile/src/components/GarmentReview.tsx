import { useAppStore } from '../state/store';
import { PreparationFeedback } from './PreparationFeedback';
import React, { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import type { Avatar as AvatarData, OutfitSelection, WardrobeItem } from '@stylim/shared';
import { garmentPreviewSelection } from '../services/garment-preview';
import { Avatar, Thumbnail } from './Avatar';
import { OriginalPhotoReview } from './OriginalPhotoReview';
import { Button, Chip, palette, s } from './ui';

export function GarmentReview({
  item,
  avatar,
  selection,
  items,
}: {
  item: WardrobeItem;
  avatar: AvatarData;
  selection: OutfitSelection;
  items: WardrobeItem[];
}) {
  const { width } = useWindowDimensions();
  const exampleMode = useAppStore(
    (state) => state.mode === 'demo' || state.capabilities?.aiProvider === 'mock',
  );
  const [view, setView] = useState<'avatar' | 'piece'>('avatar');
  const [showGarment, setShowGarment] = useState(true);
  const [dark, setDark] = useState(false);
  const preview = garmentPreviewSelection(item.id, selection, items, showGarment);
  if (!preview || avatar.processingStatus !== 'READY') return null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.fieldLabel}>
        {exampleMode ? 'Örnek parça · Fotoğrafından üretilmedi' : 'Hazırlanan sonucu incele'}
      </Text>
      {exampleMode && (
        <Text style={s.text}>
          Bu hazır örnek, yüklediğin kıyafetin rengi veya baskısını yansıtmaz. Kendi fotoğrafını işlemek için
          gerçek hesap ve AI hazırlama gerekir.
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Üzerimde görünüm" active={view === 'avatar'} onPress={() => setView('avatar')} />
        <Chip label="Parça detayı" active={view === 'piece'} onPress={() => setView('piece')} />
      </View>
      <View
        style={{
          backgroundColor: dark ? '#292D28' : palette.sand,
          borderRadius: 16,
          padding: 12,
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 320,
        }}
      >
        {view === 'avatar' ? (
          <Avatar
            baseAsset={avatar.assetUrl}
            avatarId={avatar.id}
            selection={preview}
            items={items}
            style={{ height: 300 }}
            accessibilityLabel={
              showGarment
                ? `${item.name} ile geçici avatar önizlemesi`
                : `${item.name} gizlenmiş avatar önizlemesi`
            }
          />
        ) : (
          <Thumbnail item={item} size={Math.min(270, Math.max(150, width - 120))} />
        )}
        <Text style={[s.caption, { color: dark ? '#E3E8DE' : palette.muted, marginTop: 6 }]}>
          {view === 'piece'
            ? 'Hazırlanan parça · Kenar ve doku kontrolü'
            : showGarment
              ? 'Geçici önizleme'
              : 'Bu kategori gizli · Avatarın aynı'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Açık zemin" active={!dark} onPress={() => setDark(false)} />
        <Chip label="Koyu zemin" active={dark} onPress={() => setDark(true)} />
      </View>
      {view === 'avatar' && (
        <Button
          label={showGarment ? 'Parçayı gizle' : 'Parçayı göster'}
          icon={showGarment ? EyeOff : Eye}
          variant="outline"
          onPress={() => setShowGarment(!showGarment)}
        />
      )}
      <Text style={s.caption}>
        Kalıbı, kenarları ve diğer parçalarla örtüşmeyi gözden geçir. Bu önizleme kombinini değiştirmez ve
        kredi kullanmaz. Seçimini aşağıdaki “Üzerimde dene” düğmesiyle uygula.
      </Text>
      <OriginalPhotoReview target={{ kind: 'item', id: item.id }} />
      <PreparationFeedback target={{ kind: 'item', id: item.id }} />
    </View>
  );
}
