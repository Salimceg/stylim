import React, { useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Download } from 'lucide-react-native';
import { useAppStore } from '../state/store';
import { saveRecordsFile } from '../services/export-file';
import { Button, Notice, Sheet, s } from './ui';

export function DataExport() {
  const [open, setOpen] = useState(false);
  const store = useAppStore();
  return (
    <View>
      <Button
        label="Kayıtlarımı dışa aktar"
        icon={Download}
        variant="outline"
        onPress={() => {
          store.clearError();
          setOpen(true);
        }}
      />
      {open && <ExportSheet key={`${store.mode}:${store.user?.id}`} onClose={() => setOpen(false)} />}
    </View>
  );
}
function ExportSheet({ onClose }: { onClose(): void }) {
  const store = useAppStore();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const unavailable = store.mode === 'api' && (!store.apiOnline || store.sessionExpired);
  const exportFile = async () => {
    if (pending || store.busy || unavailable) return;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const prepared = await store.exportRecords();
      if (!prepared || !alive.current) return;
      const status = await saveRecordsFile(prepared.document, () => alive.current && prepared.isCurrent());
      if (alive.current && prepared.isCurrent())
        setResult(
          status === 'download-started'
            ? 'İndirme başlatıldı. Dosyayı tarayıcının indirilenler bölümünden kontrol edebilirsin.'
            : 'Kaydetme seçenekleri açıldı. Dosyanın kaydedildiğini seçtiğin uygulamadan kontrol edebilirsin.',
        );
    } catch (failure) {
      if (alive.current)
        setError(failure instanceof Error ? failure.message : 'Dosya hazırlanamadı. Yeniden dene.');
    } finally {
      if (alive.current) setPending(false);
    }
  };
  return (
    <Sheet visible title="Kayıtların sende kalsın" onClose={onClose}>
      <Text style={s.text}>
        Dolap ve istek listendeki parça bilgilerini, kombinlerini, planlarını, seyahatlerini ve kullanım
        geçmişini JSON dosyası olarak al.
      </Text>
      <Notice>
        {store.mode === 'demo'
          ? 'Bu cihazdaki demo kayıtların aktarılır.'
          : 'Hesabındaki güncel kayıtlar sunucudan alınır. Silinmiş parçaların saklanan bilgileri de geçmişinle birlikte yer alır.'}
      </Notice>
      <Text style={s.subtitle}>
        Dosya hesap bilgilerini ve kişisel notlarını içerir. Fotoğraflar ve hazırlanmış görseller dahil
        edilmez. Bu dosyayı STYLIM’e geri yükleme özelliği henüz yok.
      </Text>
      {unavailable && <Notice>Güncel kayıtlarını almak için sunucuya bağlanıp hesabına giriş yap.</Notice>}
      {!!(error || store.error) && (
        <Text style={s.error} accessibilityRole="alert">
          {error || store.error}
        </Text>
      )}
      {!!result && (
        <Text style={s.text} accessibilityLiveRegion="polite">
          {result}
        </Text>
      )}
      <Button
        label={
          pending
            ? 'Dosya hazırlanıyor…'
            : Platform.OS === 'web'
              ? 'JSON dosyasını indir'
              : 'Dosyayı kaydet veya paylaş'
        }
        icon={Download}
        onPress={() => {
          void exportFile();
        }}
        disabled={pending || store.busy || unavailable}
      />
      <Button label="Kapat" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}
