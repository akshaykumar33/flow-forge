import type { GraphModel } from '@flowforge/core';
import type { Point } from '@flowforge/layout';
import type { FlowHop, FlowPlan, PlaybackState } from '@flowforge/simulator';
import { easeInOut, pathData, pointAlong } from './geometry';

/** Above this many connections in one stage, only the lines light up: no packets, no halo. */
const MAX_PACKETS = 60;
/** Part of each stage spent moving; the rest is a short rest, so stages read as steps. */
const TRAVEL = 0.8;

const SVG = 'http://www.w3.org/2000/svg';

function element(name: string, attributes: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
  return el;
}

interface Moving {
  points: Point[];
  trails: SVGElement[];
  packet: SVGElement | undefined;
}

/**
 * Draws flow playback into the diagram that is already on the canvas, underneath its edge labels.
 * It writes to the DOM directly, so a frame costs a few attribute changes and no React render.
 * The exported SVG is a separate string and is never affected.
 */
export class FlowOverlay {
  private readonly layer = element('g', { fill: 'none', 'data-testid': 'flow' });
  private readonly nodes = new Map<string, Element>();
  private readonly dotted: Set<string>;
  private readonly plain: Set<string>;
  private moving: Moving[] = [];
  private drawn = '';

  constructor(
    private readonly root: SVGSVGElement,
    model: GraphModel,
    /** The points of each connection's line, as drawn. */
    private readonly routes: ReadonlyMap<string, Point[]>,
    private readonly plan: FlowPlan,
    private readonly accent: string,
    private readonly reducedMotion: boolean,
  ) {
    root.style.setProperty('--flow', accent);
    root.querySelector('.ff-edges')?.after(this.layer);
    for (const el of root.querySelectorAll('[data-node-id]')) {
      this.nodes.set(el.getAttribute('data-node-id')!, el);
    }
    this.dotted = new Set(model.edges.filter((e) => e.stroke === 'dotted').map((e) => e.id));
    // Only a head the diagram really has is repainted, so an undirected line stays undirected.
    this.plain = new Set(
      model.edges
        .flatMap((e) => [
          e.arrowEnd === 'arrow' ? '' : `${e.id}|false`,
          e.arrowStart === 'arrow' ? '' : `${e.id}|true`,
        ])
        .filter(Boolean),
    );
  }

  draw({ stage, progress }: PlaybackState): void {
    const arrived = this.reducedMotion || progress >= TRAVEL;
    const key = `${stage}|${arrived}`;
    if (key !== this.drawn) {
      this.drawn = key;
      this.build(stage, arrived);
    }
    if (arrived || stage < 0) return;
    const t = easeInOut(progress / TRAVEL);
    for (const { points, trails, packet } of this.moving) {
      for (const trail of trails) trail.setAttribute('stroke-dashoffset', String(1 - t));
      const at = pointAlong(points, t);
      packet?.setAttribute('transform', `translate(${at.x} ${at.y})`);
    }
  }

  destroy(): void {
    this.build(-1, false);
    this.layer.remove();
  }

  /** Rebuilds the still parts. Runs twice per stage, not per frame. */
  private build(stage: number, arrived: boolean): void {
    this.moving = [];
    this.layer.replaceChildren();
    this.root.toggleAttribute('data-flow-active', stage >= 0);
    const reached = new Set<string>();
    this.plan.stages.slice(0, stage + 1).forEach(({ hops }, i) => {
      const current = i === stage;
      const effects = current && hops.length <= MAX_PACKETS;
      for (const hop of hops) {
        const done = !current || arrived;
        reached.add(hop.from);
        if (done) reached.add(hop.to);
        this.addHop(hop, { current, done, effects });
      }
    });
    for (const [id, el] of this.nodes) el.toggleAttribute('data-flow-reached', reached.has(id));
  }

  private addHop(
    hop: FlowHop,
    { current, done, effects }: { current: boolean; done: boolean; effects: boolean },
  ): void {
    const route = this.routes.get(hop.edgeId) ?? [];
    if (route.length < 2) return;
    const points = hop.reversed ? [...route].reverse() : route;
    const line = (width: number, opacity: number) =>
      element('path', {
        d: pathData(points),
        stroke: this.accent,
        'stroke-width': width,
        'stroke-opacity': opacity,
        ...(done
          ? this.dotted.has(hop.edgeId) && { 'stroke-dasharray': '4 4' }
          : { pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }),
      });

    // Two wide translucent strokes make the glow; a blur filter would repaint far more per frame.
    const trails = [
      ...(effects ? [line(10, 0.12), line(5, 0.25)] : []),
      line(2, current ? 1 : 0.55),
    ];
    this.layer.append(...trails);
    if (done) {
      if (!this.plain.has(`${hop.edgeId}|${hop.reversed}`)) {
        this.layer.append(this.arrowHead(points, current ? 1 : 0.75));
      }
      return;
    }
    let packet: SVGElement | undefined;
    if (effects) {
      packet = element('g', { fill: this.accent, 'data-flow-packet': hop.edgeId });
      packet.append(element('circle', { r: 9, opacity: 0.25 }), element('circle', { r: 4 }));
      this.layer.append(packet);
    }
    this.moving.push({ points, trails, packet });
  }

  /** Same size and tip position as the renderer's arrow marker, which it covers. */
  private arrowHead(points: readonly Point[], opacity: number): SVGElement {
    const tip = points.at(-1)!;
    const before = [...points].reverse().find((p) => p.x !== tip.x || p.y !== tip.y) ?? tip;
    const angle = (Math.atan2(tip.y - before.y, tip.x - before.x) * 180) / Math.PI;
    return element('path', {
      d: 'M-10.8 -6L1.2 0L-10.8 6z',
      fill: this.accent,
      'fill-opacity': opacity,
      transform: `translate(${tip.x} ${tip.y}) rotate(${angle})`,
    });
  }
}
