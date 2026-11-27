import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ArrowRight, Check, Sparkles } from 'lucide-react-native';
import { DEMO_ITEMS, randomOutfit } from '@stylim/shared';
import { useAppStore } from '../state/store';
import { Avatar } from './Avatar';
import { Button, Field, Label, Notice, palette, s, serif } from './ui';
const demoSelection = randomOutfit(DEMO_ITEMS, () => 0);
export function Welcome() {
  const { width } = useWindowDimensions();
  const wide = width > 850;
  const store = useAppStore();
  const [form, setForm] = useState<'intro' | 'login' | 'register'>('intro');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <ScrollView contentContainerStyle={w.page} keyboardShouldPersistTaps="handled">
      <View style={[w.content, { flexDirection: wide ? 'row' : 'column' }]}>
        <View style={[w.left, wide ? { width: '49%' } : { width: '100%' }]}>
          <Text style={w.logo}>STYLIM.</Text>
          <View style={{ gap: 24, marginTop: wide ? 80 : 32, marginBottom: 40 }}>
            <Label>HER GÜN, BİRAZ DAHA SEN.</Label>
            <Text style={[w.title, !wide && { fontSize: 44 }]}>
              Dolabın aynı.{'\n'}Olasılıklar{'\n'}
              <Text style={{ fontStyle: 'italic', color: palette.green }}>sonsuz.</Text>
            </Text>
            <Text style={w.body}>
              Kendi giyinme odana hoş geldin. Bir kaydırmayla kombinini değiştir, sevdiğin halini keşfet.
            </Text>
          </View>
          {form === 'intro' ? (
            <View style={{ gap: 12, maxWidth: 350 }}>
              <Button
                label="Demo dolabını keşfet"
                icon={ArrowRight}
                onPress={store.enterDemo}
                testID="enter-demo"
              />
              <Button label="Hesap oluştur" onPress={() => setForm('register')} variant="outline" />
              <Button label="Zaten hesabım var" onPress={() => setForm('login')} variant="ghost" />
              <Text style={w.small}>Ücretsiz demo · Kart bilgisi gerekmez</Text>
            </View>
          ) : (
            <View style={{ gap: 17, maxWidth: 380 }}>
              <Text style={{ fontFamily: serif, fontSize: 27, color: palette.ink }}>
                {form === 'login' ? 'Tekrar hoş geldin.' : 'Stilinle tanışalım.'}
              </Text>
              {form === 'register' && <Field label="Adın" value={name} onChangeText={setName} />}
              <Field label="E-posta" keyboardType="email-address" value={email} onChangeText={setEmail} />
              <Field
                label="Şifre"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="En az 8 karakter"
              />
              {store.error && <Text style={s.error}>{store.error}</Text>}
              <Button
                disabled={
                  store.busy || !email || password.length < 8 || (form === 'register' && !name.trim())
                }
                label={store.busy ? 'Bir an…' : form === 'login' ? 'Giriş yap' : 'Hesabımı oluştur'}
                icon={ArrowRight}
                onPress={() => {
                  if (form === 'login') void store.login(email, password);
                  else void store.register(email, password, name);
                }}
              />
              <Button
                label="Geri dön"
                variant="ghost"
                onPress={() => {
                  setForm('intro');
                  store.clearError();
                }}
              />
              <Notice>Hesabına bağlanamazsan hazır demo dolabını keşfedebilirsin.</Notice>
            </View>
          )}
        </View>
        <View style={[w.right, wide ? { width: '46%' } : { width: '100%', marginTop: 30 }]}>
          <View style={w.artTop}>
            <Text style={w.edition}>THE EVERYDAY EDIT</Text>
            <View style={w.badge}>
              <Sparkles size={12} color={palette.green} />
              <Text style={{ fontSize: 10, color: palette.green }}>Sana özel bir alan</Text>
            </View>
          </View>
          <View style={w.oval} />
          <Avatar
            selection={demoSelection}
            items={DEMO_ITEMS}
            style={{ height: wide ? 600 : 440, alignSelf: 'center' }}
          />
          <View style={w.bottomLabel}>
            <View style={{ gap: 6 }}>
              <Text style={{ fontFamily: serif, fontSize: 23, color: palette.ink }}>
                Bir kaydırma. Yeni bir sen.
              </Text>
              <Text style={{ fontSize: 11, color: palette.muted }}>
                Önceden hazırlanmış katmanlarla anında dene.
              </Text>
            </View>
            <View style={w.check}>
              <Check size={19} color={palette.green} />
            </View>
          </View>
        </View>
      </View>
      <View style={w.footer}>
        <Text style={w.small}>Daha bilinçli bir dolap. Daha kişisel bir stil.</Text>
        <Text style={w.small}>STYLIM · KİŞİSEL GİYİNME ODAN</Text>
      </View>
    </ScrollView>
  );
}
const w = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: palette.paper, padding: 30, justifyContent: 'center' },
  content: { width: '100%', maxWidth: 1240, alignSelf: 'center', justifyContent: 'space-between', gap: 30 },
  left: { padding: 25 },
  logo: { fontSize: 30, fontWeight: '700', letterSpacing: 5, color: palette.ink },
  title: { fontFamily: serif, fontSize: 65, letterSpacing: -2, lineHeight: 72, color: palette.ink },
  body: { fontSize: 15, lineHeight: 25, color: palette.muted, maxWidth: 330 },
  right: {
    borderRadius: 180,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    backgroundColor: '#EAE9E1',
    overflow: 'hidden',
    paddingTop: 28,
    position: 'relative',
  },
  oval: {
    position: 'absolute',
    height: '80%',
    width: '82%',
    borderRadius: 250,
    backgroundColor: '#E0E1D6',
    top: '10%',
    left: '9%',
    borderWidth: 1,
    borderColor: '#D7D9CC',
  },
  artTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 30,
    zIndex: 1,
  },
  edition: { fontSize: 8, letterSpacing: 2, color: palette.muted },
  badge: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    padding: 10,
    backgroundColor: '#F7F7EE',
    borderRadius: 20,
  },
  bottomLabel: {
    padding: 26,
    backgroundColor: '#F1F0E8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    justifyContent: 'space-between',
  },
  check: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: { fontSize: 10, color: palette.muted, lineHeight: 16, textAlign: 'center' },
  footer: {
    width: '100%',
    maxWidth: 1190,
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 35,
    gap: 20,
  },
});
