import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowRight, CheckCircle2, LockKeyhole, RefreshCw, WifiOff } from 'lucide-react-native';
import { useAppStore } from '../state/store';
import { Button, Field, palette, s, Sheet } from './ui';

export function ConnectionStatus({ detailed = false }: { detailed?: boolean }) {
  const store = useAppStore();
  const [showLogin, setShowLogin] = useState(false);
  useEffect(() => {
    if (!store.sessionExpired || store.mode !== 'api') setShowLogin(false);
  }, [store.sessionExpired, store.mode]);

  if (store.mode !== 'api') return null;
  const initialSync = store.syncing && !store.lastSyncedAt;
  if (!detailed && store.apiOnline && !store.sessionExpired && !store.needsSync && !initialSync) return null;

  const expired = store.sessionExpired;
  const checking = store.syncing && (!store.apiOnline || initialSync);
  const title = expired
    ? 'Yeniden giriş gerekiyor'
    : checking
      ? 'Bağlantı kontrol ediliyor…'
      : store.needsSync
        ? 'Kaydın alındı, dolabını eşitle'
        : !store.apiOnline
          ? 'Sunucuya ulaşılamadı'
          : store.syncing
            ? 'Dolabın eşitleniyor…'
            : 'Son eşitleme başarılı';
  const description = store.needsSync
    ? expired
      ? 'Son işlemin sunucuda kaydedildi. Yeniden giriş yapınca dolabın eşitlenecek; işlemi tekrar gönderme.'
      : 'Son işlemin sunucuda kaydedildi. Yeni bir değişiklikten önce güncel durumu indir; hazır parçalarını kullanmaya devam edebilirsin.'
    : expired
      ? 'Dolabın burada. Yeni işlemler için hesabına tekrar giriş yap.'
      : !store.apiOnline || initialSync
        ? 'Bu cihazda saklanan hazır parçaları denemeye devam edebilirsin.'
        : 'Hazır parçaların ve kayıtların bu hesabına bağlı.';
  const Icon = expired ? LockKeyhole : store.apiOnline ? CheckCircle2 : WifiOff;
  const color = expired ? palette.orange : !store.apiOnline ? palette.muted : palette.green;
  const lastSynced = store.lastSyncedAt ? new Date(store.lastSyncedAt) : null;
  const lastSyncLabel =
    lastSynced && Number.isFinite(lastSynced.getTime())
      ? `Son başarılı eşitleme: ${lastSynced.toLocaleString('tr-TR', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}`
      : 'Bu hesap henüz bu cihazda eşitlenmedi.';

  return (
    <View style={[c.container, detailed ? c.details : c.banner, expired && c.expired]}>
      <View style={c.content}>
        {store.syncing && !expired ? (
          <ActivityIndicator size="small" color={palette.green} style={{ marginTop: 1 }} />
        ) : (
          <Icon size={19} color={color} style={{ marginTop: 1 }} />
        )}
        <View style={c.words} accessibilityLiveRegion="polite">
          <Text style={c.title}>{title}</Text>
          <Text style={c.description}>{description}</Text>
          {detailed && <Text style={c.lastSync}>{lastSyncLabel}</Text>}
        </View>
      </View>
      <Button
        label={
          expired
            ? 'Yeniden giriş yap'
            : store.syncing
              ? 'Eşitleniyor…'
              : store.apiOnline || store.needsSync
                ? 'Şimdi eşitle'
                : 'Yeniden dene'
        }
        icon={expired ? LockKeyhole : RefreshCw}
        small
        variant="outline"
        disabled={store.busy || store.syncing || (expired && !store.user?.email)}
        onPress={() => {
          if (expired) {
            store.clearError();
            setShowLogin(true);
          } else void store.sync();
        }}
      />
      {showLogin && expired && store.user?.email && (
        <ReauthenticationSheet
          key={`${store.user.id}:${store.user.email}`}
          email={store.user.email}
          onClose={() => setShowLogin(false)}
        />
      )}
    </View>
  );
}

// Mount only while the sheet is open so its password is discarded when dismissed.
function ReauthenticationSheet({ email, onClose }: { email: string; onClose(): void }) {
  const store = useAppStore();
  const [password, setPassword] = useState('');
  const disabled = store.busy || password.length === 0;
  const submit = () => {
    if (!disabled) void store.login(email, password);
  };
  return (
    <Sheet visible onClose={onClose} title="Yeniden giriş">
      <Text style={s.text}>
        Oturumunu yenilemek için şifreni gir. Bu cihazdaki dolabın korunur; bağlantı kurulduğunda hesabınla
        eşitlenir.
      </Text>
      <Field label="E-posta" value={email} onChangeText={() => {}} keyboardType="email-address" disabled />
      <View style={{ gap: 8 }}>
        <Text style={s.fieldLabel}>Şifre</Text>
        <TextInput
          accessibilityLabel="Şifre"
          value={password}
          onChangeText={setPassword}
          editable={!store.busy}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          style={s.input}
        />
      </View>
      {!!store.error && (
        <Text style={s.error} accessibilityRole="alert">
          {store.error}
        </Text>
      )}
      <Button
        label={store.busy ? 'Giriş yapılıyor…' : 'Giriş yap'}
        icon={ArrowRight}
        disabled={disabled}
        onPress={submit}
      />
      <Button label="Şimdilik dolabıma dön" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

const c = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 },
  banner: {
    paddingHorizontal: 20,
    paddingVertical: 13,
    backgroundColor: '#F0EEE7',
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  details: { padding: 16, backgroundColor: palette.paper, borderRadius: 12 },
  expired: { backgroundColor: '#FFF0E5' },
  content: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 200 },
  words: { flex: 1, gap: 5 },
  title: { fontSize: 12, fontWeight: '600', color: palette.ink, lineHeight: 18 },
  description: { fontSize: 12, color: palette.muted, lineHeight: 18 },
  lastSync: { fontSize: 11, color: palette.muted, lineHeight: 17, marginTop: 3 },
});
