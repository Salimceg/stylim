import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  CATEGORIES,
  CATEGORY_SELECTION_KEYS,
  DEMO_AVATAR,
  DEMO_CATALOG_VERSION,
  DEMO_ITEMS,
  DEMO_MODELS,
  EMPTY_SELECTION,
  cycleItem,
  randomOutfit,
  sanitizeSelection,
  RuleBasedRecommendationProvider,
  normalizeItemColors,
  createRecordsExport,
  calendarDateAt,
  wearCalendarDate,
  type RecordsExport,
  type Outfit,
  type OutfitSelection,
  type WardrobeItem,
} from '@stylim/shared';
import {
  cachePreparedAsset,
  readPreparedAsset,
  readCachedPreparedAsset,
  clearPreparedAssets,
  type AssetOrigins,
} from '../services/assets';
import { ApiError, type ApiClient } from '../services/api';
import { passwordChangeError } from '../services/password';
import type {
  ApiCapabilities,
  AppData,
  AppState,
  AppTrip,
  LocalJob,
  UploadInput,
  WishlistInput,
} from './types';

export const PREPARATION_COST = 1;
export const AVATAR_COST = 5;
const DEMO_ID = 'demo-user';
const SYNC_REQUIRED =
  'İşlem sunucuda kaydedildi. Yeniden göndermek yerine bağlantı bölümünden dolabını eşitle.';
const blankData = (): AppData => ({
  mode: null,
  needsSync: false,
  lastSyncedAt: null,
  user: null,
  avatar: null,
  assetOrigins: { items: {} },
  capabilities: null,
  items: [],
  selection: { ...EMPTY_SELECTION },
  pendingTryOnId: null,
  outfits: [],
  lookbooks: [],
  plans: [],
  trips: [],
  wearLogs: [],
  jobs: [],
  creditTransactions: [],
  credits: 0,
  feedback: [],
  weather: { temperature: 22, feelsLike: 22, condition: 'sun', rainProbability: 5, windSpeed: 8 },
  demoCatalog: 1,
});
const uuid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Bir sorun oluştu. Lütfen yeniden dene.';
const isDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !Number.isNaN(Date.parse(date)) &&
  new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
const requiredName = (name: string, fallback?: string) => {
  const trimmed = name.trim();
  if (!trimmed && !fallback) throw new Error('Lütfen bir isim yaz.');
  return (trimmed || fallback || '').slice(0, 100);
};
const selectionOf = (value: OutfitSelection): OutfitSelection => ({
  topId: value.topId,
  bottomId: value.bottomId,
  shoesId: value.shoesId,
  glassesId: value.glassesId,
});

/** Wishlist layers remain only when explicitly selected; random/cycle never introduce them. */
export function validSelection(selection: OutfitSelection, items: WardrobeItem[]): OutfitSelection {
  return sanitizeSelection(selection, items);
}
export function uniquePackingIds(trip: AppTrip, outfits: Outfit[], items: WardrobeItem[]): string[] {
  const wardrobeIds = new Set(items.filter((item) => item.source === 'wardrobe').map((item) => item.id));
  const outfitIds = new Set(trip.outfits.map((entry) => entry.outfitId));
  return [
    ...new Set(
      outfits
        .filter((outfit) => outfitIds.has(outfit.id))
        .flatMap((outfit) => Object.values(selectionOf(outfit)))
        .filter((id): id is string => id !== null && wardrobeIds.has(id)),
    ),
  ];
}
function keyForUri(uri: string | undefined, category: WardrobeItem['category']): string | undefined {
  if (!uri) return undefined;
  let hash = 2166136261;
  for (let i = 0; i < uri.length; i += 1) hash = Math.imul(hash ^ uri.charCodeAt(i), 16777619);
  return `${category}:local-${(hash >>> 0).toString(36)}-${uri.length}`;
}
function storedPreparationKey(item: WardrobeItem): string | undefined {
  if (item.originalImage) return keyForUri(item.originalImage, item.category);
  // Interpret older URI-only keys in their saved category without rewriting records.
  return item.preparationKey?.startsWith('local-')
    ? `${item.category}:${item.preparationKey}`
    : item.preparationKey;
}
function createMockItem(
  input: UploadInput,
  source: 'wardrobe' | 'wishlist',
  index: number,
  userId: string,
  createdAt: string,
): WardrobeItem {
  const category = input.category ?? 'TOP';
  const templates = DEMO_ITEMS.filter((item) => item.category === category);
  const template = templates[index % templates.length];
  if (!template) throw new Error('Bu kategori için demo katmanı bulunamadı.');
  return {
    ...template,
    id: uuid(),
    userId,
    name: requiredName(input.name ?? '', `Yeni ${template.name}`),
    source,
    createdAt,
    favorite: false,
    processingStatus: 'QUEUED',
    originalImage: input.uri,
    preparationKey: keyForUri(input.uri, category),
    // Mock uses the pre-aligned transparent template. The source photo is not a generated try-on.
    processedAsset: '',
    thumbnail: template.thumbnail,
  };
}
function readyMockItem(item: WardrobeItem): WardrobeItem {
  const template =
    // The thumbnail identifies the template picked at upload. Editable descriptions
    // must not pick a different image when a queued job finishes after a restart.
    DEMO_ITEMS.find(
      (candidate) => candidate.category === item.category && candidate.thumbnail === item.thumbnail,
    ) ??
    DEMO_ITEMS.find(
      (candidate) =>
        candidate.category === item.category &&
        candidate.subcategory === item.subcategory &&
        candidate.colors[0] === item.colors[0],
    ) ??
    DEMO_ITEMS.find((candidate) => candidate.category === item.category);
  if (!template) return { ...item, processingStatus: 'FAILED', processingError: 'Demo katmanı bulunamadı.' };
  return {
    ...item,
    processingStatus: 'READY',
    processedAsset: template.processedAsset,
    thumbnail: template.thumbnail,
    processingError: undefined,
  };
}
type ApiJob = Partial<LocalJob> & { id: string; targetId?: string; type?: string };
type ApiSnapshot = Omit<Partial<AppData>, 'jobs'> & { wishlist?: WardrobeItem[]; jobs?: ApiJob[] };

