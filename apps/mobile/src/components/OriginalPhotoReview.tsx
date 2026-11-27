import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';
import { Eye, EyeOff, RefreshCw } from 'lucide-react-native';
import { useAppStore } from '../state/store';
import { Button, palette, s } from './ui';

type Target = { kind: 'avatar' | 'item'; id: string };

/** Source bytes live only in this open review; they never join the outfit asset cache. */
export function OriginalPhotoReview({ target }: { target: Target }) {
  const store = useAppStore();
  const original =
    target.kind === 'avatar'
      ? store.avatar?.id === target.id
        ? store.avatar.originalImage
        : undefined
      : store.items.find((item) => item.id === target.id)?.originalImage;
  if (store.mode !== 'api' || !store.user || !original) return null;
  return <PhotoContent key={`${store.user.id}:${target.kind}:${target.id}:${original}`} target={target} />;
}

function PhotoContent({ target }: { target: Target }) {
  const readOriginalPhoto = useAppStore((store) => store.readOriginalPhoto);
  const [photo, setPhoto] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const pending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function showPhoto() {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await readOriginalPhoto(target);
      if (active.current) setPhoto(result);
    } catch (problem) {
      if (active.current)
        setError(problem instanceof Error ? problem.message : 'Fotoğraf açılamadı. Yeniden dene.');
    } finally {
      pending.current = false;
      if (active.current) setLoading(false);
    }
  }
  return (
    <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 16 }}>
      <Text style={s.fieldLabel}>Fotoğrafınla karşılaştır</Text>
      <Text style={s.caption}>
        {target.kind === 'avatar'
          ? 'Hazır sonuçta yüzünü, saçını ve beden oranlarını kendi fotoğrafınla karşılaştır.'
          : 'Hazırlanan parçanın rengini, desenini ve kesimini yüklediğin fotoğrafla karşılaştır.'}
      </Text>
      {photo ? (
        <>
          <View style={{ backgroundColor: palette.paper, borderRadius: 16, padding: 12, gap: 10 }}>
            <Image
              source={{ uri: photo }}
              resizeMode="contain"
              style={{ width: '100%', height: 300 }}
              accessibilityLabel={
                target.kind === 'avatar'
                  ? 'Avatarın için yüklediğin kaynak fotoğraf'
                  : 'Bu parça için yüklediğin kaynak fotoğraf'
              }
              onError={() => {
                setPhoto(undefined);
                setError('Fotoğraf görüntülenemedi. Yeniden dene.');
              }}
            />
            <Text style={[s.caption, { textAlign: 'center' }]}>Yüklediğin fotoğraf · Önizleme</Text>
          </View>
          <Button
            label="Fotoğrafı gizle"
            variant="outline"
            icon={EyeOff}
            onPress={() => setPhoto(undefined)}
          />
        </>
      ) : loading ? (
        <View style={[s.row, { paddingVertical: 12 }]} accessibilityLiveRegion="polite">
          <ActivityIndicator color={palette.green} />
          <Text style={s.caption}>Fotoğrafın açılıyor…</Text>
        </View>
      ) : (
        <Button
          label={error ? 'Fotoğrafı yeniden aç' : 'Yüklediğim fotoğrafı göster'}
          variant="outline"
          icon={error ? RefreshCw : Eye}
          onPress={() => {
            void showPhoto();
          }}
        />
      )}
      {!!error && (
        <Text style={s.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <Text style={s.caption}>Fotoğrafı görüntülemek kredi kullanmaz; yeni bir hazırlama başlatmaz.</Text>
    </View>
  );
}
