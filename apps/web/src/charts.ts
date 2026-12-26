import { MODEL_VERSION, type Diagnostic, type GraphModel } from '@flowforge/core';
import type { LayoutResult } from '@flowforge/layout';
import { drawChart } from '@flowforge/parser';
import { themes, type GlyphName, type Theme, type ThemeId } from '@flowforge/renderer';
import type { Example } from './examples';
import { appearanceOf, mix } from './ui/appearance';

/**
 * Every Mermaid diagram that is not a flowchart (ADR-0017). Mermaid draws these itself, in the
 * colours of the theme. They are changed in the source, not by dragging.
 */
export interface Chart {
  /** What Mermaid calls this kind of diagram. */
  chart: string;
  model: GraphModel;
  layout: LayoutResult;
  svg: string;
  diagnostics: Diagnostic[];
}

/** Charts have no nodes that FlowForge knows about. */
const NOTHING: GraphModel = {
  version: MODEL_VERSION,
  diagramType: 'flowchart',
  direction: 'LR',
  nodes: [],
  edges: [],
  groups: [],
};

/**
 * Takes out everything a drawing could fetch, because opening someone's diagram must not contact
 * another site. References inside the drawing (`#id`) stay, and so does all visible text.
 */
export function offline(svg: string): string {
  return svg.replace(/<style\b[^>]*>[\s\S]*?<\/style>|<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, (markup) =>
    markup
      .replace(/@import[^;}]*;?/gi, '')
      .replace(/(?:url|image-set|image)\((?!\s*(?:["']|&quot;)?#)[^)]*\)?/gi, 'none')
      .replace(/\s(?:xlink:)?(?:href|src)=(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, ''),
  );
}

/** Gives a drawing a fixed size and the theme's background, so that it exports like the others. */
export function framed(svg: string, background: string): { svg: string; layout: LayoutResult } {
  const open = /<svg\b[^>]*>/.exec(svg)?.[0];
  const box = /\bviewBox="([^"]+)"/
    .exec(open ?? '')?.[1]
    ?.split(/[\s,]+/)
    .map(Number);
  if (!open || box?.length !== 4 || !box.every(Number.isFinite)) {
    throw new Error('Mermaid returned a drawing without a size.');
  }
  const PAD = 24;
  const [x, y] = [box[0]! - PAD, box[1]! - PAD];
  const [width, height] = [Math.ceil(box[2]! + 2 * PAD), Math.ceil(box[3]! + 2 * PAD)];
  const sized = open
    .replace(/\s(?:width|height|style|viewBox)="[^"]*"/g, '')
    .replace(/>$/, ` width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">`);
  const page = `<defs></defs><rect class="ff-page" x="${x}" y="${y}" width="${width}" height="${height}" style="fill:${background};stroke:none"/>`;
  return {
    // Marked, because exporting a picture removes FlowForge's own style sheet.
    svg: svg.replace(open, () => sized + page).replaceAll('<style>', '<style data-chart="">'),
    layout: { width, height, nodes: {}, edges: {}, groups: {} },
  };
}

/** Mermaid's many colours, all taken from one FlowForge theme. */
export function chartTheme(id: ThemeId): Record<string, unknown> {
  const theme: Theme = themes[id];
  const dark = appearanceOf(id) === 'dark';
  const { background, nodeFill, nodeStroke, nodeText, groupFill, groupStroke, edge, accent } =
    theme;
  const tones = Object.values(theme.tones ?? themes[dark ? 'ember' : 'clay'].tones);
  const strong = Array.from({ length: 12 }, (_, i) => {
    const tone = tones[i % tones.length]!;
    return i < tones.length ? tone : mix(tone, nodeFill, 0.3);
  });
  const soft = strong.map((tone) => mix(tone, nodeFill, 0.82));
  const numbered = (name: string, values: readonly string[], from = 0) =>
    Object.fromEntries(values.map((value, i) => [`${name}${i + from}`, value]));
  const every = (name: string, value: string) =>
    numbered(
      name,
      strong.map(() => value),
    );
  const softAccent = mix(accent, nodeFill, 0.8);
  return {
    darkMode: dark,
    fontFamily: theme.fontFamily,
    fontSize: '14px',
    background,
    mainBkg: nodeFill,
    primaryColor: nodeFill,
    primaryTextColor: nodeText,
    primaryBorderColor: nodeStroke,
    secondaryColor: groupFill,
    secondaryTextColor: nodeText,
    secondaryBorderColor: groupStroke,
    tertiaryColor: groupFill,
    tertiaryTextColor: nodeText,
    tertiaryBorderColor: groupStroke,
    lineColor: edge,
    textColor: nodeText,
    titleColor: nodeText,
    nodeBorder: nodeStroke,
    clusterBkg: groupFill,
    clusterBorder: groupStroke,
    edgeLabelBackground: theme.edgeLabelFill,
    classText: nodeText,
    labelColor: nodeText,
    actorBkg: nodeFill,
    actorBorder: strong[0],
    actorTextColor: nodeText,
    actorLineColor: groupStroke,
    signalColor: edge,
    signalTextColor: nodeText,
    labelBoxBkgColor: groupFill,
    labelBoxBorderColor: groupStroke,
    labelTextColor: nodeText,
    loopTextColor: nodeText,
    noteBkgColor: softAccent,
    noteBorderColor: accent,
    noteTextColor: nodeText,
    activationBkgColor: softAccent,
    activationBorderColor: accent,
    sequenceNumberColor: background,
    sectionBkgColor: groupFill,
    altSectionBkgColor: background,
    sectionBkgColor2: groupFill,
    gridColor: groupStroke,
    todayLineColor: accent,
    taskBkgColor: soft[1],
    taskBorderColor: strong[1],
    taskTextColor: nodeText,
    taskTextLightColor: nodeText,
    taskTextDarkColor: nodeText,
    taskTextOutsideColor: nodeText,
    activeTaskBkgColor: softAccent,
    activeTaskBorderColor: accent,
    doneTaskBkgColor: groupFill,
    doneTaskBorderColor: nodeStroke,
    critBkgColor: mix(accent, nodeFill, 0.55),
    critBorderColor: accent,
    rowOdd: nodeFill,
    rowEven: groupFill,
    attributeBackgroundColorOdd: nodeFill,
    attributeBackgroundColorEven: groupFill,
    ...numbered('pie', strong, 1),
    pieStrokeColor: background,
    pieOuterStrokeWidth: '0px',
    pieOpacity: '1',
    pieSectionTextColor: background,
    pieTitleTextColor: nodeText,
    pieLegendTextColor: nodeText,
    ...numbered('cScale', soft),
    ...numbered('cScalePeer', strong),
    ...numbered('cScaleInv', strong),
    ...every('cScaleLabel', nodeText),
    ...numbered('git', strong.slice(0, 8)),
    ...every('gitBranchLabel', background),
    ...numbered('fillType', soft.slice(0, 8)),
    ...numbered('actor', strong.slice(0, 6)),
    faceColor: nodeFill,
    commitLabelColor: nodeText,
    commitLabelBackground: groupFill,
    tagLabelColor: nodeText,
    tagLabelBackground: softAccent,
    tagLabelBorder: accent,
    quadrant1Fill: soft[0],
    quadrant2Fill: soft[1],
    quadrant3Fill: soft[2],
    quadrant4Fill: soft[3],
    ...numbered('quadrant', [nodeText, nodeText, nodeText, nodeText], 1),
    ...Object.fromEntries([1, 2, 3, 4].map((n) => [`quadrant${n}TextFill`, nodeText])),
    quadrantPointFill: accent,
    quadrantPointTextFill: nodeText,
    quadrantXAxisTextFill: nodeText,
    quadrantYAxisTextFill: nodeText,
    quadrantTitleFill: nodeText,
    quadrantInternalBorderStrokeFill: groupStroke,
    quadrantExternalBorderStrokeFill: groupStroke,
    xyChart: {
      backgroundColor: background,
      titleColor: nodeText,
      ...Object.fromEntries(
        ['xAxis', 'yAxis'].flatMap((axis) => [
          [`${axis}LabelColor`, nodeText],
          [`${axis}TitleColor`, nodeText],
          [`${axis}TickColor`, nodeStroke],
          [`${axis}LineColor`, nodeStroke],
        ]),
      ),
      plotColorPalette: strong.join(','),
    },
  };
}

/** Settings of the charts that do not take everything from the theme. */
export function chartConfig(id: ThemeId): Record<string, unknown> {
  const theme: Theme = themes[id];
  const tones = Object.values(theme.tones ?? themes.clay.tones);
  return {
    // Mermaid gives the name of a section the same colour as the box behind it.
    themeCSS: `text.journey-section { fill: ${theme.nodeText}; }`,
    journey: {
      actorColours: tones,
      sectionFills: tones.map((tone) => mix(tone, theme.nodeFill, 0.82)),
      sectionColours: [theme.nodeText],
      taskFontFamily: theme.fontFamily,
      titleFontFamily: theme.fontFamily,
      titleColor: theme.nodeText,
    },
    gantt: {
      useWidth: 960,
      barHeight: 30,
      barGap: 8,
      topPadding: 56,
      leftPadding: 96,
      fontSize: 14,
      sectionFontSize: 14,
    },
  };
}

/** Draws a chart. Throws when Mermaid cannot. */
export async function chartOf(source: string, theme: ThemeId): Promise<Chart> {
  const { type, svg } = await drawChart(source, chartTheme(theme), chartConfig(theme));
  return {
    chart: type,
    model: NOTHING,
    ...framed(offline(svg), themes[theme].background),
    diagnostics: [],
  };
}

const chart = (id: string, name: string, glyph: GlyphName, source: string): Example => ({
  id,
  name,
  glyph,
  source,
});

/** One of each kind to start from. */
export const CHARTS: readonly Example[] = [
  chart(
    'sequence',
    'Sequence',
    'chat-circle-dots',
    `sequenceDiagram
  autonumber
  actor Customer
  participant Web as Web app
  participant API as Orders API
  participant DB as Database
  Customer->>Web: Place order
  Web->>+API: POST /orders
  API->>DB: Save order
  DB-->>API: Order 1042
  alt Card accepted
    API-->>Web: 201 Created
  else Card declined
    API-->>-Web: 402 Payment required
  end
  Web-->>Customer: Show the result
  Note over API,DB: Kept for 30 days
`,
  ),
  chart(
    'er',
    'Database (ER)',
    'database',
    `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_LINE : contains
  PRODUCT ||--o{ ORDER_LINE : "is in"
  CUSTOMER {
    uuid id PK
    string name
    string email UK
  }
  ORDER {
    uuid id PK
    uuid customer_id FK
    date placed_on
    string status
  }
  ORDER_LINE {
    uuid order_id FK
    uuid product_id FK
    int quantity
  }
  PRODUCT {
    uuid id PK
    string name
    decimal price
  }
`,
  ),
  chart(
    'class',
    'Class',
    'cube',
    `classDiagram
  class Payment {
    <<interface>>
    +charge(amount) Receipt
    +refund(receipt) void
  }
  class CardPayment {
    -string token
    +charge(amount) Receipt
  }
  class BankTransfer {
    -string iban
    +charge(amount) Receipt
  }
  class Order {
    +uuid id
    +total() Money
  }
  Payment <|.. CardPayment
  Payment <|.. BankTransfer
  Order --> Payment : paid with
`,
  ),
  chart(
    'state',
    'State',
    'pulse',
    `stateDiagram-v2
  [*] --> Draft
  Draft --> Review : submit
  Review --> Draft : ask for changes
  Review --> Approved : approve
  Approved --> Published : publish
  Published --> [*]
`,
  ),
  chart(
    'mindmap',
    'Mind map',
    'brain',
    `mindmap
  root((Product launch))
    Research
      Interviews
      Competitors
    Build
      Design
      Development
      Testing
    Marketing
      Website
      Email
    Support
      Help pages
`,
  ),
  chart(
    'gantt',
    'Gantt',
    'calendar-dots',
    `gantt
  title Release plan
  dateFormat YYYY-MM-DD
  axisFormat %d %b
  todayMarker off
  section Design
    Research        :done, a1, 2027-01-04, 5d
    Wireframes      :done, a2, after a1, 5d
  section Build
    Backend         :active, b1, after a2, 12d
    Frontend        :b2, after a2, 14d
  section Launch
    Testing         :crit, c1, after b2, 5d
    Release         :milestone, after c1, 0d
`,
  ),
  chart(
    'pie',
    'Pie',
    'chart-donut',
    `pie showData
  title Cloud costs
  "Compute" : 46
  "Storage" : 22
  "Network" : 14
  "Database" : 18
`,
  ),
  chart(
    'timeline',
    'Timeline',
    'clock',
    `timeline
  title Company history
  2021 : Founded : First customer
  2022 : Seed round
  2023 : Team of 20 : New office
  2024 : Series A : 1,000 customers
`,
  ),
  chart(
    'journey',
    'User journey',
    'user',
    `journey
  title Buying online
  section Find
    Search: 5: Customer
    Compare: 3: Customer
  section Buy
    Pay: 2: Customer, Bank
    Get confirmation: 5: Customer
`,
  ),
  chart(
    'gitgraph',
    'Git graph',
    'git-branch',
    `gitGraph
  commit
  branch feature
  checkout feature
  commit
  commit
  checkout main
  commit
  merge feature tag: "v1.0"
`,
  ),
  chart(
    'quadrant',
    'Quadrant',
    'table',
    `quadrantChart
  title What to build first
  x-axis Low effort --> High effort
  y-axis Low value --> High value
  quadrant-1 Plan
  quadrant-2 Do now
  quadrant-3 Maybe
  quadrant-4 Avoid
  Search: [0.25, 0.8]
  Dark mode: [0.2, 0.35]
  Mobile app: [0.8, 0.85]
`,
  ),
  chart(
    'xychart',
    'Bar and line',
    'chart-bar',
    `xychart-beta
  title "Sales by month"
  x-axis [Jan, Feb, Mar, Apr, May, Jun]
  y-axis "Orders" 0 --> 100
  bar [32, 45, 51, 64, 72, 88]
  line [32, 45, 51, 64, 72, 88]
`,
  ),
];
