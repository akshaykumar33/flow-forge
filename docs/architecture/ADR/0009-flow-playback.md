# ADR-0009: flow playback shows connection order, not behaviour

Status: accepted, 2026-12-25.

## Context

Phase 6 asks for glowing, controllable flow animation that follows real graph relationships, and
for a separate simulation engine. A moving packet easily reads as a claim about latency or runtime
order, which a Mermaid diagram does not contain.

## Decision

1. **Playback is a breadth-first ordering of the connections**, computed by `planFlow` in
   `@flowforge/simulator`. Stages follow arrowheads, each connection is used once so cycles end,
   and ties follow model order, so the same diagram always plays the same way.
2. **It is labelled as order, not timing.** Every stage lasts equally long. Delays, failures and
   branching belong to the simulation engine, which will need explicit input from the user.
3. **The package has no DOM and no clock.** Playback is a pure state machine that is told how much
   time has passed, so it can be tested exactly and reused by a React package.
4. **The editor draws into the on-screen SVG directly**, on a layer under the edge labels, outside
   React. Exports come from the renderer's string and cannot contain playback state.
5. **Glow is two translucent strokes, not a blur filter**, and a stage with more than 60
   connections drops packets and glow.
6. **Reduced motion** keeps the stages and their highlighting and removes all movement. Playback
   never starts by itself and never loops.

## Consequences

- A decision node plays all its branches at once, because the diagram does not say which is taken.
- Animated export needs a separate, declarative implementation in the renderer.
