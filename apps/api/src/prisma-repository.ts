import { PrismaClient, Prisma } from '@prisma/client';
import { Database, emptyDatabase } from './models';
import { Repository } from './repository';

const json = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
type Tx = Prisma.TransactionClient;

/** Compare the unit of work loaded inside the same PostgreSQL transaction. */
function changes<T>(before: readonly T[], after: readonly T[], key: (row: T) => string) {
  const previous = new Map(before.map((row) => [key(row), row]));
  const current = new Set(after.map(key));
  return {
    removed: before.filter((row) => !current.has(key(row))),
    changed: after.filter((row) => {
      const old = previous.get(key(row));
      return old === undefined || JSON.stringify(old) !== JSON.stringify(row);
    }),
  };
}
const byId = <T extends { id: string }>(row: T): string => row.id;

/** Incremental writes; the writer lock protects cross-resource invariants across processes. */
export class PrismaRepository implements Repository {
  private readonly client: PrismaClient;
  constructor(client?: PrismaClient) {
    this.client = client ?? new PrismaClient();
  }
  private async load(tx: Tx): Promise<Database> {
    const s = emptyDatabase();
    const data = await Promise.all([
      tx.user.findMany({ select: { data: true } }),
      tx.refreshToken.findMany({ select: { data: true } }),
      tx.avatar.findMany({ select: { data: true } }),
      tx.wardrobeItem.findMany({ select: { data: true } }),
      tx.wishlistItem.findMany({ select: { data: true } }),
      tx.outfit.findMany({ select: { data: true } }),
      tx.processingJob.findMany({ select: { data: true } }),
      tx.aiCreditTransaction.findMany({ select: { data: true } }),
      tx.lookbook.findMany({ select: { data: true } }),
      tx.plannedOutfit.findMany({ select: { data: true } }),
      tx.trip.findMany({ select: { data: true } }),
      tx.wearLog.findMany({ select: { data: true } }),
      tx.outfitFeedback.findMany({ select: { data: true } }),
      tx.privateAsset.findMany({ select: { data: true } }),
    ]);
    const keys: (keyof Database)[] = [
      'users',
      'refreshTokens',
      'avatars',
      'items',
      'wishlist',
      'outfits',
      'jobs',
      'credits',
      'lookbooks',
      'plans',
      'trips',
      'wearLogs',
      'feedback',
      'assets',
    ];
    for (let i = 0; i < keys.length; i++) Object.assign(s, { [keys[i]!]: data[i]!.map((row) => row.data) });
    return s;
  }
  private async save(tx: Tx, before: Database, after: Database): Promise<void> {
    const users = changes(before.users, after.users, byId);
    const refreshTokens = changes(before.refreshTokens, after.refreshTokens, byId);
    const avatars = changes(before.avatars, after.avatars, byId);
    const items = changes(before.items, after.items, byId);
    const wishlist = changes(before.wishlist, after.wishlist, byId);
    const outfits = changes(before.outfits, after.outfits, byId);
    const jobs = changes(before.jobs, after.jobs, byId);
    const credits = changes(before.credits, after.credits, byId);
    const lookbooks = changes(before.lookbooks, after.lookbooks, byId);
    const plans = changes(before.plans, after.plans, byId);
    const trips = changes(before.trips, after.trips, byId);
    const wearLogs = changes(before.wearLogs, after.wearLogs, byId);
    const feedback = changes(before.feedback, after.feedback, byId);
    const assets = changes(before.assets, after.assets, byId);
    const bookLinks = (s: Database) =>
      s.lookbooks.flatMap((book) =>
        book.outfitIds.map((outfitId, order) => ({ lookbookId: book.id, outfitId, order })),
      );
    const tripLinks = (s: Database) =>
      s.trips.flatMap((trip) => trip.outfits.map((outfit) => ({ tripId: trip.id, ...outfit })));
    const packingLinks = (s: Database) =>
      s.trips.flatMap((trip) => trip.packingItems.map((item) => ({ tripId: trip.id, ...item })));
    const books = changes(bookLinks(before), bookLinks(after), (row) =>
      JSON.stringify([row.lookbookId, row.outfitId]),
    );
    const links = changes(tripLinks(before), tripLinks(after), (row) =>
      JSON.stringify([row.tripId, row.outfitId, row.date]),
    );
    const packing = changes(packingLinks(before), packingLinks(after), (row) =>
      JSON.stringify([row.tripId, row.wardrobeItemId]),
    );

    // Delete only removed keys, in foreign-key dependency order.
    for (const row of books.removed)
      await tx.lookbookOutfit.deleteMany({ where: { lookbookId: row.lookbookId, outfitId: row.outfitId } });
    for (const row of links.removed) await tx.tripOutfit.deleteMany({ where: row });
    for (const row of packing.removed)
      await tx.packingItem.deleteMany({ where: { tripId: row.tripId, wardrobeItemId: row.wardrobeItemId } });
    if (feedback.removed.length)
      await tx.outfitFeedback.deleteMany({ where: { id: { in: feedback.removed.map(byId) } } });
    if (wearLogs.removed.length)
      await tx.wearLog.deleteMany({ where: { id: { in: wearLogs.removed.map(byId) } } });
    if (plans.removed.length)
      await tx.plannedOutfit.deleteMany({ where: { id: { in: plans.removed.map(byId) } } });
    if (trips.removed.length) await tx.trip.deleteMany({ where: { id: { in: trips.removed.map(byId) } } });
    if (lookbooks.removed.length)
      await tx.lookbook.deleteMany({ where: { id: { in: lookbooks.removed.map(byId) } } });
    if (outfits.removed.length)
      await tx.outfit.deleteMany({ where: { id: { in: outfits.removed.map(byId) } } });
    if (items.removed.length)
      await tx.wardrobeItem.deleteMany({ where: { id: { in: items.removed.map(byId) } } });
    if (wishlist.removed.length)
      await tx.wishlistItem.deleteMany({ where: { id: { in: wishlist.removed.map(byId) } } });
    if (avatars.removed.length)
      await tx.avatar.deleteMany({ where: { id: { in: avatars.removed.map(byId) } } });
    if (jobs.removed.length)
      await tx.processingJob.deleteMany({ where: { id: { in: jobs.removed.map(byId) } } });
    if (credits.removed.length)
      await tx.aiCreditTransaction.deleteMany({ where: { id: { in: credits.removed.map(byId) } } });
    if (refreshTokens.removed.length)
      await tx.refreshToken.deleteMany({ where: { id: { in: refreshTokens.removed.map(byId) } } });
    if (assets.removed.length)
      await tx.privateAsset.deleteMany({ where: { id: { in: assets.removed.map(byId) } } });
    if (users.removed.length) await tx.user.deleteMany({ where: { id: { in: users.removed.map(byId) } } });

    // Keep indexed scalar columns and metadata consistent. Unchanged rows are untouched.
    for (const v of users.changed) {
      const { authVersion: _, ...columns } = v;
      void _;
      const data = { ...columns, data: json(v) };
      await tx.user.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of refreshTokens.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        familyId: v.familyId,
        tokenHash: v.tokenHash,
        expiresAt: v.expiresAt,
        revokedAt: v.revokedAt,
        data: json(v),
      };
      await tx.refreshToken.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of avatars.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        assetUrl: v.assetUrl,
        processingStatus: v.processingStatus,
        data: json(v),
      };
      await tx.avatar.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of items.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        name: v.name,
        category: v.category,
        processingStatus: v.processingStatus,
        processedAsset: v.processedAsset,
        assetFingerprint: v.assetFingerprint ?? null,
        data: json(v),
      };
      await tx.wardrobeItem.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of wishlist.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        name: v.name,
        category: v.category,
        processingStatus: v.processingStatus,
        processedAsset: v.processedAsset,
        data: json(v),
      };
      await tx.wishlistItem.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of outfits.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        name: v.name,
        topId: v.topId,
        bottomId: v.bottomId,
        shoesId: v.shoesId,
        glassesId: v.glassesId,
        data: json(v),
      };
      await tx.outfit.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of jobs.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        targetId: v.targetId,
        type: v.type,
        status: v.status,
        attempts: v.attempts,
        data: json(v),
      };
      await tx.processingJob.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of credits.changed) {
      const data = { ...v, data: json(v) };
      await tx.aiCreditTransaction.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of lookbooks.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        name: v.name,
        description: v.description,
        coverOutfitId: v.coverOutfitId,
        data: json(v),
      };
      await tx.lookbook.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of plans.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        outfitId: v.outfitId,
        date: v.date,
        title: v.title,
        data: json(v),
      };
      await tx.plannedOutfit.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of trips.changed) {
      const data = {
        id: v.id,
        userId: v.userId,
        name: v.name,
        destination: v.destination,
        startDate: v.startDate,
        endDate: v.endDate,
        data: json(v),
      };
      await tx.trip.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of wearLogs.changed) {
      const data = { id: v.id, userId: v.userId, outfitId: v.outfitId, wornAt: v.wornAt, data: json(v) };
      await tx.wearLog.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of feedback.changed) {
      const data = { ...v, data: json(v) };
      await tx.outfitFeedback.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const v of assets.changed) {
      const data = { id: v.id, userId: v.userId, key: v.key, mimeType: v.mimeType, data: json(v) };
      await tx.privateAsset.upsert({ where: { id: v.id }, create: data, update: data });
    }
    for (const row of books.changed) {
      await tx.lookbookOutfit.upsert({
        where: { lookbookId_outfitId: { lookbookId: row.lookbookId, outfitId: row.outfitId } },
        create: row,
        update: { order: row.order },
      });
    }
    for (const row of links.changed)
      await tx.tripOutfit.upsert({ where: { tripId_outfitId_date: row }, create: row, update: row });
    for (const row of packing.changed) {
      await tx.packingItem.upsert({
        where: { tripId_wardrobeItemId: { tripId: row.tripId, wardrobeItemId: row.wardrobeItemId } },
        create: row,
        update: { packed: row.packed },
      });
    }
  }
  private transaction<T>(operation: (state: Database) => T | Promise<T>, write: boolean): Promise<T> {
    return this.client.$transaction(
      async (tx) => {
        // Writers load only after the preceding writer committed; reads need no writer lock.
        if (write) await tx.$executeRaw`SELECT pg_advisory_xact_lock(74198624)`;
        const state = await this.load(tx);
        const before = write ? structuredClone(state) : null;
        const result = await operation(state);
        if (before) await this.save(tx, before, state);
        return structuredClone(result);
      },
      {
        maxWait: 15000,
        timeout: 30000,
        isolationLevel: write
          ? Prisma.TransactionIsolationLevel.ReadCommitted
          : Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }
  read<T>(operation: (state: Database) => T): Promise<T> {
    return this.transaction(operation, false);
  }
  transact<T>(operation: (state: Database) => T | Promise<T>): Promise<T> {
    return this.transaction(operation, true);
  }
  async close(): Promise<void> {
    await this.client.$disconnect();
  }
}
