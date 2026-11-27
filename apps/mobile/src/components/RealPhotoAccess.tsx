import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useAppStore } from '../state/store';
import { Button, Field, Notice, SectionTitle, Sheet, s } from './ui';

/** Account entry without signing out of the demo before credentials succeed. */
export function RealPhotoAccess() {
  const mode = useAppStore((state) => state.mode);
  const [open, setOpen] = useState(false);
  if (mode !== 'demo') return null;
  return (
    <View style={s.card}>
      <SectionTitle>Kendi kıyafetini dene</SectionTitle>
      <Text style={s.text}>
        Şu an örnek dolaptasın. Buradaki parçalar fotoğraflarından üretilmez. Gerçek deneme için hesabına
        giriş yap, kendi avatarını hazırla ve ardından kıyafet fotoğrafını ekle.
      </Text>
      <Button label="Gerçek fotoğraf denemesine geç" onPress={() => setOpen(true)} />
      {open && <AccountEntry onClose={() => setOpen(false)} />}
    </View>
  );
}
function AccountEntry({ onClose }: { onClose(): void }) {
  const store = useAppStore();
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const submitting = useRef(false);
  async function submit() {
    if (submitting.current || store.busy) return;
    submitting.current = true;
    try {
      if (register) await store.register(email.trim(), password, name.trim());
      else await store.login(email.trim(), password);
    } finally {
      submitting.current = false;
    }
  }
  return (
    <Sheet
      visible
      onClose={store.busy ? () => {} : onClose}
      title={register ? 'Hesabını oluştur' : 'Hesabına giriş yap'}
    >
      <Notice>
        Başarılı girişte hesabının dolabına geçilir; bu demo dolabındaki düzenlemeler hesaba aktarılmaz. Giriş
        yapmak fotoğraf göndermez veya AI hazırlaması başlatmaz.
      </Notice>
      {register && <Field label="Adın" value={name} onChangeText={setName} disabled={store.busy} />}
      <Field
        label="E-posta"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        disabled={store.busy}
      />
      <Field
        label="Şifre"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        disabled={store.busy}
      />
      {!!store.error && (
        <Text accessibilityRole="alert" style={s.error}>
          {store.error}
        </Text>
      )}
      <Button
        label={store.busy ? 'Bağlanıyor…' : register ? 'Hesap oluştur' : 'Giriş yap'}
        disabled={store.busy || !email.trim() || password.length < 8 || (register && !name.trim())}
        onPress={() => {
          void submit();
        }}
      />
      <Button
        label={register ? 'Zaten hesabım var' : 'Yeni hesap oluştur'}
        variant="outline"
        disabled={store.busy}
        onPress={() => {
          store.clearError();
          setRegister(!register);
        }}
      />
    </Sheet>
  );
}
