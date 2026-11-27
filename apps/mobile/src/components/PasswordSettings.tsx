import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { LockKeyhole } from 'lucide-react-native';
import { useAppStore } from '../state/store';
import { passwordChangeError } from '../services/password';
import { Button, Notice, Sheet, s } from './ui';

export function PasswordSettings() {
  const store = useAppStore();
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  if (store.mode !== 'api') return null;
  return (
    <View style={{ gap: 12 }}>
      {changed && (
        <Notice>
          Şifren değişti. Tüm cihazlarda yeni şifrenle giriş yapmalısın. Dolabın ve kayıtların korundu.
        </Notice>
      )}
      <Button
        label="Şifremi değiştir"
        icon={LockKeyhole}
        variant="outline"
        disabled={store.busy || store.syncing || store.sessionExpired || !store.apiOnline}
        onPress={() => {
          store.clearError();
          setChanged(false);
          setOpen(true);
        }}
      />
      {open && (
        <PasswordSheet
          onClose={() => setOpen(false)}
          onSuccess={() => {
            setOpen(false);
            setChanged(true);
          }}
        />
      )}
    </View>
  );
}

// Passwords live only in this mounted form, never in persisted application state.
function PasswordSheet({ onClose, onSuccess }: { onClose(): void; onSuccess(): void }) {
  const store = useAppStore();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || store.busy;
  const submit = async () => {
    if (locked || store.sessionExpired || !store.apiOnline) return;
    const problem =
      passwordChangeError(current, next) ?? (next !== repeat ? 'Yeni şifreler eşleşmiyor.' : null);
    setError(problem);
    if (problem) return;
    setSubmitting(true);
    try {
      if (await store.changePassword(current, next)) onSuccess();
    } finally {
      setSubmitting(false);
    }
  };
  const fields = [
    { label: 'Mevcut şifre', value: current, change: setCurrent, existing: true },
    { label: 'Yeni şifre', value: next, change: setNext, existing: false },
    { label: 'Yeni şifreyi tekrar yaz', value: repeat, change: setRepeat, existing: false },
  ];
  return (
    <Sheet
      visible
      onClose={() => {
        if (!locked) onClose();
      }}
      title="Şifreni değiştir"
    >
      <Text style={s.text}>
        En az 8 karakterli yeni bir şifre belirle. Değişiklikten sonra bu cihaz dahil tüm cihazlarda yeniden
        giriş yapman gerekecek.
      </Text>
      {fields.map((field) => (
        <View key={field.label} style={{ gap: 8 }}>
          <Text style={s.fieldLabel}>{field.label}</Text>
          <TextInput
            accessibilityLabel={field.label}
            value={field.value}
            onChangeText={(value) => {
              field.change(value);
              setError(null);
            }}
            secureTextEntry
            editable={!locked}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={field.existing ? 'current-password' : 'new-password'}
            textContentType={field.existing ? 'password' : 'newPassword'}
            maxLength={72}
            style={s.input}
          />
        </View>
      ))}
      {!!(error || store.error) && (
        <Text style={s.error} accessibilityRole="alert">
          {error || store.error}
        </Text>
      )}
      <Button
        label={submitting ? 'Değiştiriliyor…' : 'Şifreyi değiştir'}
        onPress={() => {
          void submit();
        }}
        disabled={locked || !current || !next || !repeat || store.sessionExpired || !store.apiOnline}
      />
      <Button label="Vazgeç" variant="ghost" onPress={onClose} disabled={locked} />
    </Sheet>
  );
}
