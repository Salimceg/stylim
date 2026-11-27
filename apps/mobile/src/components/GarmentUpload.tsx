import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Check, Plus, Upload, X } from 'lucide-react-native';
import { CATEGORIES, CATEGORY_LABELS, type WardrobeCategory } from '@stylim/shared';
import { PREPARATION_COST, useAppStore } from '../state/store';
import { appendGarmentPhotos, garmentUploadInputs, type GarmentDraft } from '../services/garment-drafts';
import { Button, Chip, Field, IconButton, Notice, palette, s, Sheet } from './ui';

type Props = {
  visible: boolean;
  source: 'wardrobe' | 'wishlist';
  initialCategory?: WardrobeCategory;
  onClose(): void;
  onAdded(id?: string): void;
};
export function GarmentUpload(props: Props) {
  const store = useAppStore();
  return props.visible ? (
    <UploadContent
      {...props}
      key={`${store.mode}:${store.user?.id}:${store.capabilities?.aiProvider}:${store.capabilities?.garmentMetadata?.model}:${props.source}`}
    />
  ) : null;
}
function UploadContent({ source, initialCategory, onClose, onAdded }: Props) {
  const store = useAppStore();
  const [drafts, setDrafts] = useState<GarmentDraft[]>([]);
  const [category, setCategory] = useState<WardrobeCategory>(initialCategory || 'TOP');
  const [name, setName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [consent, setConsent] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const submitting = useRef(false);
  const pickerOpen = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const wishlist = source === 'wishlist';
  const externalAI = store.mode === 'api' && !!store.capabilities?.externalProcessing;
  const online = store.mode !== 'api' || (store.apiOnline && !!store.capabilities);
  const avatarReady = store.avatar?.processingStatus === 'READY';
  const locked = picking || sending || store.busy;
  const maxCount = wishlist ? 1 : 30;
  const maxCost = (drafts.length || 1) * PREPARATION_COST;
  function close() {
    active.current = false;
    store.clearError();
    onClose();
  }
  async function pick() {
    if (!externalAI || pickerOpen.current || !active.current || locked) return;
    pickerOpen.current = true;
    setPicking(true);
    setError('');
    setConsent(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: !wishlist,
        selectionLimit: wishlist ? 1 : Math.max(1, maxCount - drafts.length),
        quality: 0.85,
        allowsEditing: false,
      });
      if (!active.current || result.canceled) return;
      const staged = appendGarmentPhotos(wishlist ? [] : drafts, result.assets, category, maxCount);
      if (staged.error) setError(staged.error);
      else setDrafts(staged.drafts);
    } catch {
      if (active.current) setError('Fotoğraflar açılamadı. Lütfen yeniden seç.');
    } finally {
      pickerOpen.current = false;
      if (active.current) setPicking(false);
    }
  }
  async function submit() {
    if (!active.current || submitting.current || locked) return;
    if (externalAI && (!drafts.length || !consent)) return;
    if (!wishlist && !avatarReady) return;
    if (wishlist && sourceUrl.trim() && !/^https?:\/\//i.test(sourceUrl.trim())) {
      setError('http veya https ile başlayan bir ürün bağlantısı gir.');
      return;
    }
    submitting.current = true;
    setSending(true);
    setError('');
    const existingIds = new Set(store.items.map((item) => item.id));
    const inputs = drafts.length
      ? garmentUploadInputs(drafts, externalAI && consent, !!store.capabilities?.garmentMetadata)
      : [{ name: name.trim() || undefined, category }];
    try {
      const result = wishlist
        ? await store.addWishlist({ ...inputs[0], sourceUrl: sourceUrl.trim() || undefined })
        : await store.importGarments(inputs);
      const id = typeof result === 'string' ? result : undefined;
      if (active.current && !useAppStore.getState().error && (wishlist ? !!id : result === true)) {
        const added = useAppStore.getState().items.filter((item) => !existingIds.has(item.id));
        onAdded(id || (added.length === 1 ? added[0].id : undefined));
      }
    } finally {
      submitting.current = false;
      if (active.current) setSending(false);
    }
  }
  return (
    <Sheet visible onClose={close} title={wishlist ? 'Aklındaki parçayı ekle' : 'Dolabına yer aç'}>
      <Text style={s.text}>
        {!externalAI
          ? 'Bu alanda yalnız hazır örnek parçalar eklenir. Kendi kıyafetini hazırlamak için Profil üzerinden gerçek hesabına giriş yap.'
          : wishlist
            ? 'Beğendiğin parçanın fotoğrafını ve kategorisini gözden geçir.'
            : 'Fotoğraflarını seç, her parçanın adını ve kategorisini kontrol et. Hazırlığı sen başlatırsın.'}
      </Text>
      <Notice>
        {store.mode === 'api' && !store.capabilities
          ? 'Hazırlama seçenekleri için sunucu bağlantısı bekleniyor.'
          : externalAI
            ? 'Fotoğrafın ve sabit avatarın, parçayı hazırlamak için OpenAI ile işlenir. Deneysel sonuçlarda ürün ayrıntıları ve hizalama kusursuz olmayabilir.'
            : 'Örnek mod: fotoğraf işlenmez. Eklenen parça senin ürünün değildir; rengi, baskısı ve kesimi hazır örnekten gelir. Gerçek hesapta da örnek mod görünüyorsa sunucunun AI ayarı kontrol edilmeli.'}
      </Notice>
      {store.mode === 'demo' && (
        <Button
          label="Kendi fotoğrafımla denemeye geç"
          variant="outline"
          disabled={locked}
          onPress={() => {
            close();
            router.push('/profile');
          }}
        />
      )}
      {externalAI && store.capabilities?.garmentMetadata && (
        <Notice>
          Hazırlama sırasında fotoğrafından ad, renk ve kesim önerileri de çıkarılır. OpenAI üzerinde ek
          analiz ücreti oluşabilir; uygulamada aynı hazırlama kredisine dahildir. Önerileri kullanmadan önce
          kontrol edebilirsin.
        </Notice>
      )}
      {!drafts.length && (
        <>
          <Text style={s.fieldLabel}>Başlangıç kategorisi</Text>
          <View style={u.categories}>
            {CATEGORIES.map((value) => (
              <Chip
                key={value}
                label={CATEGORY_LABELS[value]}
                active={category === value}
                onPress={locked ? undefined : () => setCategory(value)}
              />
            ))}
          </View>
        </>
      )}
      {externalAI && (
        <>
          <Button
            label={
              picking
                ? 'Fotoğraflar açılıyor…'
                : wishlist && drafts.length
                  ? 'Başka ürün fotoğrafı seç'
                  : drafts.length
                    ? 'Fotoğraf ekle'
                    : wishlist
                      ? 'Ürün fotoğrafı seç'
                      : 'Fotoğraf seç · en fazla 30'
            }
            icon={Upload}
            variant="outline"
            disabled={locked || (!wishlist && drafts.length >= maxCount)}
            onPress={() => {
              void pick();
            }}
          />
          <Text style={s.caption}>
            Her fotoğrafta tek parça, sade arka plan ve iyi ışık kullan. JPEG, PNG veya WebP · Fotoğraf başına
            en fazla 6 MB.
          </Text>
        </>
      )}
      {!!drafts.length && (
        <Text style={s.fieldLabel}>{drafts.length} fotoğraf · Göndermeden önce gözden geçir</Text>
      )}
      {drafts.map((draft, index) => (
        <View key={draft.uri} style={u.draft}>
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <Image
              source={{ uri: draft.uri }}
              accessibilityLabel={`${index + 1}. parça fotoğrafı`}
              style={u.photo}
              resizeMode="contain"
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Field
                label={`${index + 1}. parça adı`}
                disabled={locked}
                value={draft.name}
                onChangeText={(value) =>
                  setDrafts((current) =>
                    current.map((d) => (d.uri === draft.uri ? { ...d, name: value.slice(0, 100) } : d)),
                  )
                }
              />
            </View>
            {!locked && (
              <IconButton
                icon={X}
                label={`${index + 1}. fotoğrafı kaldır`}
                onPress={() => {
                  setDrafts((current) => current.filter((d) => d.uri !== draft.uri));
                  setConsent(false);
                  setError('');
                }}
              />
            )}
          </View>
          <Text style={s.caption}>{index + 1}. parçanın kategorisi</Text>
          <View style={u.categories}>
            {CATEGORIES.map((value) => (
              <Chip
                key={value}
                label={CATEGORY_LABELS[value]}
                active={draft.category === value}
                onPress={
                  locked
                    ? undefined
                    : () =>
                        setDrafts((current) =>
                          current.map((d) => (d.uri === draft.uri ? { ...d, category: value } : d)),
                        )
                }
              />
            ))}
          </View>
        </View>
      ))}
      {!drafts.length && !externalAI && (
        <Field
          label="Örnek parçanın adı (isteğe bağlı)"
          disabled={locked}
          value={name}
          onChangeText={setName}
          placeholder="Örneğin: Keten gömlek"
        />
      )}
      {wishlist && (
        <Field
          label="Ürün bağlantısı (isteğe bağlı)"
          disabled={locked}
          value={sourceUrl}
          onChangeText={setSourceUrl}
          placeholder="https://…"
        />
      )}
      {externalAI && !!drafts.length && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="Seçtiğim fotoğrafların OpenAI ile işlenmesine izin veriyorum"
          accessibilityState={{ checked: consent, disabled: locked }}
          disabled={locked}
          onPress={() => setConsent(!consent)}
          style={[s.row, { alignItems: 'flex-start' }]}
        >
          <View style={[u.checkbox, consent && { backgroundColor: palette.green }]}>
            {consent && <Check size={15} color="white" />}
          </View>
          <Text style={[s.text, { flex: 1 }]}>
            Seçtiğim fotoğrafların OpenAI ile işlenmesine izin veriyorum
          </Text>
        </Pressable>
      )}
      <View style={u.summary}>
        <Text style={s.fieldLabel}>
          {wishlist ? 'Listeye eklemek ücretsiz' : `Hazırlama: en fazla ${maxCost} AI Credits`}
        </Text>
        <Text style={s.caption}>
          {wishlist
            ? `Üzerinde denemeye hazırladığında ${PREPARATION_COST} AI Credit kullanılır.`
            : 'Aynı hazır parçanın tekrar yüklenmesi sunucuda eşleştirilirse yeniden ücretlendirilmez.'}{' '}
          Bakiyen: {store.credits}
        </Text>
        {!!drafts.length && (
          <Text style={s.caption}>Seçilen fotoğraflar aşağıdaki düğmeye basana kadar gönderilmez.</Text>
        )}
      </View>
      {!wishlist && !avatarReady && (
        <Notice>Parçalarını hazırlamadan önce profilinden sabit avatarını hazırla.</Notice>
      )}
      {!online && (
        <Notice>Hazırlama hizmetine ulaşılamıyor. Fotoğrafları göndermeden önce bağlantını yenile.</Notice>
      )}
      {!!(error || store.error) && (
        <Text accessibilityRole="alert" style={s.error}>
          {error || store.error}
        </Text>
      )}
      <Button
        label={
          sending
            ? 'Gönderiliyor…'
            : wishlist
              ? 'İstek listeme ekle'
              : drafts.length
                ? `${drafts.length} parçayı hazırlamayı başlat`
                : externalAI
                  ? 'Önce kıyafet fotoğrafını seç'
                  : 'Örnek parça ekle'
        }
        icon={wishlist ? Plus : Check}
        disabled={
          locked || !online || (!wishlist && !avatarReady) || (externalAI && (!drafts.length || !consent))
        }
        onPress={() => {
          void submit();
        }}
      />
      {store.mode === 'api' && (store.error || !online) && (
        <Button
          label="Durumu yenile"
          variant="outline"
          disabled={locked}
          onPress={() => {
            void store.sync();
          }}
        />
      )}
    </Sheet>
  );
}
const u = StyleSheet.create({
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  draft: { borderWidth: 1, borderColor: palette.line, borderRadius: 16, padding: 12, gap: 12 },
  photo: { width: 65, height: 85, borderRadius: 8, backgroundColor: palette.paper },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: palette.green,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  summary: { padding: 16, borderRadius: 14, backgroundColor: palette.sage, gap: 8 },
});
