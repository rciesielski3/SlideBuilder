import { groundYOf } from '../core';
import type { Theme } from '../content/themes';
import {
  paintCeiling,
  paintLode,
  paintPlane,
  paintProps,
  paintSkyArch,
  paintSun,
  paintTower,
  paintTrackBack,
  paintTrackFront,
  type Paint,
} from './paintBackdrop';
import { HORIZONS, paintReflection } from './paintScenery';
import { cartArt } from './lookArt/cart';
import { paintArt, paintFigure } from './riderArt';
import { css, PALETTE } from './theme';
import { greyscale } from './utils/colour';
import { archFrame, CEILING, LODE, PLANES, planeTop, sunCentre } from './utils/planes';
import { deckOf } from './utils/cart';
import { riderRadius } from './utils/riderPose';
import { SHOWCASE_NODES, SHOWCASE_PIECES } from './utils/showcase';
import { propsCorner, supportOf } from './utils/stageProps';
import { textureHeightM, towerBox, towerPlacement, TOWER_REF_SCALE } from './utils/tower';
import { jointsOf, trackBox } from './utils/trackLayer';
import { showcaseView, type Size } from './utils/view';

// the card shows a miniature of a screen this wide, so the planes keep their proportions
const VIRTUAL_WIDTH = 330;
const GROUND_BAND = 22;
const REGION = { side: 6, top: 14 } as const;
const CORNER = 10;
// a locked world is its own picture without colour, half faded into the card
const MUTED_FADE = 0.5;

const roundedClip = (ctx: CanvasRenderingContext2D, { width, height }: Size, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(width, 0, width, height, r);
  ctx.arcTo(width, height, 0, height, r);
  ctx.arcTo(0, height, 0, 0, r);
  ctx.arcTo(0, 0, width, 0, r);
  ctx.closePath();
  ctx.clip();
};

const at = (ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, paint: Paint): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  paint(ctx);
  ctx.restore();
};

/** The showcase slide of a world, painted once into a world card with the same painters as the game's backdrop. */
export const paintPreview =
  (theme: Theme, size: Size, { muted, rider }: { readonly muted: boolean; readonly rider: boolean }): Paint =>
  (ctx) => {
    roundedClip(ctx, size, CORNER);
    const k = size.width / VIRTUAL_WIDTH;
    const screen = { width: VIRTUAL_WIDTH, height: size.height / k };
    // finds in the ground need a band deep enough to show them whole
    const horizon = screen.height - (theme.lode ? LODE.dropDp + LODE.heightDp : GROUND_BAND);
    ctx.save();
    ctx.scale(k, k);
    ctx.fillStyle = css(theme.sky);
    ctx.fillRect(0, 0, screen.width, screen.height);
    const { size: sunSize } = theme.sunAt;
    const sun = sunCentre(theme.sunAt, screen, horizon);
    const reflection = HORIZONS[theme.horizon].reflection;
    // as in the game, the sun shines through the haze of the clouds but behind the hills; an arch lifts it past the far ones
    const { skyArch } = theme;
    const inFrontOfSun = skyArch ? 'nearHills' : 'highClouds';
    PLANES.forEach((spec) => {
      if (spec.id === inFrontOfSun) {
        if (skyArch) {
          const { centre } = archFrame(skyArch, theme.stripes?.length ?? 0);
          at(ctx, sun.x - centre.x, sun.y + skyArch.below - centre.y, 1, paintSkyArch(theme));
        }
        if (!theme.ceiling) at(ctx, sun.x - sunSize / 2, sun.y - sunSize / 2, 1, paintSun(theme, sunSize));
      }
      if (spec.id === 'fence' && reflection) {
        const y = horizon - reflection.aboveDp - reflection.height / 2;
        at(ctx, sun.x - reflection.width / 2, y, 1, paintReflection(theme, reflection));
      }
      for (let x = 0; x < screen.width; x += spec.periodDp)
        at(ctx, x, planeTop(spec, horizon), 1, paintPlane(theme, spec));
    });
    const stage = PLANES.at(-1);
    const groundTop = stage ? planeTop(stage, horizon) + stage.heightDp : horizon;
    ctx.fillStyle = css(theme.ground);
    ctx.fillRect(0, groundTop, screen.width, screen.height - groundTop);

    if (theme.ceiling) {
      for (let x = 0; x < screen.width; x += CEILING.periodDp) {
        at(ctx, x, 0, 1, paintCeiling(theme, CEILING.periodDp, CEILING.heightDp));
      }
    }

    if (theme.lode) {
      for (let x = 0; x < screen.width; x += LODE.periodDp) {
        at(ctx, x, horizon + LODE.dropDp, 1, paintLode(theme, LODE.periodDp));
      }
    }

    const nodes = SHOWCASE_NODES;
    const [start] = nodes;
    const region = {
      x: REGION.side,
      y: REGION.top,
      width: screen.width - 2 * REGION.side,
      height: horizon - REGION.top,
    };
    const deck = deckOf(theme.cart);
    const view = showcaseView(nodes, region, horizon, deck.seat);
    if (start) {
      const groundY = groundYOf(nodes);
      const box = towerBox(textureHeightM(start.y - groundY));
      const placement = towerPlacement(start, groundY, box, view.scale, 1, Number.POSITIVE_INFINITY);
      const corner = view.toScreen(placement.corner);
      const towerScale = view.scale / TOWER_REF_SCALE;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, screen.width, corner.y + placement.cropHeight * towerScale);
      ctx.clip();
      at(ctx, corner.x, corner.y, towerScale, paintTower(theme, box));
      ctx.restore();
      const props = view.toScreen(propsCorner(nodes));
      at(ctx, props.x, props.y, towerScale, paintProps(theme));
      const track = trackBox(nodes, groundY, view.scale);
      const trackAt = view.toScreen({ x: track.left, y: track.top });
      at(ctx, trackAt.x, trackAt.y, 1, paintTrackBack(theme, nodes, supportOf(nodes), track, view.scale));
      const figure = deck.figure(start, view.scale);
      const seat = (): void => {
        if (rider && figure.kind === 'seated') paintFigure(ctx, figure.parts, view.toScreen, riderRadius(view.scale));
      };
      // a rider in a cart goes over the rail, behind the front of the cart
      if (!theme.cart) seat();
      at(
        ctx,
        trackAt.x,
        trackAt.y,
        1,
        paintTrackFront(theme, nodes, jointsOf(SHOWCASE_PIECES, nodes), track, view.scale),
      );
      if (theme.cart) {
        seat();
        if (rider && figure.cart)
          paintArt(ctx, cartArt(theme.cart), figure.cart, view.toScreen, riderRadius(view.scale));
      }
    }
    ctx.restore();
    if (!muted) return;
    // per pixel, because some Android WebViews ignore the 'saturation' blend; in device pixels, not dp
    const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    greyscale(image.data);
    ctx.putImageData(image, 0, 0);
    ctx.globalAlpha = MUTED_FADE;
    ctx.fillStyle = css(PALETTE.lockedWorld);
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.globalAlpha = 1;
  };
