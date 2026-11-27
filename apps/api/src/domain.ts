import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  DEMO_ITEMS,
  DEMO_AVATAR,
  baseAvatarSvg,
  garmentSvg,
  thumbnailSvg,
  MockWeatherProvider,
  RandomRecommendationProvider,
  RuleBasedRecommendationProvider,
  MockCompatibilityProvider,
  calendarDateAt,
  wearCalendarDate,
} from '@stylim/shared';
import {
  Avatar,
  Category,
  Database,
  Item,
  Outfit,
  Selection,
  Trip,
  now,
  publicUser,
  selectionCategories,
  selectionKeys,
  zIndexes,
} from './models';
import { Repository } from './repository';
import { StorageProvider, storeAsset, validateImage } from './storage';
import { withAssetTransaction } from './asset-transaction';
import { createRecordsExport } from '@stylim/shared';
import { enqueue } from './jobs';
import * as v from './validation';
import { MockAIProvider, type ProviderCapabilities } from './providers';
import type { ProcessingConsent } from './models';
const owned = <T extends { id: string; userId: string }>(list: T[], userId: string, id: string): T => {
  const found = list.find((i) => i.id === id && i.userId === userId);
  if (!found) throw new NotFoundException('Resource not found');
  return found;
};
const name = z.string().trim().min(1).max(120);

