import React, { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Check, Cloud, Leaf, LogOut, ShieldCheck, Sparkles, UserRound } from 'lucide-react-native';
import { calculateAnalytics, CATEGORY_LABELS, CATEGORIES } from '@stylim/shared';
import { useAppStore } from '../src/state/store';
import { Thumbnail } from '../src/components/Avatar';
import { Button, Heading, Notice, palette, s, SectionTitle, Sheet, serif } from '../src/components/ui';
import { Onboarding } from '../src/components/OutfitActions';
import { avatarFlow } from '../src/services/avatar-flow';
import { ConnectionStatus } from '../src/components/ConnectionStatus';
import { PasswordSettings } from '../src/components/PasswordSettings';
import { RealPhotoAccess } from '../src/components/RealPhotoAccess';
import { DataExport } from '../src/components/DataExport';
export default function Profile() {
  const store = useAppStore();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const [onboard, setOnboard] = useState(false);
  const [logout, setLogout] = useState(false);
  const analytics = calculateAnalytics(
    store.items.filter((i) => i.source === 'wardrobe'),
    store.outfits,
    store.wearLogs,
  );
  const stats = [
    { value: analytics.totalItems, label: 'Dolabındaki parça' },
    { value: analytics.totalOutfits, label: 'Kayıtlı kombin' },
    { value: analytics.totalWearLogs, label: 'Giyilme kaydı' },
    { value: `%${Math.round(analytics.unwornPercentage)}`, label: 'Henüz giyilmemiş' },
  ];
  return (
    <View style={[s.page, compact && { padding: 20 }]}>
      <Heading
        kicker="STİLİNİ TANI"
        title="Biraz daha sen"
        sub="Dolabının ritmini ve sana iyi gelen parçaları keşfet."
      />
      <RealPhotoAccess />
      {store.mode === 'demo' && (
        <Notice>Fotoğraf görünümündeki örnek model ve 15 hazır parçayla kendi kombinlerini keşfet.</Notice>
      )}
      <View style={[s.card, { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }]}>
        <View style={p.portrait}>
          <UserRound size={28} strokeWidth={1.4} color={palette.green} />
        </View>
        <View style={{ flex: 1, minWidth: 180 }}>
          <Text style={{ fontFamily: serif, fontSize: 27, color: palette.ink }}>{store.user?.name}</Text>
          <Text style={[s.caption, { marginTop: 7 }]}>
            {store.user?.email || 'Sana ayrılmış bir demo alanı'}
          </Text>
        </View>
        <Button
          label={avatarFlow(store.avatar, store.jobs).actionLabel}
          variant="outline"
          onPress={() => setOnboard(true)}
          small
        />
      </View>
      <View style={p.stats}>
        {stats.map((stat) => (
          <View key={stat.label} style={[p.stat, { width: compact ? '47%' : '23%' }]}>
            <Text style={{ fontFamily: serif, fontSize: 35, color: palette.ink }}>{stat.value}</Text>
            <Text style={s.caption}>{stat.label}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: width > 1180 ? 'row' : 'column', gap: 22 }}>
        <View style={[s.card, { flex: 1 }]}>
          <SectionTitle>Dolabının renkleri</SectionTitle>
          <Text style={s.subtitle}>En çok kullandığın parçalar stilinin izini taşır.</Text>
          {CATEGORIES.map((cat) => (
            <View key={cat} style={{ gap: 9 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={s.text}>{CATEGORY_LABELS[cat]}</Text>
                <Text style={s.caption}>{analytics.categoryCounts[cat]} parça</Text>
              </View>
              <View style={{ height: 7, backgroundColor: palette.sand, borderRadius: 4 }}>
                <View
                  style={{
                    height: 7,
                    width: `${analytics.totalItems ? (analytics.categoryCounts[cat] / analytics.totalItems) * 100 : 0}%`,
                    backgroundColor: palette.green,
                    borderRadius: 4,
                  }}
                />
              </View>
            </View>
          ))}
          <View style={[s.row, { marginTop: 10 }]}>
            <Leaf size={17} color={palette.green} />
            <Text style={s.caption}>Yeni bir parça almadan önce dolabını yeniden keşfet.</Text>
          </View>
        </View>
        <View style={[s.card, { flex: 1 }]}>
          <SectionTitle>En çok giydiklerin</SectionTitle>
          {analytics.itemStats
            .filter((i) => i.totalWearCount > 0)
            .sort((a, b) => b.totalWearCount - a.totalWearCount)
            .slice(0, 4)
            .map((stat) => (
              <View key={stat.itemId} style={s.row}>
                <Thumbnail item={stat.item} size={52} />
                <View style={{ flex: 1, gap: 5 }}>
                  <Text style={s.text}>{stat.item.name}</Text>
                  <Text style={s.caption}>
                    {stat.totalWearCount} kez giyildi
                    {stat.costPerWear != null
                      ? ` · Giyim başına ${stat.costPerWear.toFixed(2)} ${stat.item.currency || 'TRY'}`
                      : ''}
                  </Text>
                </View>
              </View>
            ))}
          {!store.wearLogs.length && (
            <View style={{ padding: 20, gap: 15 }}>
              <Check size={30} color={palette.green} />
              <Text style={{ fontFamily: serif, fontSize: 23, color: palette.ink }}>
                Her kombinin bir hikâyesi var.
              </Text>
              <Text style={s.subtitle}>
                Giyinme odasındaki “Bugün giydim” düğmesiyle kullanımını kaydet. En çok sevdiğin parçalar
                burada görünsün.
              </Text>
            </View>
          )}
        </View>
      </View>
      <View style={[s.card, { gap: 20 }]}>
        <View style={s.row}>
          <Sparkles size={22} color={palette.green} />
          <View style={{ flex: 1 }}>
            <SectionTitle
              aside={
                store.mode === 'demo'
                  ? 'ÜCRETSİZ DEMO'
                  : store.capabilities
                    ? store.capabilities.externalProcessing
                      ? 'DENEYSEL AI HAZIRLAMA'
                      : 'ÜCRETSİZ DEMO'
                    : 'HAZIRLAMA BİLGİSİ BEKLENİYOR'
              }
            >
              AI Credits
            </SectionTitle>
          </View>
          <Text style={{ fontFamily: serif, fontSize: 33, color: palette.green }}>{store.credits}</Text>
        </View>
        <Text style={s.text}>
          Credits yalnızca yeni avatar veya parça hazırlığında kullanılır. Kaydırma, kaydetme, planlama ve
          mevcut parçaları deneme ücretsizdir.
        </Text>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <View style={p.price}>
            <Text style={s.caption}>Avatar hazırlama</Text>
            <Text style={s.text}>5 Credits</Text>
          </View>
          <View style={p.price}>
            <Text style={s.caption}>Yeni parça</Text>
            <Text style={s.text}>1 Credit</Text>
          </View>
          <View style={p.price}>
            <Text style={s.caption}>Yeni kombin</Text>
            <Text style={s.text}>0 Credits</Text>
          </View>
        </View>
        <Notice>
          {store.mode === 'api' && !store.capabilities
            ? 'Hazırlama bilgisi sunucuya bağlanınca görünecek. Mevcut parçaları denemek kredi kullanmaz.'
            : store.mode === 'api' && store.capabilities?.externalProcessing
              ? 'Hazırlama OpenAI üzerinden yapılır; sağlayıcı ücreti sunucu hesabına aittir. STYLIM içinde ödeme alınmaz.'
              : 'Gerçek ödeme veya abonelik alınmaz. Avatar ve kıyafet hazırlığı demo sağlayıcısıyla çalışır.'}
        </Notice>
      </View>
      <View style={[s.card, { gap: 18 }]}>
        <SectionTitle>Çalışma alanın</SectionTitle>
        <View style={s.row}>
          <ShieldCheck size={18} color={palette.green} />
          <Text style={s.text}>
            {store.mode === 'demo'
              ? 'Demo verileri bu cihazda saklanıyor.'
              : 'Fotoğrafların ve dolabın kendi hesabına özel.'}
          </Text>
        </View>
        {store.mode === 'api' && (
          <>
            <ConnectionStatus detailed />
            <PasswordSettings key={store.user?.id} />
            {store.capabilities?.aiProvider === 'mock' && !store.capabilities.externalProcessing && (
              <Button
                label="Demo koleksiyonunu ekle"
                icon={Cloud}
                variant="outline"
                onPress={() => {
                  void store.seedAccount();
                }}
                disabled={
                  store.busy ||
                  store.syncing ||
                  store.sessionExpired ||
                  !store.apiOnline ||
                  !!store.avatar ||
                  store.items.length > 0
                }
              />
            )}
          </>
        )}
        <DataExport key={`${store.mode}:${store.user?.id}`} />
        <Button label="Oturumu kapat" icon={LogOut} variant="ghost" onPress={() => setLogout(true)} />
      </View>
      <Onboarding visible={onboard} onClose={() => setOnboard(false)} />
      <Sheet visible={logout} onClose={() => setLogout(false)} title="Şimdilik görüşürüz">
        <Text style={s.text}>
          Oturumdan çıkıp karşılama ekranına döneceksin. Hesap verilerin sunucuda kalır; demo alanı yeniden
          başladığında örnek koleksiyonla açılır.
        </Text>
        <Button
          label="Çıkış yap"
          icon={LogOut}
          onPress={() => {
            void store.signOut();
            setLogout(false);
          }}
        />
      </Sheet>
    </View>
  );
}
const p = StyleSheet.create({
  portrait: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: palette.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: { flexDirection: 'row', gap: 16, flexWrap: 'wrap', justifyContent: 'space-between' },
  stat: { backgroundColor: '#EBEEE3', borderRadius: 15, padding: 22, gap: 13 },
  price: { flex: 1, minWidth: 100, padding: 18, backgroundColor: palette.paper, borderRadius: 12, gap: 7 },
});
