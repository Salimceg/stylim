import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AuthGuard, AuthService, type AuthRequest } from './auth';
import { DomainService } from './domain';
import { JobService } from './jobs';
import { createPhotoPreview } from './photo-preview';
import { parse } from './validation';
import { exportFilename } from '@stylim/shared';
const credentials = z
  .object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(8).max(72) })
  .strict();
const refresh = z.object({ refreshToken: z.string().min(20).max(200) }).strict();
const passwordChange = z
  .object({
    currentPassword: z.string().min(8).max(72),
    newPassword: z
      .string()
      .min(8)
      .max(72)
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 72,
        'Şifre UTF-8 olarak en fazla 72 bayt olabilir.',
      ),
  })
  .strict();
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @Post('register') register(@Body() body: unknown) {
    return this.auth.register(
      parse(credentials.extend({ name: z.string().trim().min(1).max(100).optional() }), body),
    );
  }
  @Post('login') login(@Body() body: unknown) {
    return this.auth.login(parse(credentials, body));
  }
  @Post('refresh') refresh(@Body() body: unknown) {
    return this.auth.refresh(parse(refresh, body).refreshToken);
  }
  @Post('logout') logout(@Body() body: unknown) {
    return this.auth.logout(parse(refresh, body).refreshToken);
  }
  @Post('password') @UseGuards(AuthGuard) password(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.auth.changePassword(req.userId, parse(passwordChange, body));
  }
  @Get('me') @UseGuards(AuthGuard) me(@Req() req: AuthRequest) {
    return this.auth.me(req.userId);
  }
}
@Controller()
@UseGuards(AuthGuard)
export class AppController {
  constructor(
    @Inject(DomainService) private readonly domain: DomainService,
    @Inject(JobService) private readonly jobs: JobService,
  ) {}
  @Get('state') state(@Req() r: AuthRequest) {
    return this.domain.state(r.userId);
  }
  @Get('account/export') async exportRecords(@Req() r: AuthRequest, @Res() res: Response) {
    const exported = await this.domain.exportRecords(r.userId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(exported.exportedAt)}"`);
    res.json(exported);
  }
  @Post('demo/seed') seed(@Req() r: AuthRequest) {
    return this.domain.seed(r.userId);
  }
  @Patch('preparation-reviews/:kind/:id') reviewPreparation(
    @Req() r: AuthRequest,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.domain.reviewPreparation(r.userId, kind, id, body);
  }
  @Post('avatar') avatar(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.avatar(r.userId, body);
  }
  @Post('wardrobe/bulk') bulk(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.bulk(r.userId, body);
  }
  @Patch('wardrobe/:id') item(@Req() r: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.domain.patchItem(r.userId, id, body);
  }
  @Delete('wardrobe/:id') deleteItem(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.deleteItem(r.userId, id);
  }
  @Post('jobs/:id/retry') retry(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.jobs.retry(r.userId, id);
  }
  @Post('outfits') outfit(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.createOutfit(r.userId, body);
  }
  @Patch('outfits/:id') patchOutfit(@Req() r: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.domain.patchOutfit(r.userId, id, body);
  }
  @Delete('outfits/:id') deleteOutfit(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.deleteOutfit(r.userId, id);
  }
  @Post('outfits/:id/feedback') feedback(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.domain.feedback(r.userId, id, body);
  }
  @Post('lookbooks') book(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.lookbook(r.userId, body);
  }
  @Patch('lookbooks/:id') patchBook(@Req() r: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.domain.lookbook(r.userId, body, id);
  }
  @Delete('lookbooks/:id') deleteBook(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.deleteLookbook(r.userId, id);
  }
  @Post('planner') plan(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.plan(r.userId, body);
  }
  @Delete('planner/:id') deletePlan(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.deletePlan(r.userId, id);
  }
  @Post('wishlist') wishlist(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.wishlist(r.userId, body);
  }
  @Patch('wishlist/:id') patchWishlist(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.domain.patchItem(r.userId, id, body, true);
  }
  @Delete('wishlist/:id') deleteWishlist(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.deleteItem(r.userId, id, true);
  }
  @Post('wishlist/:id/try-on') tryOn(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.tryWishlist(r.userId, id);
  }
  @Post('wishlist/:id/move-to-wardrobe') move(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.moveWishlist(r.userId, id);
  }
  @Get('wishlist/:id/compatibility') compatibility(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.compatibility(r.userId, id);
  }
  @Post('trips') trip(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.trip(r.userId, body);
  }
  @Patch('trips/:id') patchTrip(@Req() r: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.domain.trip(r.userId, body, id);
  }
  @Delete('trips/:id') deleteTrip(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.domain.deleteTrip(r.userId, id);
  }
  @Patch('trips/:id/packing/:itemId') pack(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return this.domain.packing(r.userId, id, itemId, body);
  }
  @Post('wear-logs') wear(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.wear(r.userId, body);
  }
  @Get('analytics') analytics(@Req() r: AuthRequest) {
    return this.domain.analytics(r.userId);
  }
  @Get('weather') weather() {
    return this.domain.weather();
  }
  @Post('recommendations') recommend(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.domain.recommend(r.userId, body);
  }
  @Get('assets/:id') async asset(@Req() r: AuthRequest, @Param('id') id: string, @Res() res: Response) {
    const asset = await this.domain.asset(r.userId, id);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.type(asset.mimeType).send(asset.bytes);
  }
  @Get('assets/:id/preview') async photoPreview(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const asset = await this.domain.asset(r.userId, id);
    const preview = await createPhotoPreview(asset.bytes, asset.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/jpeg').send(preview);
  }
}
@Controller()
export class HealthController {
  constructor(@Inject(JobService) private readonly jobs: JobService) {}
  @Get('health') health() {
    return { status: 'ok', provider: this.jobs.capabilities.aiProvider, version: '0.2.0' };
  }
  @Get('capabilities') capabilities() {
    return this.jobs.capabilities;
  }
}