export function createAppStore(
  storage: StateStorage,
  client?: ApiClient,
  clock: () => number = Date.now,
  storageName = 'stylim-v1',
) {
  let pending = 0;
  let syncEpoch: number | null = null;
  let lastPoll = 0;
  let sessionEpoch = 0;
  let snapshotSequence = 0;
  let appliedSnapshot = 0;
  let mutationRevision = 0;
  const retrying = new Set<string>();
  return createStore<AppState>()(
    persist(
      (set, get) => {
        const stamp = () => new Date(clock()).toISOString();
        const owner = () => get().user?.id ?? DEMO_ID;
        const requireClient = () => {
          if (!client) throw new Error('API bağlantısı yapılandırılmadı.');
          return client;
        };
        const startSession = () => {
          sessionEpoch++;
          pending = 0;
          syncEpoch = null;
          lastPoll = 0;
          set({ busy: false, syncing: false, apiOnline: false });
          return sessionEpoch;
        };
        const recordFailure = (error: unknown) => {
          const expired = get().mode === 'api' && error instanceof ApiError && error.status === 401;
          const unreachable = error instanceof ApiError && (error.status === 0 || error.status >= 500);
          set({
            error: expired
              ? 'Oturumun süresi doldu. Dolabına devam etmek için yeniden giriş yap.'
              : message(error),
            ...(expired ? { sessionExpired: true, apiOnline: false } : {}),
            ...(unreachable ? { apiOnline: false } : {}),
          });
        };
        const execute = async <T>(fn: () => Promise<T> | T, allowExpired = false): Promise<T | undefined> => {
          const epoch = sessionEpoch;
          pending += 1;
          set({ busy: true, error: null });
          try {
            if (!allowExpired && get().mode === 'api' && get().sessionExpired)
              throw new ApiError('Hesabına yeniden giriş yap.', 401);
            return await fn();
          } catch (error) {
            if (epoch === sessionEpoch) {
              if (allowExpired && error instanceof ApiError && error.status === 401)
                set({ error: message(error) });
              else recordFailure(error);
            }
            return undefined;
          } finally {
            if (epoch === sessionEpoch) {
              pending -= 1;
              set({ busy: pending > 0 });
            }
          }
        };
        const ingest = (snapshot: ApiSnapshot) => {
          const items = [...(snapshot.items ?? []), ...(snapshot.wishlist ?? [])];
          const unique = [...new Map(items.map((item) => [item.id, item])).values()];
          const pendingItem = unique.find(
            (item) => item.id === get().pendingTryOnId && item.processingStatus === 'READY',
          );
          const selection = validSelection(get().selection, unique);
          if (pendingItem) selection[CATEGORY_SELECTION_KEYS[pendingItem.category]] = pendingItem.id;
          const jobs: LocalJob[] = (snapshot.jobs ?? []).map((job) => ({
            id: job.id,
            userId: job.userId ?? owner(),
            itemId: job.itemId ?? job.targetId ?? '',
            status: job.status ?? 'QUEUED',
            stage: job.stage,
            progress: job.progress ?? (job.status === 'READY' ? 100 : job.status === 'PROCESSING' ? 50 : 0),
            createdAt: job.createdAt ?? stamp(),
            updatedAt: job.updatedAt ?? stamp(),
            attempts: job.attempts ?? 1,
            error: job.error,
            startedAt: job.startedAt ?? stamp(),
            readyAt: job.readyAt ?? stamp(),
            type: job.type?.includes('AVATAR')
              ? 'AVATAR'
              : job.type?.includes('WISHLIST')
                ? 'WISHLIST'
                : 'GARMENT',
          }));
          set({
            user: snapshot.user ?? get().user,
            avatar: snapshot.avatar ?? null,
            assetOrigins: snapshot.assetOrigins ?? get().assetOrigins,
            capabilities: snapshot.capabilities ?? get().capabilities,
            items: unique,
            outfits: snapshot.outfits ?? [],
            lookbooks: snapshot.lookbooks ?? [],
            plans: snapshot.plans ?? [],
            trips: (snapshot.trips ?? []).map((trip) => ({
              ...trip,
              outfits: trip.outfits ?? [],
              packedItemIds: trip.packedItemIds ?? [],
            })),
            wearLogs: snapshot.wearLogs ?? [],
            jobs,
            creditTransactions: snapshot.creditTransactions ?? [],
            feedback: snapshot.feedback ?? [],
            credits: snapshot.credits ?? snapshot.user?.credits ?? 0,
            selection,
            pendingTryOnId: pendingItem ? null : get().pendingTryOnId,
            apiOnline: true,
            sessionExpired: false,
            lastSyncedAt: stamp(),
            needsSync: false,
            error: null,
          });
        };
        const fetchState = async () => {
          const epoch = sessionEpoch;
          const revision = mutationRevision;
          const sequence = ++snapshotSequence;
          const userId = get().user?.id;
          const isCurrent = () =>
            epoch === sessionEpoch &&
            revision === mutationRevision &&
            sequence > appliedSnapshot &&
            get().mode === 'api' &&
            get().user?.id === userId;
          const load = async () => {
            const snapshot = await requireClient().request<ApiSnapshot>('/state');
            if (!isCurrent()) return;
            snapshot.capabilities = await requireClient()
              .request<ApiCapabilities>('/capabilities', 'GET', undefined, false)
              .catch(() => null);
            if (!isCurrent()) return;
            const namespace = `${requireClient().baseUrl}|${snapshot.user?.id ?? owner()}`;
            // Restore URI-to-local mappings from the persisted item fields. Bytes are stored only
            // once in Zustand/AsyncStorage, so a restart does not require downloading every layer.
            const previous = get();
            // The shared memory cache is bounded. Keep validated references for this snapshot
            // separately so a large wardrobe cannot evict its own earlier restored layers.
            const restored = new Map<string, string>();
            if (!snapshot.user || previous.user?.id === snapshot.user.id) {
              for (const item of previous.items) {
                const origin = previous.assetOrigins?.items[item.id];
                if (origin?.processedAsset && readPreparedAsset(item.processedAsset)) {
                  const local = await requireClient().restorePreparedAsset(
                    item.processedAsset,
                    `${namespace}\n${origin.processedAsset}`,
                  );
                  if (local) restored.set(origin.processedAsset, local);
                }
                if (origin?.thumbnail && readPreparedAsset(item.thumbnail)) {
                  const local = await requireClient().restorePreparedAsset(
                    item.thumbnail,
                    `${namespace}\n${origin.thumbnail}`,
                  );
                  if (local) restored.set(origin.thumbnail, local);
                }
              }
              if (
                previous.assetOrigins?.avatar &&
                previous.avatar &&
                readPreparedAsset(previous.avatar.assetUrl)
              ) {
                const local = await requireClient().restorePreparedAsset(
                  previous.avatar.assetUrl,
                  `${namespace}\n${previous.assetOrigins.avatar}`,
                );
                if (local) restored.set(previous.assetOrigins.avatar, local);
              }
            }
            const allItems = [...(snapshot.items ?? []), ...(snapshot.wishlist ?? [])];
            const sources = allItems
              .flatMap((item) => [
                item.processingStatus === 'READY' ? item.processedAsset : '',
                item.thumbnail,
              ])
              .filter(Boolean);
            if (snapshot.avatar?.processingStatus === 'READY') sources.push(snapshot.avatar.assetUrl);
            // Authenticated preparation fetches happen during synchronization, never during a swipe.
            const prepared = new Map<string, string>();
            const pendingSources = [...new Set(sources)];
            const downloadNext = async (): Promise<void> => {
              if (!isCurrent()) return;
              const uri = pendingSources.pop();
              if (!uri) return;
              const restoredLocal = restored.get(uri);
              if (restoredLocal) {
                prepared.set(uri, restoredLocal);
              } else if (readPreparedAsset(uri)) {
                const local = await requireClient().restorePreparedAsset(uri, `${namespace}\n${uri}`);
                if (!local) throw new Error('Yerel görsel bulunamadı. Yeniden senkronize et.');
                prepared.set(uri, local);
              } else {
                const cached = readCachedPreparedAsset(namespace, uri);
                const localCached = cached
                  ? await requireClient().restorePreparedAsset(cached, `${namespace}\n${uri}`)
                  : null;
                if (localCached) prepared.set(uri, localCached);
                else {
                  let path = uri;
                  if (/^https?:\/\//i.test(uri)) {
                    const url = new URL(uri);
                    const apiUrl = new URL(requireClient().baseUrl);
                    if (url.origin !== apiUrl.origin)
                      throw new Error('Hazırlanan görselin sunucusu hesap sunucusuyla eşleşmiyor.');
                    path = `${url.pathname}${url.search}`;
                  }
                  const dataUri = await requireClient().requestAsset(path, true, `${namespace}\n${uri}`);
                  cachePreparedAsset(namespace, uri, dataUri);
                  prepared.set(uri, dataUri);
                }
              }
              await downloadNext();
            };
            await Promise.all(Array.from({ length: Math.min(4, pendingSources.length) }, downloadNext));
            const origins: AssetOrigins = { items: {} };
            for (const item of allItems)
              origins.items[item.id] = {
                processedAsset: item.processedAsset.startsWith('data:') ? '' : item.processedAsset,
                thumbnail: item.thumbnail.startsWith('data:') ? '' : item.thumbnail,
              };
            const localize = (item: WardrobeItem): WardrobeItem => ({
              ...item,
              processedAsset: prepared.get(item.processedAsset) ?? item.processedAsset,
              thumbnail: prepared.get(item.thumbnail) ?? '',
            });
            snapshot.items = snapshot.items?.map(localize);
            snapshot.wishlist = snapshot.wishlist?.map(localize);
            if (snapshot.avatar) {
              origins.avatar = snapshot.avatar.assetUrl.startsWith('data:') ? '' : snapshot.avatar.assetUrl;
              snapshot.avatar = {
                ...snapshot.avatar,
                assetUrl: prepared.get(snapshot.avatar.assetUrl) ?? snapshot.avatar.assetUrl,
              };
            }
            snapshot.assetOrigins = origins;
            if (isCurrent()) {
              appliedSnapshot = sequence;
              ingest(snapshot);
            }
          };
          try {
            await load();
          } catch (error) {
            if (isCurrent()) throw error;
          }
        };
        const mutate = async <T>(path: string, method: string, payload?: unknown): Promise<T> => {
          if (get().needsSync) throw new ApiError(SYNC_REQUIRED, 0);
          const epoch = sessionEpoch;
          const result = await requireClient().request<T>(path, method, payload);
          if (epoch !== sessionEpoch) return result;
          // Invalidate snapshots started before this accepted write. Persist the
          // marker so a reload cannot turn a failed refresh into a duplicate write.
          mutationRevision++;
          set({ needsSync: true });
          try {
            await fetchState();
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) throw error;
            throw new ApiError(SYNC_REQUIRED, 0);
          }
          if (epoch === sessionEpoch && get().needsSync) throw new ApiError(SYNC_REQUIRED, 0);
          return result;
        };
        const debit = (
          amount: number,
          reason: 'AVATAR_GENERATION' | 'GARMENT_PROCESSING' | 'WISHLIST_PROCESSING',
          itemId: string,
          jobId: string,
        ) => {
          if (get().credits < amount)
            throw new Error(
              'Hazırlama için yeterli AI Credits yok. Hazır parçaları ücretsiz kullanabilirsin.',
            );
          set((state) => ({
            credits: state.credits - amount,
            creditTransactions: [
              ...state.creditTransactions,
              {
                id: uuid(),
                userId: owner(),
                amount: -amount,
                reason,
                itemId,
                processingJobId: jobId,
                createdAt: stamp(),
              },
            ],
          }));
        };
        const newJob = (itemId: string, type: LocalJob['type'], index = 0): LocalJob => ({
          id: uuid(),
          userId: owner(),
          itemId,
          type,
          status: 'QUEUED',
          progress: 0,
          createdAt: stamp(),
          updatedAt: stamp(),
          attempts: 1,
          startedAt: new Date(clock() + 750 + index * 100).toISOString(),
          readyAt: new Date(clock() + 3400 + index * 280).toISOString(),
        });
        const requireOutfit = (id: string) => {
          const outfit = get().outfits.find((value) => value.id === id);
          if (!outfit) throw new Error('Kombin bulunamadı.');
          return outfit;
        };
        const requireItem = (id: string) => {
          const item = get().items.find((value) => value.id === id);
          if (!item) throw new Error('Parça bulunamadı.');
          return item;
        };
        const requireTrip = (id: string) => {
          const trip = get().trips.find((value) => value.id === id);
          if (!trip) throw new Error('Seyahat bulunamadı.');
          return trip;
        };
        const persistTrip = async (trip: AppTrip) => {
          const validPacking = uniquePackingIds(trip, get().outfits, get().items);
          const next = {
            ...trip,
            outfitIds: [...new Set(trip.outfits.map((entry) => entry.outfitId))],
            packedItemIds: trip.packedItemIds.filter((id) => validPacking.includes(id)),
          };
          if (get().mode === 'api') await mutate(`/trips/${trip.id}`, 'PATCH', { outfits: next.outfits });
          else set((state) => ({ trips: state.trips.map((value) => (value.id === trip.id ? next : value)) }));
        };
        const saveCurrent = async (name?: string): Promise<string> => {
          const selection = validSelection(get().selection, get().items);
          if (!Object.values(selection).some(Boolean))
            throw new Error('Önce avatarın için en az bir hazır parça seç.');
          const title = requiredName(name ?? '', `Kombin ${get().outfits.length + 1}`);
          if (get().mode === 'api') {
            const result = await mutate<{ id: string }>('/outfits', 'POST', { ...selection, name: title });
            return result.id;
          }
          const outfit: Outfit = {
            ...selection,
            id: uuid(),
            userId: owner(),
            name: title,
            createdAt: stamp(),
            updatedAt: stamp(),
            favorite: false,
          };
          set((state) => ({ outfits: [outfit, ...state.outfits] }));
          return outfit.id;
        };
        const auth = async (kind: 'login' | 'register', email: string, password: string, name?: string) => {
          const epoch = startSession();
          await execute(async () => {
            const user = await requireClient().authenticate(kind, email.trim(), password, name?.trim());
            if (epoch !== sessionEpoch) return;
            const sameAccount = get().mode === 'api' && get().user?.id === user.id;
            if (!sameAccount) clearPreparedAssets();
            set({
              ...(sameAccount ? {} : blankData()),
              mode: 'api',
              user,
              credits: user.credits,
              sessionExpired: false,
            });
            await get().sync();
          }, true);
        };
        const uploadPayload = async (input: UploadInput) => ({
          ...(input.externalProcessingConsent ? { externalProcessingConsent: true } : {}),
          ...(input.externalProcessingConsent && input.metadataAnalysisConsent
            ? { metadataAnalysisConsent: true }
            : {}),
          ...(input.name?.trim() ? { name: input.name.trim() } : {}),
          ...(input.category ? { category: input.category } : {}),
          ...(input.uri ? { image: await requireClient().imagePayload(input.uri) } : { useMock: true }),
        });
        // Photo reads can outlive sign-out or a new sign-in. Never submit the old
        // selection with the credentials of the account that became active meanwhile.
        const photoSession = () => {
          const epoch = sessionEpoch;
          const userId = get().user?.id;
          const mode = get().mode;
          return () =>
            epoch === sessionEpoch &&
            get().user?.id === userId &&
            get().mode === mode &&
            (mode !== 'api' || !get().sessionExpired);
        };
        // Migrate older raster data URIs before the hydrated UI is shown. Only this bootstrap
        // boundary touches files; cycle, shuffle, saved outfits and rendering remain synchronous.
        const restorePersistedAssets = async () => {
          const epoch = sessionEpoch;
          const previous = get();
          const namespace = `${requireClient().baseUrl}|${owner()}`;
          let missing = false;
          const restore = async (uri: string, origin: string | undefined, fallback: string) => {
            if (!uri || (!uri.startsWith('data:') && !uri.startsWith('file:'))) return uri;
            const local = await requireClient().restorePreparedAsset(
              uri,
              `${namespace}\n${origin || fallback}`,
            );
            if (!local) missing = true;
            return local ?? '';
          };
          const items: WardrobeItem[] = [];
          for (const item of previous.items) {
            const origin = previous.assetOrigins?.items[item.id];
            items.push({
              ...item,
              processedAsset: await restore(
                item.processedAsset,
                origin?.processedAsset,
                `item:${item.id}:processedAsset`,
              ),
              thumbnail: await restore(item.thumbnail, origin?.thumbnail, `item:${item.id}:thumbnail`),
            });
          }
          const assetUrl = previous.avatar
            ? await restore(previous.avatar.assetUrl, previous.assetOrigins?.avatar, 'avatar')
            : '';
          if (epoch !== sessionEpoch) return;
          set({
            items,
            selection: validSelection(previous.selection, items),
            // A missing local copy does not undo completed server preparation.
            avatar: previous.avatar ? { ...previous.avatar, assetUrl } : null,
            ...(missing
              ? {
                  error:
                    'Bazı yerel görseller bulunamadı. Sunucuyla senkronizasyon onları yeniden indirecek.',
                }
              : {}),
          });
        };
        return {
          ...blankData(),
          hydrated: false,
          busy: false,
          error: null,
          apiOnline: false,
          syncing: false,
          sessionExpired: false,
          clearError: () => set({ error: null }),
          finishHydration() {
            const epoch = sessionEpoch;
            if (get().mode === 'demo' && get().demoCatalog < DEMO_CATALOG_VERSION) {
              // Offer new bundled pieces once; later removals by the user stay removed.
              const known = new Set(get().items.map((item) => item.id));
              const added = ['top-white', 'bottom-black-jeans', 'shoes-cream-runner'];
              set({
                demoCatalog: DEMO_CATALOG_VERSION,
                items: [
                  ...get().items,
                  ...DEMO_ITEMS.filter((item) => added.includes(item.id) && !known.has(item.id)).map(
                    (item) => ({
                      ...item,
                      userId: DEMO_ID,
                    }),
                  ),
                ],
              });
            }
            if (get().mode === 'demo') get().refreshProcessing();
            if (get().mode === 'api' && client) {
              void (async () => {
                try {
                  await restorePersistedAssets();
                  if (epoch !== sessionEpoch) return;
                  const restored = await client.restore();
                  if (epoch !== sessionEpoch) return;
                  set({ hydrated: true });
                  if (restored) await get().sync();
                  else set({ sessionExpired: true, apiOnline: false, error: null });
                } catch (error) {
                  if (epoch === sessionEpoch) {
                    recordFailure(error);
                    set({ apiOnline: false });
                  }
                } finally {
                  if (epoch === sessionEpoch) set({ hydrated: true });
                }
              })();
            } else set({ hydrated: true, busy: false });
          },
          enterDemo() {
            if (get().mode === 'demo') return;
            const epoch = startSession();
            // A pending sign-in must not save credentials after the user chooses demo.
            void client?.clearSession().catch((error: unknown) => {
              if (epoch === sessionEpoch) set({ error: message(error) });
            });
            const items = DEMO_ITEMS.map((item) => ({ ...item, userId: DEMO_ID }));
            const selection = { ...EMPTY_SELECTION };
            for (const category of CATEGORIES)
              selection[CATEGORY_SELECTION_KEYS[category]] =
                items.find((item) => item.category === category)?.id ?? null;
            const outfit: Outfit = {
              ...selection,
              id: 'demo-outfit-1',
              name: 'Günlük favorim',
              userId: DEMO_ID,
              createdAt: stamp(),
              favorite: true,
            };
            set({
              ...blankData(),
              mode: 'demo',
              demoCatalog: DEMO_CATALOG_VERSION,
              user: { id: DEMO_ID, name: 'Stil tutkunu', email: 'demo@stylim.local', credits: 100 },
              avatar: { ...DEMO_AVATAR, userId: DEMO_ID },
              items,
              selection,
              outfits: [outfit],
              credits: 100,
              error: null,
              sessionExpired: false,
              creditTransactions: [
                { id: 'demo-grant', userId: DEMO_ID, amount: 100, reason: 'GRANT', createdAt: stamp() },
              ],
              lookbooks: [
                {
                  id: 'demo-lookbook',
                  userId: DEMO_ID,
                  name: 'Günlük ilham',
                  description: 'Güne başlamak için sevdiğin kombinler.',
                  coverOutfitId: outfit.id,
                  outfitIds: [outfit.id],
                  createdAt: stamp(),
                  updatedAt: stamp(),
                },
              ],
            });
          },
          selectDemoModel(id) {
            const { mode, avatar } = get();
            const model = DEMO_MODELS.find((candidate) => candidate.id === id);
            // Only a bundled example may be swapped; a personal or pending avatar stays as it is.
            if (
              mode !== 'demo' ||
              !model ||
              !avatar ||
              avatar.processingStatus !== 'READY' ||
              !DEMO_MODELS.some((candidate) => candidate.assetUrl === avatar.assetUrl)
            )
              return;
            set({ avatar: { ...avatar, assetUrl: model.assetUrl } });
          },
          login: (email, password) => auth('login', email, password),
          register: (email, password, name) => auth('register', email, password, name),
          async exportRecords() {
            return execute(async () => {
              const current = get();
              if (!current.user || !current.mode) throw new Error('Önce dolabını aç.');
              const sameSession = photoSession();
              const isCurrent = () => sameSession() && (current.mode !== 'api' || !get().sessionExpired);
              const exported =
                current.mode === 'api'
                  ? await requireClient().request<RecordsExport>('/account/export')
                  : createRecordsExport({ ...current, user: current.user }, 'demo', stamp());
              if (!isCurrent()) throw new Error('Oturum değişti; dışa aktarma iptal edildi.');
              if (
                exported.format !== 'stylim-records' ||
                exported.version !== 1 ||
                exported.account.id !== current.user.id
              )
                throw new Error('Dışa aktarma yanıtı bu hesapla uyumlu değil.');
              return { document: exported, isCurrent };
            });
          },
          async changePassword(currentPassword, newPassword) {
            if (get().busy || get().syncing) return false;
            const result = await execute(async () => {
              if (get().mode !== 'api' || !get().user)
                throw new Error('Şifreni değiştirmek için hesabına giriş yap.');
              const validationError = passwordChangeError(currentPassword, newPassword);
              if (validationError) throw new Error(validationError);
              const epoch = sessionEpoch;
              const api = requireClient();
              await api.request('/auth/password', 'POST', { currentPassword, newPassword });
              if (epoch !== sessionEpoch) return false;
              // Invalidate old snapshots and jobs before clearing tokens. Preserve the wardrobe.
              const nextEpoch = startSession();
              set({ sessionExpired: true, error: null });
              try {
                await api.clearSession();
              } catch {
                if (nextEpoch === sessionEpoch)
                  set({
                    error: 'Şifren değişti. Cihazdaki oturum kaydı temizlenemedi; yeni şifrenle giriş yap.',
                  });
              }
              return nextEpoch === sessionEpoch;
            });
            return result === true;
          },
          async reviewPreparation(target, verdict, note) {
            await execute(async () => {
              if (!['accepted', 'needs_work'].includes(verdict) || note.trim().length > 600)
                throw new Error('Değerlendirme notu en fazla 600 karakter olabilir.');
              if (target.kind !== 'avatar' && target.kind !== 'item')
                throw new Error('Geçersiz değerlendirme türü.');
              const record = target.kind === 'avatar' ? get().avatar : requireItem(target.id);
              if (!record || record.id !== target.id || record.processingStatus !== 'READY')
                throw new Error('Yalnız hazır sonuçlar değerlendirilebilir.');
              if (get().mode === 'api') {
                await mutate(`/preparation-reviews/${target.kind}/${target.id}`, 'PATCH', {
                  verdict,
                  note: note.trim(),
                });
                return;
              }
              const job = get()
                .jobs.filter((value) => value.itemId === target.id && value.status === 'READY')
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
              const qualityReview = {
                verdict,
                note: note.trim(),
                reviewedAt: stamp(),
                ...(job ? { jobId: job.id } : {}),
              };
              set((state) =>
                target.kind === 'avatar'
                  ? { avatar: state.avatar ? { ...state.avatar, qualityReview } : null }
                  : {
                      items: state.items.map((item) =>
                        item.id === target.id ? { ...item, qualityReview } : item,
                      ),
                    },
              );
            });
          },
          async readOriginalPhoto(target) {
            const { kind, id } = target;
            const current = get();
            if (current.mode !== 'api' || !current.user)
              throw new Error('Kaynak fotoğrafı görmek için hesabına giriş yap.');
            if (current.sessionExpired) throw new ApiError('Fotoğrafı görmek için yeniden giriş yap.', 401);
            const epoch = sessionEpoch;
            const userId = current.user.id;
            const findTarget = () =>
              kind === 'avatar'
                ? get().avatar?.id === id
                  ? get().avatar
                  : null
                : get().items.find((item) => item.id === id);
            const source = findTarget();
            if (!source || source.userId !== userId)
              throw new Error('Bu hesaba ait kaynak fotoğraf bulunamadı.');
            const originalPath = source.originalImage;
            if (!originalPath || !/^\/(?:api\/)?assets\/[a-zA-Z0-9_-]+$/.test(originalPath))
              throw new Error('Bu kayıt için kaynak fotoğraf bulunmuyor.');
            let photo: string;
            try {
              photo = await requireClient().requestPhotoPreview(originalPath);
            } catch (error) {
              if (
                epoch === sessionEpoch &&
                get().user?.id === userId &&
                error instanceof ApiError &&
                (error.status === 401 || error.status === 0 || error.status >= 500)
              )
                recordFailure(error);
              throw error;
            }
            const latest = findTarget();
            if (
              epoch !== sessionEpoch ||
              get().mode !== 'api' ||
              get().user?.id !== userId ||
              !latest ||
              latest.userId !== userId ||
              latest.originalImage !== originalPath
            )
              throw new Error('Fotoğraf kaydı veya oturum değişti. İncelemeyi yeniden aç.');
            return photo;
          },
          async signOut() {
            startSession();
            const wasApi = get().mode === 'api';
            clearPreparedAssets();
            set({ ...blankData(), apiOnline: false, sessionExpired: false });
            await execute(async () => {
              if (wasApi) await requireClient().logout();
              else await client?.clearSession();
            });
          },
          async sync() {
            if (get().mode !== 'api' || get().sessionExpired || syncEpoch === sessionEpoch) return;
            const epoch = sessionEpoch;
            syncEpoch = epoch;
            lastPoll = clock();
            set({ syncing: true, error: null });
            try {
              await fetchState();
            } catch (error) {
              if (epoch === sessionEpoch) {
                recordFailure(error);
                set({ apiOnline: false });
              }
            } finally {
              if (syncEpoch === epoch) syncEpoch = null;
              if (epoch === sessionEpoch) set({ syncing: false });
            }
          },
          async seedAccount() {
            await execute(async () => {
              if (get().mode === 'api') {
                await mutate('/demo/seed', 'POST');
                get().shuffle();
              }
            });
          },
          async completeOnboarding(uri, externalProcessingConsent) {
            if (get().busy) return;
            await execute(async () => {
              const current = get();
              if (current.avatar?.processingStatus === 'READY') return;
              if (current.mode === 'api') {
                if (
                  current.jobs.some(
                    (job) =>
                      job.type === 'AVATAR' &&
                      job.itemId === current.avatar?.id &&
                      (job.status === 'QUEUED' || job.status === 'PROCESSING'),
                  )
                )
                  return;
                const isCurrent = photoSession();
                const payload = uri
                  ? {
                      image: await requireClient().imagePayload(uri),
                      externalProcessingConsent: externalProcessingConsent ?? false,
                    }
                  : { useMock: true };
                if (!isCurrent()) return;
                await mutate('/avatar', 'POST', payload);
                return;
              }
              if (
                get().jobs.some(
                  (job) => job.type === 'AVATAR' && (job.status === 'QUEUED' || job.status === 'PROCESSING'),
                )
              )
                return;
              const avatar = {
                ...DEMO_AVATAR,
                id: uuid(),
                userId: owner(),
                processingStatus: 'QUEUED' as const,
                originalImage: uri,
                createdAt: stamp(),
              };
              const job = newJob(avatar.id, 'AVATAR');
              debit(AVATAR_COST, 'AVATAR_GENERATION', avatar.id, job.id);
              set((state) => ({ avatar, jobs: [...state.jobs, job] }));
            });
          },
          refreshProcessing() {
            if (get().mode === 'api') {
              if (!get().hydrated || get().sessionExpired) return;
              const hasJobs = get().jobs.some(
                (job) => job.status === 'QUEUED' || job.status === 'PROCESSING',
              );
              const interval = !get().apiOnline ? 30_000 : hasJobs ? 1800 : 60_000;
              if (clock() - lastPoll > interval) {
                lastPoll = clock();
                void get().sync();
              }
              return;
            }
            const current = get();
            if (!current.jobs.some((job) => job.status === 'QUEUED' || job.status === 'PROCESSING')) return;
            let items = current.items;
            let avatar = current.avatar;
            const jobs = current.jobs.map((job) => {
              if (job.status === 'READY' || job.status === 'FAILED') return job;
              const start = Date.parse(job.startedAt);
              const end = Date.parse(job.readyAt);
              const status = clock() >= end ? 'READY' : clock() >= start ? 'PROCESSING' : 'QUEUED';
              const progress =
                status === 'READY'
                  ? 100
                  : status === 'QUEUED'
                    ? 0
                    : Math.min(
                        95,
                        Math.max(10, Math.round(((clock() - start) / Math.max(1, end - start)) * 100)),
                      );
              if (job.type === 'AVATAR' && avatar?.id === job.itemId)
                avatar = { ...avatar, processingStatus: status };
              else
                items = items.map((item) =>
                  item.id === job.itemId
                    ? status === 'READY'
                      ? readyMockItem(item)
                      : { ...item, processingStatus: status }
                    : item,
                );
              return { ...job, status, progress, updatedAt: stamp() } as LocalJob;
            });
            const pendingItem = items.find(
              (item) => item.id === current.pendingTryOnId && item.processingStatus === 'READY',
            );
            set({
              jobs,
              items,
              avatar,
              ...(pendingItem
                ? {
                    selection: {
                      ...current.selection,
                      [CATEGORY_SELECTION_KEYS[pendingItem.category]]: pendingItem.id,
                    },
                    pendingTryOnId: null,
                  }
                : {}),
            });
          },
          async importGarments(uploads) {
            if (get().busy) return false;
            const result = await execute(async () => {
              if (!uploads.length) throw new Error('En az bir fotoğraf seç.');
              if (uploads.length > 30) throw new Error('Tek seferde en fazla 30 fotoğraf ekleyebilirsin.');
              if (get().mode === 'api') {
                const isCurrent = photoSession();
                const items: Awaited<ReturnType<typeof uploadPayload>>[] = [];
                // Keep full-resolution photo reads bounded while preserving review order.
                for (let offset = 0; offset < uploads.length; offset += 2) {
                  items.push(...(await Promise.all(uploads.slice(offset, offset + 2).map(uploadPayload))));
                  if (!isCurrent()) return;
                }
                await mutate('/wardrobe/bulk', 'POST', { items });
                return isCurrent();
              }
              const seen = new Set(get().items.map(storedPreparationKey).filter(Boolean));
              const unique = uploads.filter((input) => {
                const key = keyForUri(input.uri, input.category ?? 'TOP');
                if (!key) return true;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              });
              if (unique.length * PREPARATION_COST > get().credits)
                throw new Error('Bu yükleme için yeterli AI Credits yok.');
              const items = unique.map((input, index) =>
                createMockItem(input, 'wardrobe', index, owner(), stamp()),
              );
              const jobs = items.map((item, index) => newJob(item.id, 'GARMENT', index));
              jobs.forEach((job) => debit(PREPARATION_COST, 'GARMENT_PROCESSING', job.itemId, job.id));
              set((state) => ({ items: [...items, ...state.items], jobs: [...state.jobs, ...jobs] }));
              return true;
            });
            return result === true;
          },
          async retryJob(id) {
            const job =
              get().jobs.find((value) => value.id === id) ??
              get()
                .jobs.filter((value) => value.itemId === id)
                .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
            if (!job || job.status !== 'FAILED') return;
            const retryKey = JSON.stringify([sessionEpoch, job.id]);
            if (retrying.has(retryKey)) return;
            retrying.add(retryKey);
            try {
              await execute(async () => {
                if (get().mode === 'api') {
                  await mutate(`/jobs/${job.id}/retry`, 'POST');
                  return;
                }
                const target =
                  job.type === 'AVATAR' ? get().avatar : get().items.find((item) => item.id === job.itemId);
                if (!target || target.id !== job.itemId)
                  throw new Error('Hazırlanacak parça artık mevcut değil.');
                if (
                  target.processingStatus === 'READY' ||
                  get().jobs.some(
                    (other) =>
                      other.id !== job.id && other.itemId === job.itemId && other.status !== 'FAILED',
                  )
                )
                  throw new Error('Bu parça için daha yeni bir hazırlama mevcut.');
                if (job.attempts >= 3)
                  throw new Error('Yeniden deneme sınırına ulaşıldı. Fotoğrafı yeniden ekle.');
                debit(
                  job.type === 'AVATAR' ? AVATAR_COST : PREPARATION_COST,
                  job.type === 'AVATAR'
                    ? 'AVATAR_GENERATION'
                    : job.type === 'WISHLIST'
                      ? 'WISHLIST_PROCESSING'
                      : 'GARMENT_PROCESSING',
                  job.itemId,
                  job.id,
                );
                const timing = newJob(job.itemId, job.type);
                set((state) => ({
                  jobs: state.jobs.map((value) =>
                    value.id === job.id
                      ? {
                          ...value,
                          status: 'QUEUED',
                          stage: 'QUEUED',
                          progress: 0,
                          error: undefined,
                          attempts: value.attempts + 1,
                          startedAt: timing.startedAt,
                          readyAt: timing.readyAt,
                          updatedAt: stamp(),
                        }
                      : value,
                  ),
                  items: state.items.map((item) =>
                    item.id === job.itemId
                      ? { ...item, processingStatus: 'QUEUED', processingError: undefined }
                      : item,
                  ),
                  avatar:
                    state.avatar?.id === job.itemId
                      ? { ...state.avatar, processingStatus: 'QUEUED' }
                      : state.avatar,
                }));
              });
            } finally {
              retrying.delete(retryKey);
            }
          },
          selectItem(id) {
            const item = get().items.find((value) => value.id === id);
            if (!item || item.processingStatus !== 'READY' || !item.processedAsset) {
              set({ error: 'Bu parça henüz hazır değil.' });
              return;
            }
            set((state) => ({
              selection: { ...state.selection, [CATEGORY_SELECTION_KEYS[item.category]]: item.id },
            }));
          },
          clearCategory(category) {
            set((state) => ({
              selection: { ...state.selection, [CATEGORY_SELECTION_KEYS[category]]: null },
            }));
          },
          cycle(category, direction) {
            set((state) => ({ selection: cycleItem(state.selection, state.items, category, direction) }));
          },
          shuffle() {
            set((state) => ({ selection: randomOutfit(state.items) }));
          },
          recommendWeather() {
            set({
              selection: new RuleBasedRecommendationProvider().generateRecommendation({
                wardrobeItems: get().items,
                weather: get().weather,
              }),
            });
          },
          async saveOutfit(name) {
            if (get().busy) return null;
            const isCurrent = photoSession();
            const id = await execute(() => saveCurrent(name));
            return isCurrent() ? (id ?? null) : null;
          },
          loadOutfit(id) {
            const outfit = get().outfits.find((value) => value.id === id);
            if (outfit) set({ selection: validSelection(outfit, get().items) });
            else set({ error: 'Kombin artık mevcut değil.' });
          },
          async deleteOutfit(id) {
            await execute(async () => {
              if (get().mode === 'api') {
                await mutate(`/outfits/${id}`, 'DELETE');
                return;
              }
              set((state) => {
                const outfits = state.outfits.filter((value) => value.id !== id);
                return {
                  outfits,
                  plans: state.plans.filter((plan) => plan.outfitId !== id),
                  feedback: state.feedback.filter((value) => value.outfitId !== id),
                  lookbooks: state.lookbooks.map((book) => ({
                    ...book,
                    outfitIds: book.outfitIds?.filter((value) => value !== id),
                    coverOutfitId:
                      book.coverOutfitId === id
                        ? (book.outfitIds?.find((value) => value !== id) ?? null)
                        : book.coverOutfitId,
                  })),
                  trips: state.trips.map((trip) => {
                    const next = {
                      ...trip,
                      outfits: trip.outfits.filter((entry) => entry.outfitId !== id),
                      outfitIds: trip.outfitIds?.filter((value) => value !== id),
                    };
                    return {
                      ...next,
                      packedItemIds: next.packedItemIds.filter((value) =>
                        uniquePackingIds(next, outfits, state.items).includes(value),
                      ),
                    };
                  }),
                };
              });
            });
          },
          async renameOutfit(id, name) {
            await execute(async () => {
              const title = requiredName(name);
              if (get().mode === 'api') await mutate(`/outfits/${id}`, 'PATCH', { name: title });
              else
                set((state) => ({
                  outfits: state.outfits.map((outfit) =>
                    outfit.id === id ? { ...outfit, name: title, updatedAt: stamp() } : outfit,
                  ),
                }));
            });
          },
          async toggleOutfitFavorite(id) {
            await execute(async () => {
              const outfit = requireOutfit(id);
              if (get().mode === 'api')
                await mutate(`/outfits/${id}`, 'PATCH', { favorite: !outfit.favorite });
              else
                set((state) => ({
                  outfits: state.outfits.map((value) =>
                    value.id === id ? { ...value, favorite: !value.favorite } : value,
                  ),
                }));
            });
          },
          async toggleItemFavorite(id) {
            await get().updateItem(id, { favorite: !get().items.find((value) => value.id === id)?.favorite });
          },
          async updateItem(id, patch) {
            await execute(async () => {
              const item = requireItem(id);
              const edit = {
                ...patch,
                ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
                ...(patch.colors !== undefined ? { colors: normalizeItemColors(patch.colors) } : {}),
              };
              if (edit.name !== undefined && (!edit.name || edit.name.length > 120))
                throw new Error('Parça adı 1–120 karakter arasında olmalı.');
              for (const field of ['subcategory', 'fit', 'pattern', 'length'] as const) {
                if (edit[field] === undefined) continue;
                const value = edit[field]!.trim();
                if (!value || value.length > 40)
                  throw new Error('Parça bilgisi 1–40 karakter arasında olmalı.');
                edit[field] = value;
              }
              if (
                patch.purchasePrice !== undefined &&
                (!Number.isFinite(patch.purchasePrice) || patch.purchasePrice < 0)
              )
                throw new Error('Fiyat sıfır veya daha büyük olmalı.');
              if (get().mode === 'api')
                await mutate(`/${item.source === 'wishlist' ? 'wishlist' : 'wardrobe'}/${id}`, 'PATCH', edit);
              else
                set((state) => ({
                  items: state.items.map((value) => (value.id === id ? { ...value, ...edit } : value)),
                }));
            });
          },
          async deleteItem(id) {
            await execute(async () => {
              const item = requireItem(id);
              if (get().mode === 'api') {
                await mutate(`/${item.source === 'wishlist' ? 'wishlist' : 'wardrobe'}/${id}`, 'DELETE');
                return;
              }
              set((state) => {
                const items = state.items.filter((value) => value.id !== id);
                return {
                  items,
                  selection: validSelection(state.selection, items),
                  outfits: state.outfits.map((outfit) => ({ ...outfit, ...validSelection(outfit, items) })),
                  jobs: state.jobs.filter((job) => job.itemId !== id),
                  trips: state.trips.map((trip) => ({
                    ...trip,
                    packedItemIds: trip.packedItemIds.filter((value) => value !== id),
                  })),
                };
              });
            });
          },
          async createLookbook(name, outfitIds = [], description = '') {
            await execute(async () => {
              const title = requiredName(name);
              outfitIds.forEach(requireOutfit);
              if (get().mode === 'api') {
                await mutate('/lookbooks', 'POST', { name: title, outfitIds, description });
                return;
              }
              set((state) => ({
                lookbooks: [
                  ...state.lookbooks,
                  {
                    id: uuid(),
                    userId: owner(),
                    name: title,
                    description,
                    outfitIds: [...new Set(outfitIds)],
                    coverOutfitId: outfitIds[0] ?? null,
                    createdAt: stamp(),
                    updatedAt: stamp(),
                  },
                ],
              }));
            });
          },
          async addToLookbook(bookId, outfitId) {
            await execute(async () => {
              requireOutfit(outfitId);
              const book = get().lookbooks.find((value) => value.id === bookId);
              if (!book) throw new Error('Lookbook bulunamadı.');
              const outfitIds = [...new Set([...(book.outfitIds ?? []), outfitId])];
              if (get().mode === 'api') await mutate(`/lookbooks/${bookId}`, 'PATCH', { outfitIds });
              else
                set((state) => ({
                  lookbooks: state.lookbooks.map((value) =>
                    value.id === bookId
                      ? { ...value, outfitIds, coverOutfitId: outfitIds[0] ?? null, updatedAt: stamp() }
                      : value,
                  ),
                }));
            });
          },
          async removeFromLookbook(bookId, outfitId) {
            await execute(async () => {
              const book = get().lookbooks.find((value) => value.id === bookId);
              if (!book) return;
              const outfitIds = (book.outfitIds ?? []).filter((id) => id !== outfitId);
              if (get().mode === 'api') await mutate(`/lookbooks/${bookId}`, 'PATCH', { outfitIds });
              else
                set((state) => ({
                  lookbooks: state.lookbooks.map((value) =>
                    value.id === bookId
                      ? { ...value, outfitIds, coverOutfitId: outfitIds[0] ?? null, updatedAt: stamp() }
                      : value,
                  ),
                }));
            });
          },
          async deleteLookbook(id) {
            await execute(async () => {
              if (get().mode === 'api') await mutate(`/lookbooks/${id}`, 'DELETE');
              else set((state) => ({ lookbooks: state.lookbooks.filter((book) => book.id !== id) }));
            });
          },
          async planOutfit(outfitId, date, title, notes = '') {
            await execute(async () => {
              requireOutfit(outfitId);
              if (!isDate(date)) throw new Error('Geçerli bir tarih seç (YYYY-MM-DD).');
              const name = requiredName(title, 'Günün kombini');
              if (get().mode === 'api')
                await mutate('/planner', 'POST', { outfitId, date, title: name, notes });
              else
                set((state) => ({
                  plans: [
                    ...state.plans,
                    {
                      id: uuid(),
                      userId: owner(),
                      outfitId,
                      date,
                      title: name,
                      notes,
                      eventType: 'OTHER',
                      createdAt: stamp(),
                      updatedAt: stamp(),
                    },
                  ],
                }));
            });
          },
          async deletePlan(id) {
            await execute(async () => {
              if (get().mode === 'api') await mutate(`/planner/${id}`, 'DELETE');
              else set((state) => ({ plans: state.plans.filter((plan) => plan.id !== id) }));
            });
          },
          async createTrip(name, destination, startDate, endDate) {
            return (
              (await execute(async () => {
                const title = requiredName(name);
                const place = requiredName(destination);
                if (!isDate(startDate) || !isDate(endDate) || endDate < startDate)
                  throw new Error('Seyahat başlangıç ve bitiş tarihlerini kontrol et.');
                if ((Date.parse(endDate) - Date.parse(startDate)) / 86400000 > 90)
                  throw new Error('Bir seyahat en fazla 90 gün olabilir.');
                if (get().mode === 'api') {
                  const trip = await mutate<{ id: string }>('/trips', 'POST', {
                    name: title,
                    destination: place,
                    startDate,
                    endDate,
                  });
                  return trip.id;
                }
                const trip: AppTrip = {
                  id: uuid(),
                  userId: owner(),
                  name: title,
                  destination: place,
                  startDate,
                  endDate,
                  createdAt: stamp(),
                  outfits: [],
                  packedItemIds: [],
                  outfitIds: [],
                };
                set((state) => ({ trips: [...state.trips, trip] }));
                return trip.id;
              })) ?? null
            );
          },
          async assignTripOutfit(tripId, date, outfitId) {
            await execute(async () => {
              requireOutfit(outfitId);
              const trip = requireTrip(tripId);
              if (!isDate(date) || date < trip.startDate.slice(0, 10) || date > trip.endDate.slice(0, 10))
                throw new Error('Kombin günü seyahat tarihleri içinde olmalı.');
              await persistTrip({
                ...trip,
                outfits: [
                  ...trip.outfits.filter((entry) => entry.date.slice(0, 10) !== date),
                  { date, outfitId },
                ],
              });
            });
          },
          async removeTripOutfit(tripId, date) {
            await execute(async () => {
              const trip = requireTrip(tripId);
              await persistTrip({
                ...trip,
                outfits: trip.outfits.filter((entry) => entry.date.slice(0, 10) !== date),
              });
            });
          },
          async deleteTrip(id) {
            await execute(async () => {
              if (get().mode === 'api') await mutate(`/trips/${id}`, 'DELETE');
              else set((state) => ({ trips: state.trips.filter((trip) => trip.id !== id) }));
            });
          },
          async togglePacked(tripId, itemId) {
            await execute(async () => {
              const trip = requireTrip(tripId);
              if (!uniquePackingIds(trip, get().outfits, get().items).includes(itemId))
                throw new Error('Bu parça seyahatin kombinlerinde bulunmuyor.');
              const packed = !trip.packedItemIds.includes(itemId);
              if (get().mode === 'api')
                await mutate(`/trips/${tripId}/packing/${itemId}`, 'PATCH', { packed });
              else
                set((state) => ({
                  trips: state.trips.map((value) =>
                    value.id === tripId
                      ? {
                          ...value,
                          packedItemIds: packed
                            ? [...value.packedItemIds, itemId]
                            : value.packedItemIds.filter((id) => id !== itemId),
                        }
                      : value,
                  ),
                }));
            });
          },
          async addWishlist(input: WishlistInput) {
            if (get().busy) return null;
            return (
              (await execute(async () => {
                if (input.sourceUrl && !/^https?:\/\//i.test(input.sourceUrl))
                  throw new Error('Ürün bağlantısı http:// veya https:// ile başlamalı.');
                if (input.price !== undefined && (!Number.isFinite(input.price) || input.price < 0))
                  throw new Error('Geçerli bir fiyat gir.');
                if (get().mode === 'api') {
                  const isCurrent = photoSession();
                  const payload = await uploadPayload(input);
                  if (!isCurrent()) return;
                  const item = await mutate<{ id: string }>('/wishlist', 'POST', {
                    ...payload,
                    sourceUrl: input.sourceUrl,
                    brand: input.brand,
                    price: input.price,
                  });
                  return isCurrent() ? item.id : null;
                }
                const key = keyForUri(input.uri, input.category ?? 'TOP');
                const existing = key
                  ? get().items.find((item) => storedPreparationKey(item) === key)
                  : undefined;
                if (existing) return existing.id;
                const item = {
                  ...createMockItem(
                    input,
                    'wishlist',
                    get().items.filter((value) => value.source === 'wishlist').length,
                    owner(),
                    stamp(),
                  ),
                  sourceUrl: input.sourceUrl,
                  brand: input.brand,
                  price: input.price,
                  processingStatus: 'UPLOADING' as const,
                };
                set((state) => ({ items: [item, ...state.items] }));
                return item.id;
              })) ?? null
            );
          },
          async tryWishlist(id) {
            if (get().busy) return;
            const epoch = sessionEpoch;
            await execute(async () => {
              const item = requireItem(id);
              if (item.processingStatus === 'READY') {
                set({ pendingTryOnId: null });
                get().selectItem(id);
                return;
              }
              set({ pendingTryOnId: id });
              if (
                get().jobs.some(
                  (job) => job.itemId === id && (job.status === 'QUEUED' || job.status === 'PROCESSING'),
                )
              )
                return;
              const oldJob = get()
                .jobs.filter((job) => job.itemId === id && job.status === 'FAILED')
                .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
              if (oldJob) {
                await get().retryJob(oldJob.id);
                return;
              }
              if (get().mode === 'api') {
                await mutate(`/wishlist/${id}/try-on`, 'POST');
                return;
              }
              const job = newJob(id, 'WISHLIST');
              debit(PREPARATION_COST, 'WISHLIST_PROCESSING', id, job.id);
              set((state) => ({
                items: state.items.map((value) =>
                  value.id === id ? { ...value, processingStatus: 'QUEUED' } : value,
                ),
                jobs: [...state.jobs, job],
              }));
            });
            if (epoch === sessionEpoch && get().pendingTryOnId === id && get().error)
              set({ pendingTryOnId: null });
          },
          async moveToWardrobe(id) {
            await execute(async () => {
              const item = requireItem(id);
              if (item.source === 'wardrobe') return;
              if (item.processingStatus !== 'READY')
                throw new Error('Dolabına taşımadan önce parçayı denemeye hazırla.');
              if (get().mode === 'api') {
                await mutate(`/wishlist/${id}/move-to-wardrobe`, 'POST');
                return;
              }
              set((state) => ({
                items: state.items.map((value) =>
                  value.id === id ? { ...value, source: 'wardrobe' } : value,
                ),
              }));
            });
          },
          async markWorn(outfitId) {
            if (get().busy) return false;
            const isCurrent = photoSession();
            const result = await execute(async () => {
              const existing = get().outfits.find(
                (o) => JSON.stringify(selectionOf(o)) === JSON.stringify(get().selection),
              );
              const id =
                outfitId ??
                existing?.id ??
                (await saveCurrent(`Giydim · ${new Date(clock()).toLocaleDateString('tr-TR')}`));
              if (!isCurrent()) return false;
              const outfit = requireOutfit(id);
              const currentTime = new Date(clock());
              const wornAt = currentTime.toISOString();
              const utcOffsetMinutes = -currentTime.getTimezoneOffset();
              const wornOn = calendarDateAt(currentTime, utcOffsetMinutes);
              if (
                get().wearLogs.some(
                  (log) => log.outfitId === id && wearCalendarDate(log, utcOffsetMinutes) === wornOn,
                )
              )
                return true;
              if (get().mode === 'api')
                await mutate('/wear-logs', 'POST', { outfitId: id, wornAt, utcOffsetMinutes });
              else
                set((state) => ({
                  wearLogs: [
                    ...state.wearLogs,
                    {
                      id: uuid(),
                      userId: owner(),
                      outfitId: id,
                      wornAt,
                      wornOn,
                      selection: selectionOf(outfit),
                    },
                  ],
                }));
              return isCurrent();
            });
            return result === true;
          },
          async feedbackOutfit(type, outfitId) {
            await execute(async () => {
              const id = outfitId ?? (await saveCurrent());
              requireOutfit(id);
              if (get().mode === 'api') {
                await mutate(`/outfits/${id}/feedback`, 'POST', { type });
                return;
              }
              set((state) => ({
                feedback: [
                  ...state.feedback.filter((value) => !(value.outfitId === id && value.type === type)),
                  { id: uuid(), userId: owner(), outfitId: id, type, createdAt: stamp() },
                ],
                outfits:
                  type === 'FAVORITE'
                    ? state.outfits.map((outfit) =>
                        outfit.id === id ? { ...outfit, favorite: true } : outfit,
                      )
                    : state.outfits,
              }));
            });
          },
        };
      },
      {
        name: storageName,
        version: 1,
        storage: createJSONStorage(() => storage),
        partialize: (state) =>
          Object.fromEntries(
            Object.entries(state).filter(
              ([key, value]) =>
                typeof value !== 'function' &&
                !['busy', 'hydrated', 'error', 'apiOnline', 'syncing', 'sessionExpired'].includes(key),
            ),
          ) as AppData,
        onRehydrateStorage: (original) => (state) => {
          (state ?? original).finishHydration();
        },
      },
    ),
  );
}