const blankItem = (
  userId: string,
  source: Item['source'],
  input: { name?: string; category?: Category },
  unknownMetadata = false,
): Item => {
  const category = input.category ?? 'TOP';
  return {
    id: randomUUID(),
    userId,
    name:
      input.name ??
      { TOP: 'Yeni üst', BOTTOM: 'Yeni alt', SHOES: 'Yeni ayakkabı', GLASSES: 'Yeni gözlük' }[category],
    category,
    // Image preparation does not classify fabric details; only the demo has known defaults.
    subcategory: unknownMetadata
      ? 'unknown'
      : { TOP: 'TSHIRT', BOTTOM: 'PANTS', SHOES: 'SNEAKERS', GLASSES: 'SUNGLASSES' }[category],
    colors: unknownMetadata ? [] : ['#425c4b'],
    pattern: unknownMetadata ? 'unknown' : 'solid',
    fit: unknownMetadata ? 'unknown' : 'regular',
    length: unknownMetadata ? 'unknown' : 'regular',
    processingStatus: 'QUEUED',
    zIndex: zIndexes[category],
    processedAsset: '',
    thumbnail: '',
    source,
    warmthLevel: 2,
    waterproof: false,
    seasonTags: ['spring', 'summer'],
    createdAt: now(),
    favorite: false,
  };
};
export class DomainService {
  constructor(
    private readonly repo: Repository,
    private readonly storage: StorageProvider,
    private readonly capabilities: ProviderCapabilities = new MockAIProvider().capabilities,
  ) {}
  private requirePhoto(image: unknown, consent?: boolean) {
    if (this.capabilities.requiresPhoto && !image)
      throw new BadRequestException('Gerçek AI hazırlama için fotoğraf gerekli.');
    if (this.capabilities.externalProcessing && !consent)
      throw new BadRequestException('Fotoğrafın OpenAI tarafından işlenmesine onay gerekli.');
  }
  private consentRecord(accepted?: boolean, metadata?: boolean): ProcessingConsent | undefined {
    return accepted && this.capabilities.externalProcessing && this.capabilities.aiProvider === 'openai'
      ? {
          provider: 'openai',
          policyVersion: '2026-09',
          grantedAt: now(),
          ...(metadata && this.capabilities.garmentMetadata ? { metadataAnalysis: true } : {}),
        }
      : undefined;
  }
  reviewPreparation(userId: string, kind: string, id: string, body: unknown) {
    if (kind !== 'avatar' && kind !== 'item') throw new BadRequestException('Geçersiz değerlendirme türü.');
    const input = v.parse(
      z
        .object({ verdict: z.enum(['accepted', 'needs_work']), note: z.string().trim().max(600).default('') })
        .strict(),
      body,
    );
    return this.repo.transact((s) => {
      const target =
        kind === 'avatar'
          ? owned(s.avatars, userId, id)
          : owned(
              [...s.items, ...s.wishlist].filter((item) => !item.deletedAt),
              userId,
              id,
            );
      if (target.processingStatus !== 'READY')
        throw new ConflictException('Yalnız hazır sonuçlar değerlendirilebilir.');
      const job = s.jobs
        .filter((j) => j.userId === userId && j.targetId === id && j.status === 'READY' && !j.supersededBy)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      target.qualityReview = { ...input, reviewedAt: now(), ...(job ? { jobId: job.id } : {}) };
      return target.qualityReview;
    });
  }
  state(userId: string) {
    return this.repo.read((s) => {
      const user = s.users.find((u) => u.id === userId);
      if (!user) throw new NotFoundException();
      return {
        user: publicUser(user),
        avatar: s.avatars.find((a) => a.userId === userId) ?? null,
        items: s.items.filter((i) => i.userId === userId && !i.deletedAt),
        outfits: s.outfits.filter((i) => i.userId === userId),
        lookbooks: s.lookbooks.filter((i) => i.userId === userId),
        plans: s.plans.filter((i) => i.userId === userId),
        trips: s.trips
          .filter((i) => i.userId === userId)
          .map((t) => ({
            ...t,
            outfitIds: t.outfits.map((o) => o.outfitId),
            packedItemIds: t.packingItems.filter((p) => p.packed).map((p) => p.wardrobeItemId),
          })),
        wishlist: s.wishlist.filter((i) => i.userId === userId && !i.deletedAt),
        wearLogs: s.wearLogs
          .filter((i) => i.userId === userId)
          .map((log) => ({ ...log, selection: this.selectionForLog(s, log.itemIds) })),
        jobs: s.jobs
          .filter((i) => i.userId === userId && !i.supersededBy)
          .map((j) => ({
            ...j,
            itemId: j.targetId,
            progress: j.status === 'READY' ? 100 : j.status === 'PROCESSING' ? 45 : 0,
            error: j.error ?? undefined,
          })),
        credits: user.credits,
        creditTransactions: s.credits.filter((i) => i.userId === userId),
        feedback: s.feedback.filter((i) => i.userId === userId),
      };
    });
  }
  exportRecords(userId: string) {
    return this.repo.read((state) => {
      const user = state.users.find((value) => value.id === userId);
      if (!user) throw new NotFoundException();
      return createRecordsExport(
        {
          user,
          avatar: state.avatars.find((value) => value.userId === userId) ?? null,
          items: [...state.items, ...state.wishlist],
          outfits: state.outfits,
          lookbooks: state.lookbooks,
          plans: state.plans,
          trips: state.trips,
          wearLogs: state.wearLogs,
          feedback: state.feedback,
          credits: user.credits,
          creditTransactions: state.credits,
        },
        'account',
        now(),
      );
    });
  }
  private selectionForLog(s: Database, ids: string[]): Selection {
    const selection: Selection = { topId: null, bottomId: null, shoesId: null, glassesId: null };
    for (const key of selectionKeys) {
      selection[key] =
        [...s.items, ...s.wishlist].find((i) => ids.includes(i.id) && i.category === selectionCategories[key])
          ?.id ?? null;
    }
    return selection;
  }
  async seed(userId: string) {
    if (this.capabilities.externalProcessing)
      throw new ConflictException(
        'Kişisel fotoğraf hazırlığı açıkken örnek koleksiyon eklenemez. Avatarını kendi fotoğrafınla oluştur.',
      );
    return withAssetTransaction(this.repo, this.storage, async (s, storage) => {
      if (s.items.some((i) => i.userId === userId) || s.avatars.some((a) => a.userId === userId))
        throw new ConflictException('Demo can only seed an empty account');
      const assetUrl = await storeAsset(storage, s, userId, Buffer.from(baseAvatarSvg()), 'image/svg+xml');
      s.avatars.push({
        ...DEMO_AVATAR,
        id: randomUUID(),
        userId,
        assetUrl,
        processingStatus: 'READY',
        createdAt: now(),
      });
      for (const demo of DEMO_ITEMS) {
        const item: Item = {
          ...demo,
          id: randomUUID(),
          userId,
          favorite: demo.favorite ?? false,
          createdAt: now(),
        };
        item.processedAsset = await storeAsset(
          storage,
          s,
          userId,
          Buffer.from(garmentSvg(item)),
          'image/svg+xml',
        );
        item.thumbnail = await storeAsset(
          storage,
          s,
          userId,
          Buffer.from(thumbnailSvg(item)),
          'image/svg+xml',
        );
        s.items.push(item);
      }
      return { ok: true, itemCount: DEMO_ITEMS.length };
    });
  }
  async avatar(userId: string, body: unknown) {
    const input = v.parse(
      z
        .object({
          image: v.image.optional(),
          useMock: z.boolean().optional(),
          externalProcessingConsent: z.boolean().optional(),
          metadataAnalysisConsent: z.boolean().optional(),
        })
        .strict()
        .refine((value) => value.image || value.useMock, 'image or useMock is required'),
      body,
    );
    this.requirePhoto(input.image, input.externalProcessingConsent);
    const bytes = input.image ? await validateImage(input.image) : undefined;
    return withAssetTransaction(this.repo, this.storage, async (s, storage) => {
      const existing = s.avatars.find((a) => a.userId === userId);
      if (existing && existing.processingStatus !== 'FAILED')
        return {
          avatar: existing,
          job: s.jobs.find((j) => j.targetId === existing.id && !j.supersededBy) ?? null,
        };
      if (existing) {
        existing.processingConsent = this.consentRecord(input.externalProcessingConsent);
        existing.processingStatus = 'QUEUED';
        const job = enqueue(s, userId, 'AVATAR', existing.id, this.capabilities.aiProvider);
        existing.originalImage = bytes ? await storeAsset(storage, s, userId, bytes, 'image/png') : undefined;
        return { avatar: existing, job };
      }
      const avatar: Avatar = {
        id: randomUUID(),
        userId,
        assetUrl: '',
        processingConsent: this.consentRecord(input.externalProcessingConsent),
        width: 1024 as const,
        height: 1536 as const,
        processingStatus: 'QUEUED' as const,
        createdAt: now(),
      };
      s.avatars.push(avatar);
      const job = enqueue(s, userId, 'AVATAR', avatar.id, this.capabilities.aiProvider);
      if (bytes) avatar.originalImage = await storeAsset(storage, s, userId, bytes, 'image/png');
      return { avatar, job };
    });
  }
  async bulk(userId: string, body: unknown) {
    const input = v.parse(z.object({ items: z.array(v.upload).min(1).max(30) }).strict(), body);
    for (const item of input.items) this.requirePhoto(item.image, item.externalProcessingConsent);
    const prepared: { input: (typeof input.items)[number]; bytes: Buffer | undefined }[] = [];
    // A 30-photo batch must not start 30 full-resolution decoders at the same time.
    // Validate the entire batch before reserving credits or writing any domain records.
    for (let offset = 0; offset < input.items.length; offset += 2)
      prepared.push(
        ...(await Promise.all(
          input.items.slice(offset, offset + 2).map(async (item) => ({
            input: item,
            bytes: item.image ? await validateImage(item.image) : undefined,
          })),
        )),
      );
    return withAssetTransaction(this.repo, this.storage, async (s, storage) => {
      const avatar = s.avatars.find((a) => a.userId === userId && a.processingStatus === 'READY');
      if (!avatar) throw new ConflictException('Create a ready avatar before adding clothes');
      const items: Item[] = [];
      const jobs = [];
      const sourcePhotos: { item: Item; bytes: Buffer }[] = [];
      for (const { input: itemInput, bytes } of prepared) {
        const fingerprint = bytes
          ? createHash('sha256')
              .update(bytes)
              .update(avatar.id)
              .update(itemInput.category ?? 'TOP')
              .digest('hex')
          : undefined;
        const existing = fingerprint
          ? s.items.find((i) => i.userId === userId && i.assetFingerprint === fingerprint && !i.deletedAt)
          : undefined;
        if (existing) {
          items.push(existing);
          if (existing.processingStatus === 'FAILED') {
            existing.processingConsent = this.consentRecord(
              itemInput.externalProcessingConsent,
              itemInput.metadataAnalysisConsent,
            );
            existing.processingStatus = 'QUEUED';
            jobs.push(enqueue(s, userId, 'WARDROBE', existing.id, this.capabilities.aiProvider));
            sourcePhotos.push({ item: existing, bytes: bytes! });
            continue;
          }
          const job = s.jobs.find((j) => j.targetId === existing.id && !j.supersededBy);
          if (job) jobs.push(job);
          continue;
        }
        const item = blankItem(userId, 'wardrobe', itemInput, this.capabilities.externalProcessing);
        item.assetFingerprint = fingerprint;
        item.processingConsent = this.consentRecord(
          itemInput.externalProcessingConsent,
          itemInput.metadataAnalysisConsent,
        );
        s.items.push(item);
        items.push(item);
        jobs.push(enqueue(s, userId, 'WARDROBE', item.id, this.capabilities.aiProvider));
        if (bytes) sourcePhotos.push({ item, bytes });
      }
      // Reserve the complete batch in the transaction draft before writing any source.
      // A credit rejection rolls back metadata and must leave no unreferenced photo files.
      for (const photo of sourcePhotos)
        photo.item.originalImage = await storeAsset(storage, s, userId, photo.bytes, 'image/png');
      return { items, jobs };
    });
  }
  patchItem(userId: string, id: string, body: unknown, wishlist = false) {
    const input = v.parse(v.itemPatch, body);
    return this.repo.transact((s) => {
      const item = owned(
        (wishlist ? s.wishlist : s.items).filter((i) => !i.deletedAt),
        userId,
        id,
      );
      if (input.category && input.category !== item.category && item.processingStatus !== 'UPLOADING')
        throw new ConflictException('Prepared category is fixed; upload a new item to change geometry');
      Object.assign(item, input);
      item.zIndex = zIndexes[item.category];
      return item;
    });
  }
  deleteItem(userId: string, id: string, wishlist = false) {
    return this.repo.transact((s) => {
      const item = owned(wishlist ? s.wishlist : s.items, userId, id);
      item.deletedAt = now();
      for (const outfit of s.outfits.filter((o) => o.userId === userId))
        for (const key of selectionKeys) if (outfit[key] === id) outfit[key] = null;
      for (const trip of s.trips.filter((t) => t.userId === userId)) this.rebuildPacking(s, trip);
      return { ok: true };
    });
  }
  private validateSelection(s: Database, userId: string, selection: Selection): void {
    for (const key of selectionKeys) {
      const id = selection[key];
      if (id) {
        const item = owned(
          [...s.items, ...s.wishlist].filter((i) => !i.deletedAt),
          userId,
          id,
        );
        if (
          item.processingStatus !== 'READY' ||
          item.category !== selectionCategories[key] ||
          !item.processedAsset
        )
          throw new BadRequestException(`Invalid ${key} selection`);
      }
    }
  }
  createOutfit(userId: string, body: unknown) {
    const input = v.parse(v.selection.extend({ name }).strict(), body);
    return this.repo.transact((s) => {
      this.validateSelection(s, userId, input);
      const outfit: Outfit = {
        ...input,
        id: randomUUID(),
        userId,
        favorite: false,
        createdAt: now(),
        updatedAt: now(),
      };
      s.outfits.push(outfit);
      return outfit;
    });
  }
  patchOutfit(userId: string, id: string, body: unknown) {
    const input = v.parse(
      z.object({ name: name.optional(), favorite: z.boolean().optional() }).strict(),
      body,
    );
    return this.repo.transact((s) => {
      const outfit = owned(s.outfits, userId, id);
      Object.assign(outfit, input, { updatedAt: now() });
      return outfit;
    });
  }
  deleteOutfit(userId: string, id: string) {
    return this.repo.transact((s) => {
      owned(s.outfits, userId, id);
      s.outfits = s.outfits.filter((o) => o.id !== id);
      s.plans = s.plans.filter((p) => p.outfitId !== id);
      s.feedback = s.feedback.filter((f) => f.outfitId !== id);
      // Wear logs are historical snapshots and survive deletion of a saved outfit.
      for (const l of s.lookbooks) {
        l.outfitIds = l.outfitIds.filter((o) => o !== id);
        if (l.coverOutfitId === id) l.coverOutfitId = l.outfitIds[0] ?? null;
      }
      for (const trip of s.trips) {
        trip.outfits = trip.outfits.filter((o) => o.outfitId !== id);
        this.rebuildPacking(s, trip);
      }
      return { ok: true };
    });
  }
  feedback(userId: string, id: string, body: unknown) {
    const input = v.parse(z.object({ type: z.enum(['LIKE', 'DISLIKE', 'FAVORITE']) }).strict(), body);
    return this.repo.transact((s) => {
      const outfit = owned(s.outfits, userId, id);
      s.feedback = s.feedback.filter((f) => !(f.userId === userId && f.outfitId === id));
      const feedback = { id: randomUUID(), userId, outfitId: id, type: input.type, createdAt: now() };
      s.feedback.push(feedback);
      outfit.favorite = input.type === 'FAVORITE';
      return feedback;
    });
  }
  lookbook(userId: string, body: unknown, id?: string) {
    const input = id ? v.parse(v.lookbook.partial(), body) : v.parse(v.lookbook, body);
    return this.repo.transact((s) => {
      if (input.outfitIds) for (const outfitId of input.outfitIds) owned(s.outfits, userId, outfitId);
      const outfitIds = input.outfitIds ? [...new Set(input.outfitIds)] : undefined;
      if (id) {
        const book = owned(s.lookbooks, userId, id);
        Object.assign(book, input, outfitIds ? { outfitIds, coverOutfitId: outfitIds[0] ?? null } : {}, {
          updatedAt: now(),
        });
        return book;
      }
      const book = {
        id: randomUUID(),
        userId,
        name: input.name!,
        description: input.description ?? '',
        outfitIds: outfitIds ?? [],
        coverOutfitId: outfitIds?.[0] ?? null,
        createdAt: now(),
        updatedAt: now(),
      };
      s.lookbooks.push(book);
      return book;
    });
  }
  deleteLookbook(userId: string, id: string) {
    return this.repo.transact((s) => {
      owned(s.lookbooks, userId, id);
      s.lookbooks = s.lookbooks.filter((l) => l.id !== id);
      return { ok: true };
    });
  }
  plan(userId: string, body: unknown) {
    const input = v.parse(
      z
        .object({
          outfitId: v.id,
          date: v.date,
          title: name,
          notes: z.string().max(1000).default(''),
          eventType: z.string().max(60).default('OTHER'),
        })
        .strict(),
      body,
    );
    return this.repo.transact((s) => {
      owned(s.outfits, userId, input.outfitId);
      const plan = { ...input, id: randomUUID(), userId, createdAt: now(), updatedAt: now() };
      s.plans.push(plan);
      return plan;
    });
  }
  deletePlan(userId: string, id: string) {
    return this.repo.transact((s) => {
      owned(s.plans, userId, id);
      s.plans = s.plans.filter((p) => p.id !== id);
      return { ok: true };
    });
  }
  async wishlist(userId: string, body: unknown) {
    const input = v.parse(
      z
        .object({
          name: name.optional(),
          category: v.category.optional(),
          sourceUrl: z
            .string()
            .url()
            .max(2000)
            .refine((url) => ['https:', 'http:'].includes(new URL(url).protocol))
            .optional(),
          brand: z.string().max(100).optional(),
          price: z.number().nonnegative().max(1_000_000).optional(),
          image: v.image.optional(),
          useMock: z.boolean().optional(),
          externalProcessingConsent: z.boolean().optional(),
          metadataAnalysisConsent: z.boolean().optional(),
        })
        .strict()
        .refine((value) => value.image || value.useMock, 'image or useMock is required'),
      body,
    );
    this.requirePhoto(input.image, input.externalProcessingConsent);
    const bytes = input.image ? await validateImage(input.image) : undefined;
    return withAssetTransaction(this.repo, this.storage, async (s, storage) => {
      const item = blankItem(userId, 'wishlist', input, this.capabilities.externalProcessing);
      item.processingConsent = this.consentRecord(
        input.externalProcessingConsent,
        input.metadataAnalysisConsent,
      );
      item.processingStatus = 'UPLOADING';
      item.sourceUrl = input.sourceUrl;
      item.brand = input.brand;
      item.price = input.price;
      if (bytes) item.originalImage = await storeAsset(storage, s, userId, bytes, 'image/png');
      s.wishlist.push(item);
      return item;
    });
  }
  tryWishlist(userId: string, id: string) {
    return this.repo.transact((s) => {
      const item = owned(
        s.wishlist.filter((i) => !i.deletedAt),
        userId,
        id,
      );
      if (!s.avatars.some((a) => a.userId === userId && a.processingStatus === 'READY'))
        throw new ConflictException('Avatar is not ready');
      if (item.processingStatus === 'READY') return { item, job: null, reused: true };
      if (
        this.capabilities.externalProcessing &&
        item.processingConsent?.provider !== this.capabilities.aiProvider
      )
        throw new BadRequestException(
          'Bu fotoğraf için yeni sağlayıcı izni gerekli. Fotoğrafı yeniden ekle.',
        );
      const existing = s.jobs.find((j) => j.targetId === id && j.userId === userId);
      if (existing) return { item, job: existing, reused: true };
      item.processingStatus = 'QUEUED';
      return { item, job: enqueue(s, userId, 'WISHLIST', id, this.capabilities.aiProvider), reused: false };
    });
  }
  moveWishlist(userId: string, id: string) {
    return this.repo.transact((s) => {
      const already = s.items.find((i) => i.id === id && i.userId === userId && !i.deletedAt);
      if (already) return already;
      const item = owned(
        s.wishlist.filter((i) => !i.deletedAt),
        userId,
        id,
      );
      if (item.processingStatus !== 'READY')
        throw new ConflictException('Try on and finish processing before moving to wardrobe');
      s.wishlist = s.wishlist.filter((i) => i.id !== id);
      item.source = 'wardrobe';
      s.items.push(item);
      return item;
    });
  }
  compatibility(userId: string, id: string) {
    return this.repo.read((s) => {
      const item = owned(
        s.wishlist.filter((i) => !i.deletedAt),
        userId,
        id,
      );
      const provider = new MockCompatibilityProvider();
      return {
        provider: 'mock',
        items: s.items
          .filter((i) => i.userId === userId && !i.deletedAt && i.processingStatus === 'READY')
          .map((other) => ({ wardrobeItemId: other.id, score: provider.score(item, other) })),
      };
    });
  }
  trip(userId: string, body: unknown, id?: string) {
    const input = id ? v.parse(v.trip.partial(), body) : v.parse(v.trip, body);
    return this.repo.transact((s) => {
      const existing = id ? owned(s.trips, userId, id) : undefined;
      const startDate = input.startDate ?? existing!.startDate;
      const endDate = input.endDate ?? existing!.endDate;
      if (startDate > endDate) throw new BadRequestException('Trip end must be after start');
      const outfits = input.outfits ?? existing?.outfits ?? [];
      for (const link of outfits) {
        owned(s.outfits, userId, link.outfitId);
        if (link.date < startDate || link.date > endDate)
          throw new BadRequestException('Outfit date must be within trip dates');
      }
      const deduped = [...new Map(outfits.map((o) => [`${o.date}:${o.outfitId}`, o])).values()];
      const trip: Trip = existing ?? {
        id: randomUUID(),
        userId,
        name: input.name!,
        destination: input.destination!,
        startDate,
        endDate,
        outfits: [],
        packingItems: [],
        createdAt: now(),
        updatedAt: now(),
      };
      Object.assign(trip, input, { startDate, endDate, outfits: deduped, updatedAt: now() });
      this.rebuildPacking(s, trip);
      if (!existing) s.trips.push(trip);
      return {
        ...trip,
        packedItemIds: trip.packingItems.filter((p) => p.packed).map((p) => p.wardrobeItemId),
      };
    });
  }
  private rebuildPacking(s: Database, trip: Trip): void {
    const ids = new Set<string>();
    for (const link of trip.outfits) {
      const outfit = s.outfits.find((o) => o.id === link.outfitId && o.userId === trip.userId);
      if (outfit)
        for (const key of selectionKeys) {
          const id = outfit[key];
          if (id && s.items.some((i) => i.id === id && !i.deletedAt)) ids.add(id);
        }
    }
    trip.packingItems = [...ids].map((wardrobeItemId) => ({
      wardrobeItemId,
      packed: trip.packingItems.find((p) => p.wardrobeItemId === wardrobeItemId)?.packed ?? false,
    }));
  }
  packing(userId: string, id: string, itemId: string, body: unknown) {
    const input = v.parse(z.object({ packed: z.boolean() }).strict(), body);
    return this.repo.transact((s) => {
      const trip = owned(s.trips, userId, id);
      const item = trip.packingItems.find((i) => i.wardrobeItemId === itemId);
      if (!item) throw new NotFoundException();
      item.packed = input.packed;
      return item;
    });
  }
  deleteTrip(userId: string, id: string) {
    return this.repo.transact((s) => {
      owned(s.trips, userId, id);
      s.trips = s.trips.filter((t) => t.id !== id);
      return { ok: true };
    });
  }
  wear(userId: string, body: unknown) {
    const input = v.parse(
      z
        .object({
          outfitId: v.id,
          wornAt: z.string().datetime().optional(),
          utcOffsetMinutes: z.number().int().min(-840).max(840).optional(),
        })
        .strict(),
      body,
    );
    return this.repo.transact((s) => {
      const outfit = owned(s.outfits, userId, input.outfitId);
      const wornAt = input.wornAt ?? now();
      const utcOffsetMinutes = input.utcOffsetMinutes ?? 0;
      const wornOn = calendarDateAt(wornAt, utcOffsetMinutes);
      if (Date.parse(wornAt) > Date.now() + 60000) throw new BadRequestException('Cannot log future wear');
      const existing = s.wearLogs.find(
        (w) =>
          w.userId === userId &&
          w.outfitId === input.outfitId &&
          wearCalendarDate(w, utcOffsetMinutes) === wornOn,
      );
      if (existing) return existing;
      const log = {
        id: randomUUID(),
        userId,
        outfitId: input.outfitId,
        wornAt,
        wornOn,
        itemIds: selectionKeys.flatMap((key) => (outfit[key] ? [outfit[key]!] : [])),
      };
      s.wearLogs.push(log);
      return log;
    });
  }
  analytics(userId: string) {
    return this.repo.read((s) => {
      const items = s.items.filter((i) => i.userId === userId && !i.deletedAt);
      const logs = s.wearLogs.filter((l) => l.userId === userId);
      const metrics = items.map((item) => {
        const uses = logs.filter((l) => l.itemIds.includes(item.id));
        return {
          itemId: item.id,
          name: item.name,
          totalWearCount: uses.length,
          lastWorn:
            uses
              .map((l) => l.wornAt)
              .sort()
              .at(-1) ?? null,
          outfitUsageCount: s.outfits.filter(
            (o) => o.userId === userId && selectionKeys.some((k) => o[k] === item.id),
          ).length,
          favoriteCount: s.outfits.filter(
            (o) => o.userId === userId && o.favorite && selectionKeys.some((k) => o[k] === item.id),
          ).length,
          costPerWear: item.purchasePrice && uses.length ? item.purchasePrice / uses.length : null,
        };
      });
      const month = now().slice(0, 7);
      const monthlyIds = new Set(logs.filter((l) => l.wornAt.startsWith(month)).flatMap((l) => l.itemIds));
      const colors: Record<string, number> = {};
      for (const item of items) {
        const count = metrics.find((m) => m.itemId === item.id)!.totalWearCount;
        for (const color of item.colors) colors[color] = (colors[color] ?? 0) + count;
      }
      return {
        totalItems: items.length,
        wearCount: logs.length,
        unwornPercent: items.length
          ? Math.round((metrics.filter((m) => m.totalWearCount === 0).length / items.length) * 100)
          : 0,
        uniqueItemsThisMonth: monthlyIds.size,
        mostUsedColor: Object.entries(colors).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        mostWornItem: [...metrics].sort((a, b) => b.totalWearCount - a.totalWearCount)[0] ?? null,
        items: metrics,
      };
    });
  }
  async weather() {
    return { provider: 'mock', ...(await new MockWeatherProvider().getWeather('Demo')) };
  }
  async recommend(userId: string, body: unknown) {
    const input = v.parse(
      z
        .object({
          strategy: z.enum(['random', 'weather']).default('random'),
          temperature: z.number().min(-70).max(60).optional(),
          condition: z.enum(['sun', 'cloud', 'rain', 'snow', 'wind']).optional(),
        })
        .strict(),
      body,
    );
    const items = await this.repo.read((s) => s.items.filter((i) => i.userId === userId && !i.deletedAt));
    const weather = await new MockWeatherProvider().getWeather('Demo');
    if (input.temperature !== undefined) {
      weather.temperature = input.temperature;
      weather.feelsLike = input.temperature;
    }
    if (input.condition) weather.condition = input.condition;
    const provider =
      input.strategy === 'weather'
        ? new RuleBasedRecommendationProvider()
        : new RandomRecommendationProvider();
    return {
      selection: await provider.generateRecommendation({ wardrobeItems: items, weather }),
      weather,
      aiCreditsUsed: 0,
    };
  }
  async asset(userId: string, id: string) {
    const asset = await this.repo.read((s) => owned(s.assets, userId, id));
    try {
      return { bytes: await this.storage.get(asset.key), mimeType: asset.mimeType };
    } catch {
      throw new NotFoundException('Asset file missing');
    }
  }
}
