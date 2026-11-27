import { PreparationFeedback } from './PreparationFeedback';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Camera, Check, CheckCircle2, Clock3, RefreshCw, ShieldCheck } from 'lucide-react-native';
import { DEMO_ITEMS, DEMO_SELECTION } from '@stylim/shared';
import { AVATAR_COST, useAppStore } from '../state/store';
import { avatarFlow } from '../services/avatar-flow';
import { validateAvatarPhoto } from '../services/avatar-photo';
import { Avatar } from './Avatar';
import { OriginalPhotoReview } from './OriginalPhotoReview';
import { Button, Notice, palette, s, Sheet } from './ui';

export function AvatarOnboarding({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const store = useAppStore();
  const jobId = avatarFlow(store.avatar, store.jobs).job?.id;
  // A newly accepted job may already be FAILED at the first sync. Remount then as well,
  // so the new job's recovery panel replaces the old photo/consent form.
  return visible ? (
    <OnboardingContent
      key={`${store.mode}:${store.user?.id}:${store.capabilities?.aiProvider}:${jobId}`}
      onClose={onClose}
    />
  ) : null;
}
function PhotoGuide() {
  return (
    <View style={o.guide}>
      <View style={{ backgroundColor: palette.sand, borderRadius: 16, alignItems: 'center' }}>
        <Avatar
          selection={{ ...DEMO_SELECTION, glassesId: null }}
          items={DEMO_ITEMS}
          style={{ height: 230 }}
          accessibilityLabel="Tam vücut fotoğrafı için örnek kadraj"
        />
        <Text style={[s.caption, { paddingBottom: 12 }]}>Örnek kadraj</Text>
      </View>
      {[
        'Kameraya düz bak; başın ve ayakların tamamen görünsün.',
        'Kollarını gövdenden hafifçe ayır; ellerin görünür olsun.',
        'İyi ışık ve sade bir arka plan seç; kadrajda yalnız sen ol.',
        'Çok bol kıyafet, yüzü kapatan aksesuar ve filtre kullanma.',
      ].map((text) => (
        <View key={text} style={{ flexDirection: 'row', gap: 10 }}>
          <Check size={17} color={palette.green} style={{ marginTop: 2 }} />
          <Text style={[s.text, { flex: 1 }]}>{text}</Text>
        </View>
      ))}
    </View>
  );
}
function OnboardingContent({ onClose }: { onClose(): void }) {
  const store = useAppStore();
  const router = useRouter();
  const flow = avatarFlow(store.avatar, store.jobs);
  const [photo, setPhoto] = useState<string>();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [guide, setGuide] = useState(false);
  const [replace, setReplace] = useState(false);
  const active = useRef(true);
  const pickerOpen = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const externalAI = store.mode === 'api' && !!store.capabilities?.externalProcessing;
  const connectionReady = store.mode !== 'api' || (store.apiOnline && !!store.capabilities);
  const pending = flow.phase === 'queued' || flow.phase === 'processing';
  const preparing = flow.phase === 'empty' || (flow.phase === 'failed' && replace);
  const hasCredits = store.credits >= AVATAR_COST;
  useEffect(() => {
    if (pending || flow.phase === 'ready' || flow.phase === 'unavailable') {
      setReplace(false);
      setPhoto(undefined);
      setConsent(false);
      setError('');
    }
  }, [pending, flow.phase]);
  async function choosePhoto() {
    if (pickerOpen.current || !active.current || store.busy) return;
    pickerOpen.current = true;
    setPicking(true);
    setError('');
    setConsent(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: false,
      });
      if (!active.current) return;
      if (!result.canceled) {
        const selected = result.assets[0];
        const problem = validateAvatarPhoto(selected);
        if (problem) {
          setError(problem);
          return;
        }
        setPhoto(selected.uri);
      }
    } catch {
      if (active.current) setError('Fotoğraf açılamadı. Lütfen yeniden seç.');
    } finally {
      pickerOpen.current = false;
      if (active.current) setPicking(false);
    }
  }
  function close() {
    active.current = false;
    store.clearError();
    onClose();
  }
  const refresh = () => {
    void store.sync();
  };
  return (
    <Sheet visible onClose={close} title={flow.phase === 'empty' ? 'Avatarınla tanış' : flow.title}>
      {flow.phase === 'unavailable' && (
        <>
          <Notice>{flow.description}</Notice>
          {store.sessionExpired ? (
            <Text style={s.text}>
              Pencereyi kapatıp bağlantı bölümünden yeniden giriş yap. Hazır görselin sonra eşitlenecek.
            </Text>
          ) : (
            <Button
              label={store.syncing ? 'Görseller eşitleniyor…' : 'Hazır görseli indir'}
              icon={RefreshCw}
              disabled={store.busy || store.syncing || store.mode !== 'api'}
              onPress={refresh}
            />
          )}
        </>
      )}
      {flow.phase === 'ready' && (
        <>
          <View style={o.preview}>
            <Avatar
              baseAsset={store.avatar!.assetUrl}
              selection={store.selection}
              items={store.items}
              style={{ height: 320, alignSelf: 'center' }}
              accessibilityLabel="Hazır avatarın"
            />
          </View>
          <View style={o.row}>
            <CheckCircle2 size={20} color={palette.green} />
            <Text style={[s.text, { flex: 1 }]}>{flow.description}</Text>
          </View>
          {store.mode === 'demo' && (
            <Notice>
              Bu, fotoğraf görünümünde hazır bir örnek model. Kişisel fotoğrafından avatar oluşturma ayrı bir
              hazırlama adımıdır.
            </Notice>
          )}
          <OriginalPhotoReview target={{ kind: 'avatar', id: store.avatar!.id }} />
          <PreparationFeedback target={{ kind: 'avatar', id: store.avatar!.id }} />
          <Button
            label="Giyinmeye devam et"
            icon={Check}
            onPress={() => {
              close();
              router.navigate('/');
            }}
          />
        </>
      )}
      {pending && (
        <>
          <View style={o.status}>
            {flow.phase === 'queued' ? (
              <Clock3 size={34} color={palette.green} />
            ) : (
              <ActivityIndicator size="large" color={palette.green} />
            )}
            <Text style={s.fieldLabel}>{flow.title}</Text>
            <Text style={[s.text, { textAlign: 'center' }]}>{flow.description}</Text>
          </View>
          <View style={o.row}>
            <ShieldCheck size={20} color={palette.green} />
            <Text style={[s.caption, { flex: 1 }]}>
              Bu işlem için {AVATAR_COST} AI Credits ayrıldı. Hazır avatarı görüntülemek ve kombin değiştirmek
              ücretsiz.
            </Text>
          </View>
          {store.mode === 'api' && (
            <Button
              label="Durumu yenile"
              icon={RefreshCw}
              variant="outline"
              disabled={store.busy}
              onPress={refresh}
            />
          )}
          <Button
            label="Hazırlanırken dolabıma döneyim"
            variant="ghost"
            onPress={() => {
              close();
              router.navigate('/wardrobe');
            }}
          />
        </>
      )}
      {flow.phase === 'failed' && !replace && (
        <>
          <Notice>
            {flow.job?.error ||
              'Hazırlama tamamlanamadı. Bağlantını veya fotoğrafını kontrol edip yeniden deneyebilirsin.'}
          </Notice>
          <Text style={s.text}>
            Yeni bir deneme {AVATAR_COST} AI Credits kullanır.{' '}
            {externalAI ? 'OpenAI sağlayıcısı yeniden işlem ücreti oluşturabilir.' : ''}
          </Text>
          {flow.canRetry && (
            <Button
              label={`Aynı fotoğrafla yeniden dene · ${AVATAR_COST} Credits`}
              icon={RefreshCw}
              disabled={store.busy || !hasCredits || !connectionReady}
              onPress={() => {
                void store.retryJob(flow.job!.id);
              }}
            />
          )}
          {!flow.canRetry && (
            <Text style={s.caption}>
              Aynı işlem yeniden denenemiyor. Yeni bir fotoğrafla hazırlık başlatabilirsin.
            </Text>
          )}
          <Button
            label={externalAI ? 'Yeni fotoğrafla başla' : 'Yeni demo hazırlığı başlat'}
            variant="outline"
            disabled={store.busy}
            onPress={() => {
              store.clearError();
              setReplace(true);
              setPhoto(undefined);
              setConsent(false);
            }}
          />
        </>
      )}
      {preparing && (
        <>
          <Text style={s.text}>
            {externalAI
              ? 'Tam vücut fotoğrafını seç. Hazırlığa başlamadan önce kadrajı gözden geçir.'
              : 'Hazır örnek avatarla giyinme odanı denemeye başlayabilirsin.'}
          </Text>
          <Notice>
            {externalAI
              ? 'Fotoğrafın, sabit avatarını hazırlamak için OpenAI’ye gönderilir. Bu deneysel işlem yüz ve beden özelliklerini kusursuz korumayabilir. Hazır olduğunda sonucu gözden geçir.'
              : 'Bu çalışma alanında örnek avatar hazırlığı açık. Fotoğraftan kişisel avatar üretimi henüz etkin değil.'}
          </Notice>
          {externalAI && (
            <>
              <Button
                label={
                  picking ? 'Fotoğraf açılıyor…' : photo ? 'Başka fotoğraf seç' : 'Tam vücut fotoğrafı seç'
                }
                icon={Camera}
                variant="outline"
                disabled={store.busy || picking}
                onPress={() => {
                  void choosePhoto();
                }}
              />
              {photo && (
                <>
                  <Image
                    source={{ uri: photo }}
                    accessibilityLabel="Seçtiğin fotoğrafın önizlemesi"
                    style={o.photo}
                    resizeMode="contain"
                  />
                  <Text style={s.caption}>
                    Başın, ayakların ve ellerin kadrajda mı? Hazırlamayı başlatana kadar seçtiğin fotoğraf
                    gönderilmez.
                  </Text>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel="Fotoğrafımın OpenAI ile işlenmesine izin veriyorum"
                    accessibilityState={{ checked: consent }}
                    onPress={() => setConsent(!consent)}
                    style={o.consent}
                  >
                    <View style={[o.checkbox, consent && { backgroundColor: palette.green }]}>
                      {consent && <Check size={15} color="white" />}
                    </View>
                    <Text style={[s.text, { flex: 1 }]}>
                      Fotoğrafımın OpenAI ile işlenmesine izin veriyorum
                    </Text>
                  </Pressable>
                </>
              )}
              <Text style={s.caption}>JPEG, PNG veya WebP · En fazla 6 MB</Text>
            </>
          )}
          <Text style={s.text}>
            Hazırlama: {AVATAR_COST} AI Credits · Bakiyen: {store.credits}
          </Text>
          <Button
            label={
              store.busy
                ? 'Hazırlık başlatılıyor…'
                : externalAI
                  ? 'Avatarımı hazırla'
                  : 'Örnek avatarı hazırla'
            }
            icon={Check}
            disabled={
              store.busy || picking || !hasCredits || !connectionReady || (externalAI && (!photo || !consent))
            }
            onPress={() => {
              setError('');
              void store.completeOnboarding(externalAI ? photo : undefined, consent);
            }}
          />
        </>
      )}
      {flow.phase !== 'ready' && !pending && !hasCredits && (
        <Notice>
          Hazırlık için {AVATAR_COST} AI Credits gerekiyor. Mevcut hazır parçalarını kullanmaya devam
          edebilirsin.
        </Notice>
      )}
      {store.mode === 'api' && !connectionReady && (
        <Notice>Hazırlama hizmetine şu an ulaşılamıyor. Bağlantını yenileyip tekrar deneyebilirsin.</Notice>
      )}
      {!!(error || store.error) && (
        <Text accessibilityRole="alert" style={s.error}>
          {error || store.error}
        </Text>
      )}
      {store.mode === 'api' &&
        !pending &&
        flow.phase !== 'unavailable' &&
        (store.error || !connectionReady) && (
          <Button
            label="Durumu yenile"
            icon={RefreshCw}
            variant="outline"
            disabled={store.busy}
            onPress={refresh}
          />
        )}
      {!pending && (
        <Button
          label={guide ? 'Fotoğraf rehberini kapat' : 'İyi bir avatar fotoğrafı nasıl çekilir?'}
          variant="ghost"
          onPress={() => setGuide(!guide)}
        />
      )}
      {guide && <PhotoGuide />}
    </Sheet>
  );
}
const o = StyleSheet.create({
  preview: { borderRadius: 20, backgroundColor: palette.sand, padding: 12 },
  photo: { height: 260, borderRadius: 16, backgroundColor: palette.paper },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  guide: { gap: 16 },
  status: { gap: 20, padding: 25, alignItems: 'center', backgroundColor: palette.paper, borderRadius: 20 },
  consent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    backgroundColor: palette.sage,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: palette.green,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
