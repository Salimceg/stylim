import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import {
  Shirt,
  Bookmark,
  CalendarDays,
  UserRound,
  Sparkles,
  ArrowUpRight,
  X,
  PanelTop,
  Leaf,
} from 'lucide-react-native';
import { useAppStore } from '../state/store';
import { palette, serif, s } from './ui';
import { Welcome } from './Welcome';
import { ConnectionStatus } from './ConnectionStatus';
import { demoCatalogId, isDemoAvatarAsset } from '../services/demo-assets';
import { demoImagesReady, prepareDemoImages } from '../services/demo-preload';
const tabs = [
  { path: '/', label: 'Giyinme odası', short: 'Giyin', icon: PanelTop },
  { path: '/wardrobe', label: 'Dolabım', short: 'Dolabım', icon: Shirt },
  { path: '/planner', label: 'Planlayıcı', short: 'Planla', icon: CalendarDays },
  { path: '/saved', label: 'Kaydettiklerim', short: 'Kayıtlı', icon: Bookmark },
  { path: '/profile', label: 'Profilim', short: 'Profil', icon: UserRound },
] as const;
export function Frame({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1000;
  const pathname = usePathname();
  const router = useRouter();
  const store = useAppStore();
  const needsDemo =
    !store.mode ||
    store.mode === 'demo' ||
    isDemoAvatarAsset(store.avatar?.assetUrl) ||
    store.items.some((item) => demoCatalogId(item));
  const [imagesReady, setImagesReady] = useState(demoImagesReady);
  const [imageError, setImageError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!needsDemo || imagesReady) return;
    let active = true;
    setImageError(false);
    void prepareDemoImages()
      .then(() => {
        if (active) setImagesReady(true);
      })
      .catch(() => {
        if (active) setImageError(true);
      });
    return () => {
      active = false;
    };
  }, [needsDemo, imagesReady, attempt]);
  useEffect(() => {
    const tick = setInterval(() => useAppStore.getState().refreshProcessing(), 700);
    const active = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const current = useAppStore.getState();
        if (current.mode === 'api') void current.sync();
        else current.refreshProcessing();
      }
    });
    return () => {
      clearInterval(tick);
      active.remove();
    };
  }, []);
  if (!store.hydrated || (needsDemo && !imagesReady))
    return (
      <View
        style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.paper }}
      >
        <Text style={f.logo}>STYLIM</Text>
        {imageError ? (
          <View style={{ alignItems: 'center', gap: 16, marginTop: 24 }}>
            <Text style={s.text}>Demo görselleri yüklenemedi.</Text>
            <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
              <Text style={{ color: palette.green, textDecorationLine: 'underline' }}>Yeniden dene</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <ActivityIndicator color={palette.green} style={{ marginTop: 24 }} />
            <Text style={[s.caption, { marginTop: 16 }]}>Giyinme odan hazırlanıyor…</Text>
          </>
        )}
      </View>
    );
  if (!store.mode) return <Welcome />;
  return (
    <View style={f.app}>
      {desktop && (
        <View style={f.sidebar}>
          <View style={{ gap: 6, marginBottom: 55 }}>
            <Text style={f.logo}>
              STYLIM<Text style={{ color: palette.green }}>.</Text>
            </Text>
            <Text style={f.brandSub}>KİŞİSEL GİYİNME ODAN</Text>
          </View>
          <View style={{ gap: 9 }}>
            {tabs.map((tab) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: pathname === tab.path }}
                key={tab.path}
                onPress={() => router.push(tab.path)}
                style={[f.nav, pathname === tab.path && f.activeNav]}
              >
                <tab.icon
                  size={20}
                  strokeWidth={1.5}
                  color={pathname === tab.path ? palette.ink : palette.muted}
                />
                <Text
                  style={[f.navLabel, pathname === tab.path && { color: palette.ink, fontWeight: '600' }]}
                >
                  {tab.label}
                </Text>
                {pathname === tab.path && <View style={f.dot} />}
              </Pressable>
            ))}
          </View>
          <View style={{ flex: 1 }} />
          <View style={f.tip}>
            <Leaf size={22} color={palette.green} />
            <Text style={{ fontFamily: serif, fontSize: 19, lineHeight: 25, color: palette.ink }}>
              Daha az düşün.{'\n'}Daha çok sen ol.
            </Text>
            <Text style={f.tipText}>Yeni bir stil, zaten dolabında.</Text>
          </View>
          <Pressable onPress={() => router.push('/profile')} style={f.profile}>
            <View style={f.userIcon}>
              <Text style={{ fontFamily: serif, fontSize: 21, color: palette.green }}>
                {store.user?.name?.charAt(0) || 'S'}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: palette.ink }}>
                {store.user?.name || 'Stil sahibi'}
              </Text>
              <Text style={{ fontSize: 10, color: palette.muted, marginTop: 4 }}>
                {store.mode === 'demo' ? 'Demo koleksiyonu' : 'Kişisel dolabın'}
              </Text>
            </View>
            <ArrowUpRight size={17} color={palette.muted} />
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={[f.topbar, !desktop && { paddingHorizontal: 20, height: 62 }]}>
          {desktop ? (
            <View style={s.row}>
              <View style={f.statusDot} />
              <Text style={{ fontSize: 11, color: palette.muted }}>Senin dolabın. Sonsuz olasılık.</Text>
            </View>
          ) : (
            <Text style={[f.logo, { fontSize: 25 }]}>STYLIM.</Text>
          )}
          <Pressable
            accessibilityLabel="AI Credits detayları"
            onPress={() => router.push('/profile')}
            style={f.credit}
          >
            <Sparkles size={13} color={palette.green} />
            <Text style={{ fontSize: 11, color: palette.green, fontWeight: '500' }}>
              {store.credits} AI Credits
            </Text>
            <Text style={{ fontSize: 9, color: palette.muted }}>
              {store.mode === 'demo'
                ? 'DEMO'
                : store.capabilities
                  ? store.capabilities.externalProcessing
                    ? 'AI'
                    : 'DEMO'
                  : '—'}
            </Text>
          </Pressable>
        </View>
        <ConnectionStatus />
        {store.error && (
          <View style={f.error}>
            <Text style={[s.error, { flex: 1 }]}>{store.error}</Text>
            <Pressable accessibilityLabel="Hatayı kapat" onPress={store.clearError}>
              <X size={18} color={palette.red} />
            </Pressable>
          </View>
        )}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {!desktop && (
          <View style={f.bottom}>
            {tabs.map((tab) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: pathname === tab.path }}
                accessibilityLabel={tab.label}
                key={tab.path}
                onPress={() => router.push(tab.path)}
                style={f.bottomTab}
              >
                <tab.icon
                  size={21}
                  color={pathname === tab.path ? palette.green : palette.muted}
                  strokeWidth={pathname === tab.path ? 2 : 1.5}
                />
                <Text
                  style={{
                    fontSize: 9,
                    color: pathname === tab.path ? palette.green : palette.muted,
                    fontWeight: pathname === tab.path ? '700' : '400',
                  }}
                >
                  {tab.short}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
const f = StyleSheet.create({
  app: { flex: 1, flexDirection: 'row', backgroundColor: palette.paper },
  sidebar: {
    width: 236,
    backgroundColor: '#FDFCFA',
    paddingHorizontal: 25,
    paddingTop: 42,
    borderRightWidth: 1,
    borderColor: palette.line,
  },
  logo: { fontSize: 32, fontWeight: '700', letterSpacing: 4, color: palette.ink },
  brandSub: { fontSize: 7, letterSpacing: 2.2, color: palette.muted },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 15,
    paddingHorizontal: 13,
    borderRadius: 12,
  },
  activeNav: { backgroundColor: '#E9EEDF' },
  navLabel: { fontSize: 12, color: palette.muted, flex: 1 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.green },
  tip: {
    padding: 18,
    backgroundColor: '#F0F1E8',
    borderRadius: 14,
    gap: 13,
    marginTop: 45,
    marginBottom: 30,
  },
  tipText: { fontSize: 10, color: palette.muted, lineHeight: 17 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 25,
    borderTopWidth: 1,
    borderColor: palette.line,
  },
  userIcon: {
    width: 37,
    height: 37,
    borderRadius: 19,
    backgroundColor: palette.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topbar: {
    height: 76,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 36,
    borderBottomWidth: 1,
    borderColor: palette.line,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#859570' },
  credit: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    padding: 9,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: '#DEE5D6',
    borderRadius: 30,
  },
  bottom: {
    flexDirection: 'row',
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: '#FFFEFC',
    borderTopWidth: 1,
    borderColor: palette.line,
  },
  bottomTab: { flex: 1, alignItems: 'center', gap: 6 },
  error: { padding: 14, backgroundColor: '#F8E6E3', flexDirection: 'row', alignItems: 'center', gap: 15 },
});
