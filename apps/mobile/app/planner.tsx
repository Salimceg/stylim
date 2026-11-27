import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Luggage,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { packingItems, localCalendarDate as dateKey } from '@stylim/shared';
import { useAppStore } from '../src/state/store';
import { Avatar, Thumbnail } from '../src/components/Avatar';
import {
  Button,
  Chip,
  Empty,
  Field,
  Heading,
  IconButton,
  Notice,
  palette,
  s,
  SectionTitle,
  Sheet,
  serif,
} from '../src/components/ui';
import { PlanSheet } from '../src/components/OutfitActions';
export default function Planner() {
  const store = useAppStore();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const [tab, setTab] = useState<'calendar' | 'trips'>('calendar');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(dateKey(new Date()));
  const [plan, setPlan] = useState(false);
  const [newTrip, setNewTrip] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState(dateKey(new Date()));
  const [end, setEnd] = useState(dateKey(new Date(Date.now() + 3 * 86400000)));
  const [tripDate, setTripDate] = useState(dateKey(new Date()));
  const [tripOutfit, setTripOutfit] = useState('');
  const [error, setError] = useState('');
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (month.getDay() + 6) % 7;
  const plans = store.plans.filter((p) => p.date.slice(0, 10) === selected);
  const trip = store.trips.find((t) => t.id === tripId);
  const packed = trip
    ? packingItems(
        trip.outfits.map((t) => store.outfits.find((o) => o.id === t.outfitId)).filter((o) => !!o),
        store.items,
      )
    : [];
  return (
    <View style={[s.page, compact && { padding: 20 }]}>
      <Heading
        kicker="GÜZEL GÜNLERE HAZIRLAN"
        title="Bir adım öncesi"
        sub="Ne giyeceğin belli olsun. Geriye günün keyfi kalsın."
        action={
          <IconButton
            icon={Plus}
            label={tab === 'calendar' ? 'Kombin planla' : 'Seyahat oluştur'}
            onPress={() => (tab === 'calendar' ? setPlan(true) : setNewTrip(true))}
          />
        }
      />
      <View style={s.row}>
        <Chip label="Takvimim" active={tab === 'calendar'} onPress={() => setTab('calendar')} />
        <Chip label="Seyahatlerim" active={tab === 'trips'} onPress={() => setTab('trips')} />
      </View>
      {tab === 'calendar' ? (
        <View style={{ flexDirection: width > 1180 ? 'row' : 'column', gap: 25 }}>
          <View style={[s.card, { flex: 1, minWidth: 0 }]}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ fontFamily: serif, fontSize: 25, color: palette.ink }}>
                {month.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}
              </Text>
              <View style={s.row}>
                <IconButton
                  icon={ChevronLeft}
                  label="Önceki ay"
                  onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                />
                <IconButton
                  icon={ChevronRight}
                  label="Sonraki ay"
                  onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                />
              </View>
            </View>
            <View style={p.calendar}>
              {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => (
                <View style={p.day} key={d}>
                  <Text style={s.caption}>{d}</Text>
                </View>
              ))}
              {Array.from({ length: offset }, (_, i) => (
                <View style={p.day} key={`blank${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const key = dateKey(new Date(month.getFullYear(), month.getMonth(), i + 1));
                const planned = store.plans.some((p) => p.date.slice(0, 10) === key);
                return (
                  <Pressable
                    accessibilityLabel={`${key}${planned ? ' plan var' : ''}`}
                    key={key}
                    onPress={() => setSelected(key)}
                    style={[p.day, p.date, selected === key && { backgroundColor: palette.ink }]}
                  >
                    <Text style={{ fontSize: 13, color: selected === key ? 'white' : palette.ink }}>
                      {i + 1}
                    </Text>
                    {planned && (
                      <View
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: selected === key ? 'white' : palette.green,
                          position: 'absolute',
                          bottom: 8,
                        }}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
            <Text style={s.caption}>Bir güne dokun, sana yakışan bir plan yap.</Text>
          </View>
          <View style={{ width: width > 1180 ? 320 : '100%', gap: 16 }}>
            <SectionTitle>
              {new Date(selected + 'T12:00:00').toLocaleDateString('tr-TR', {
                day: 'numeric',
                month: 'long',
                weekday: 'long',
              })}
            </SectionTitle>
            {plans.map((event) => {
              const outfit = store.outfits.find((o) => o.id === event.outfitId);
              return (
                <View key={event.id} style={s.card}>
                  <View style={s.row}>
                    {outfit && (
                      <Avatar
                        baseAsset={store.avatar?.assetUrl}
                        avatarId={store.avatar?.id}
                        selection={outfit}
                        items={store.items}
                        style={{ height: 110 }}
                      />
                    )}
                    <View style={{ flex: 1, gap: 7 }}>
                      <Text style={{ fontFamily: serif, fontSize: 21, color: palette.ink }}>
                        {event.title}
                      </Text>
                      <Text style={s.caption}>{outfit?.name || 'Kombin kaldırıldı'}</Text>
                      {!!event.notes && <Text style={s.caption}>{event.notes}</Text>}
                    </View>
                    <IconButton
                      icon={Trash2}
                      label="Planı sil"
                      onPress={() => {
                        void store.deletePlan(event.id);
                      }}
                    />
                  </View>
                  {outfit && (
                    <Button
                      small
                      variant="outline"
                      label="Kombini gör"
                      icon={ArrowRight}
                      onPress={() => {
                        store.loadOutfit(outfit.id);
                        router.push('/');
                      }}
                    />
                  )}
                </View>
              );
            })}
            {!plans.length && <Empty title="Gün senin." body="Bu gün için henüz bir kombin planlamadın." />}
            <Button label="Bu güne kombin ekle" icon={Plus} variant="outline" onPress={() => setPlan(true)} />
          </View>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}>
            {store.trips.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => {
                  setTripId(t.id);
                  setTripDate(t.startDate);
                  setError('');
                }}
                style={[s.card, { width: compact ? '100%' : '47.5%' }]}
              >
                <View
                  style={{
                    height: 120,
                    borderRadius: 12,
                    backgroundColor: '#E6EBDC',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Luggage size={45} strokeWidth={1} color={palette.green} />
                </View>
                <Text style={{ fontFamily: serif, fontSize: 25, color: palette.ink }}>{t.name}</Text>
                <View style={s.row}>
                  <MapPin size={13} color={palette.muted} />
                  <Text style={s.caption}>
                    {t.destination} · {t.startDate} — {t.endDate}
                  </Text>
                </View>
                <Text style={s.caption}>{t.outfits.length} gün için kombin hazır</Text>
              </Pressable>
            ))}
          </View>
          {!store.trips.length && (
            <Empty
              title="Sırada neresi var?"
              body="Seyahat günlerine kombin seç. Ortak parçaları tek kez içeren valiz listen kendiliğinden oluşsun."
              action="Seyahat ekle"
              onPress={() => setNewTrip(true)}
            />
          )}
        </>
      )}
      <PlanSheet
        key={selected + String(plan)}
        visible={plan}
        onClose={() => setPlan(false)}
        initialDate={selected}
      />
      <Sheet visible={newTrip} onClose={() => setNewTrip(false)} title="Bir sonraki durak">
        <Field label="Seyahat adı" value={name} onChangeText={setName} placeholder="Küçük bir şehir molası" />
        <Field label="Nereye?" value={destination} onChangeText={setDestination} placeholder="İstanbul" />
        <Field label="Başlangıç (YYYY-AA-GG)" value={start} onChangeText={setStart} />
        <Field label="Bitiş (YYYY-AA-GG)" value={end} onChangeText={setEnd} />
        {!!error && <Text style={s.error}>{error}</Text>}
        <Button
          label="Seyahati oluştur"
          disabled={!name || !destination}
          icon={Luggage}
          onPress={() => {
            if (
              !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
              !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
              !Number.isFinite(Date.parse(start)) ||
              !Number.isFinite(Date.parse(end)) ||
              end < start
            ) {
              setError('Tarihleri kontrol et; bitiş başlangıçtan önce olamaz.');
              return;
            }
            void store.createTrip(name, destination, start, end).then((id) => {
              if (id) {
                setNewTrip(false);
                setTripId(id);
                setTripDate(start);
              }
            });
          }}
        />
      </Sheet>
      <Sheet visible={!!trip} onClose={() => setTripId(null)} title={trip?.name || 'Seyahat'}>
        {trip && (
          <>
            <Text style={s.caption}>
              {trip.destination} · {trip.startDate} — {trip.endDate}
            </Text>
            <SectionTitle>Günlerin, kombinlerin</SectionTitle>
            {trip.outfits.map((day) => {
              const o = store.outfits.find((i) => i.id === day.outfitId);
              return (
                <View key={day.date} style={[s.row, { justifyContent: 'space-between' }]}>
                  <View>
                    <Text style={s.text}>{day.date}</Text>
                    <Text style={s.caption}>{o?.name || 'Kombin kaldırıldı'}</Text>
                  </View>
                  <IconButton
                    icon={Trash2}
                    label={`${day.date} kombinini kaldır`}
                    onPress={() => {
                      void store.removeTripOutfit(trip.id, day.date);
                    }}
                  />
                </View>
              );
            })}
            <Field label="Gün (YYYY-AA-GG)" value={tripDate} onChangeText={setTripDate} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {store.outfits.map((o) => (
                <Chip
                  key={o.id}
                  label={o.name}
                  active={tripOutfit === o.id}
                  onPress={() => setTripOutfit(o.id)}
                />
              ))}
            </View>
            {!store.outfits.length && <Notice>Önce giyinme odasında bir kombin kaydet.</Notice>}
            <Button
              label="Bu güne ata"
              icon={Plus}
              variant="outline"
              disabled={!tripOutfit}
              onPress={() => {
                if (tripDate < trip.startDate || tripDate > trip.endDate) {
                  setError('Seyahat tarihleri içinde bir gün seç.');
                  return;
                }
                setError('');
                void store.assignTripOutfit(trip.id, tripDate, tripOutfit);
              }}
            />
            {!!error && <Text style={s.error}>{error}</Text>}
            <View style={s.divider} />
            <SectionTitle
              aside={`${packed.filter((i) => trip.packedItemIds.includes(i.id)).length} / ${packed.length} hazır`}
            >
              Valiz listem
            </SectionTitle>
            {packed.map((item) => (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: trip.packedItemIds.includes(item.id) }}
                accessibilityLabel={item.name}
                key={item.id}
                onPress={() => {
                  void store.togglePacked(trip.id, item.id);
                }}
                style={s.row}
              >
                <View
                  style={[
                    p.checkbox,
                    trip.packedItemIds.includes(item.id) && {
                      backgroundColor: palette.green,
                      borderColor: palette.green,
                    },
                  ]}
                >
                  {trip.packedItemIds.includes(item.id) && <Check size={13} color="white" />}
                </View>
                <Thumbnail item={item} size={42} />
                <Text style={[s.text, { flex: 1 }]}>{item.name}</Text>
              </Pressable>
            ))}
            {!packed.length && (
              <Text style={s.caption}>Günlerine kombin atadığında liste burada oluşacak.</Text>
            )}
            <Button
              label="Seyahati sil"
              icon={Trash2}
              variant="ghost"
              onPress={() => {
                void store.deleteTrip(trip.id).then(() => setTripId(null));
              }}
            />
          </>
        )}
      </Sheet>
    </View>
  );
}
const p = StyleSheet.create({
  calendar: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 9 },
  day: { width: '14.2857%', height: 48, alignItems: 'center', justifyContent: 'center' },
  date: { borderRadius: 13 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
