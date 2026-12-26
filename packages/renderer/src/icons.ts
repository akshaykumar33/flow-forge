import type { GraphNode, NodeShape } from '@flowforge/core';
import { GLYPHS, type GlyphName } from './glyphs.js';

/** What each recognised service does, drawn generically. Never a vendor's logo (ADR-0007). */
const BY_SERVICE: Readonly<Record<string, GlyphName>> = {
  'azure.app-service': 'browser',
  'azure.functions': 'lightning',
  'azure.aks': 'cube-focus',
  'azure.container-apps': 'shipping-container',
  'azure.virtual-machines': 'desktop-tower',
  'azure.sql-database': 'database',
  'azure.cosmos-db': 'planet',
  'azure.blob-storage': 'archive',
  'azure.storage-account': 'hard-drives',
  'azure.service-bus': 'tray',
  'azure.event-hubs': 'broadcast',
  'azure.event-grid': 'share-network',
  'azure.front-door': 'globe-hemisphere-west',
  'azure.application-gateway': 'arrows-split',
  'azure.virtual-network': 'network',
  'azure.key-vault': 'vault',
  'azure.api-management': 'plugs-connected',
  'azure.monitor': 'pulse',
  'azure.cache-for-redis': 'timer',
  'azure.entra-id': 'fingerprint',
  'aws.ec2': 'desktop-tower',
  'aws.lambda': 'lightning',
  'aws.ecs': 'shipping-container',
  'aws.eks': 'cube-focus',
  'aws.s3': 'archive',
  'aws.rds': 'database',
  'aws.aurora': 'database',
  'aws.dynamodb': 'table',
  'aws.sqs': 'tray',
  'aws.sns': 'megaphone',
  'aws.eventbridge': 'share-network',
  'aws.kinesis': 'waves',
  'aws.cloudfront': 'globe-hemisphere-west',
  'aws.api-gateway': 'plugs-connected',
  'aws.vpc': 'network',
  'aws.route-53': 'signpost',
  'aws.iam': 'identification-badge',
  'aws.cognito': 'fingerprint',
  'aws.cloudwatch': 'pulse',
  'aws.elasticache': 'timer',
  'gcp.compute-engine': 'desktop-tower',
  'gcp.cloud-run': 'rocket-launch',
  'gcp.cloud-functions': 'lightning',
  'gcp.gke': 'cube-focus',
  'gcp.cloud-storage': 'archive',
  'gcp.cloud-sql': 'database',
  'gcp.firestore': 'files',
  'gcp.bigtable': 'table',
  'gcp.spanner': 'planet',
  'gcp.pubsub': 'megaphone',
  'gcp.bigquery': 'chart-donut',
  'gcp.cloud-cdn': 'globe-hemisphere-west',
  'gcp.cloud-load-balancing': 'arrows-split',
  'gcp.vpc': 'network',
  'gcp.iam': 'identification-badge',
  'gcp.cloud-monitoring': 'pulse',
  'gcp.memorystore': 'timer',
  'gcp.api-gateway': 'plugs-connected',
};

/**
 * Everyday words found in labels. This only chooses a picture. It is never recorded as something FlowForge knows about the node.
 */
const BY_WORD: readonly (readonly [GlyphName, string])[] = [
  ['git-pull-request', 'pull request|merge request|code review|review'],
  ['git-branch', 'git|repo|repository|branch|source control|version control'],
  ['rocket-launch', 'deploy|deployment|release|launch|publish|production|staging'],
  ['test-tube', 'test|tests|testing|qa|e2e'],
  ['hammer', 'build|builds|compile|builder|bundle'],
  ['package', 'package|artifact|artifacts|registry|npm|image registry|inventory|product|products'],
  ['x-circle', 'reject|rejected|cancel|cancelled|failed|failure|fail|denied'],
  ['seal-check', 'approve|approved|approval|valid|validate|validation|verified|success|done'],
  ['warning', 'error|errors|alert|alerts|incident|dead letter|dlq'],
  ['bell', 'notify|notification|notifications|reminder'],
  ['envelope-simple', 'email|emails|mail|smtp|newsletter|inbox'],
  ['chat-circle-dots', 'chat|sms|message|messages|slack|comment|comments|conversation'],
  ['credit-card', 'payment|payments|pay|billing|checkout|card|bank|refund'],
  ['receipt', 'invoice|invoices|receipt|order|orders|transaction|transactions'],
  ['shopping-cart', 'cart|basket|purchase'],
  ['storefront', 'shop|store|storefront|catalog|catalogue|marketplace|merchant'],
  ['truck', 'shipping|shipment|delivery|courier|fulfilment|fulfillment'],
  ['timer', 'cache|redis|memcached|ttl'],
  [
    'database',
    'database|db|sql|postgres|postgresql|mysql|sqlite|mongodb|mongo|oracle|datastore|data store',
  ],
  ['tray', 'queue|broker|rabbitmq|kafka|topic|event bus|bus|worker queue'],
  ['webhooks-logo', 'webhook|webhooks|callback'],
  ['arrows-split', 'load balancer|balancer|proxy|nginx|router|routing|ingress'],
  ['wall', 'firewall|waf'],
  ['fingerprint', 'auth|authentication|login|sign in|sso|identity|oauth|idp'],
  ['key', 'vault|secret|secrets|key|keys|token|tokens|credential|credentials'],
  ['lock-key', 'encrypt|encryption|authorization|permissions|access'],
  ['shield-check', 'security|policy|compliance|protection|audit'],
  ['brain', 'ai|ml|model|llm|inference|training|embedding|embeddings|prediction'],
  ['robot', 'bot|agent|agents|assistant|automation'],
  ['magnifying-glass', 'search|elasticsearch|opensearch|query|index|lookup'],
  ['chart-bar', 'analytics|report|reports|reporting|dashboard|metrics|bi|warehouse|statistics'],
  ['scroll', 'log|logs|logging|history'],
  ['pulse', 'monitor|monitoring|health|observability|tracing|telemetry'],
  ['calendar-dots', 'calendar|booking|appointment|event|events'],
  ['clock', 'cron|schedule|scheduler|timer|wait|delay|timeout'],
  ['funnel', 'filter|transform|etl|pipeline|ingest|ingestion|parse|parser'],
  ['device-mobile', 'mobile|ios|android|phone|app store'],
  ['laptop', 'desktop|laptop|workstation'],
  ['browser', 'web|website|browser|frontend|front end|ui|spa|page|web app|portal'],
  ['headset', 'support|helpdesk|call center|call centre'],
  ['users-three', 'users|customers|team|group|clients|members|people|partners'],
  ['user', 'user|customer|client|admin|operator|developer|author|person|buyer|employee|visitor'],
  ['handshake', 'partner|third party|vendor|supplier|contract'],
  ['image', 'image|images|photo|photos|media|thumbnail|avatar'],
  ['video', 'video|stream|streaming|camera|transcode'],
  ['upload-simple', 'upload|uploads|import'],
  ['file-text', 'file|files|document|documents|pdf|csv|content|cms'],
  ['clipboard-text', 'form|task|tasks|job|jobs|request|checklist'],
  ['archive', 'storage|bucket|blob|archive|backup|backups|object storage'],
  ['map-pin', 'location|map|maps|address|gps|region'],
  ['signpost', 'dns|domain'],
  ['globe', 'internet|cdn|edge|external|public|global'],
  ['cloud', 'cloud|saas'],
  ['network', 'network|vnet|vpc|subnet|vpn'],
  ['shipping-container', 'container|containers|docker|pod|pods'],
  ['cube-focus', 'kubernetes|k8s|cluster'],
  ['plugs-connected', 'api|gateway|integration|connector|adapter|sdk|graphql|rest|endpoint'],
  ['gear', 'worker|workers|processor|process|engine|config|settings|configuration|backend'],
  ['terminal-window', 'cli|script|command|shell|terminal'],
  ['code', 'code|function|library|module|lint'],
  ['bug', 'bug|debug|issue|issues'],
  ['trash', 'delete|cleanup|purge'],
  ['desktop-tower', 'server|servers|host|vm|machine'],
];
const GLYPH_BY_WORD = new Map(
  BY_WORD.flatMap(([glyph, words]) => words.split('|').map((word) => [word, glyph] as const)),
);
/** Longest phrase in the table, in words. */
const LONGEST = 3;
/** Labels that open with one of these describe an action, and the rest is only its object. */
const ACTIONS = new Set(
  'build compile deploy release publish notify approve reject validate review search upload delete'.split(
    ' ',
  ),
);

const BY_CATEGORY: Readonly<Record<string, GlyphName>> = {
  compute: 'desktop-tower',
  containers: 'shipping-container',
  serverless: 'lightning',
  database: 'database',
  storage: 'archive',
  cache: 'timer',
  messaging: 'tray',
  networking: 'globe',
  identity: 'fingerprint',
  security: 'shield-check',
  integration: 'plugs-connected',
  analytics: 'chart-bar',
  monitoring: 'pulse',
  api: 'plugs-connected',
  actor: 'user',
  external: 'handshake',
};

const own = <T>(map: Readonly<Record<string, T>>, key: string | undefined): T | undefined =>
  key !== undefined && Object.hasOwn(map, key) ? map[key] : undefined;

/**
 * The picture suggested by a label's own words, if any. The last known word decides, because that
 * is where English says what a thing is: an "orders database" is a database.
 */
export function glyphForLabel(label: string): GlyphName | undefined {
  const words = label.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (ACTIONS.has(words[0]!)) return GLYPH_BY_WORD.get(words[0]!);
  for (let end = words.length; end > 0; end--) {
    for (let start = Math.max(0, end - LONGEST); start < end; start++) {
      const glyph = GLYPH_BY_WORD.get(words.slice(start, end).join(' '));
      if (glyph) return glyph;
    }
  }
  return undefined;
}

const BY_SHAPE: Partial<Record<NodeShape, GlyphName>> = {
  diamond: 'question',
  cylinder: 'database',
  'lined-cylinder': 'hard-drives',
  'horizontal-cylinder': 'hard-drives',
  'data-store': 'database',
  'stored-data': 'database',
  'internal-storage': 'hard-drives',
  bucket: 'archive',
  document: 'file-text',
  'lined-document': 'file-text',
  'tagged-document': 'file-text',
  documents: 'files',
  processes: 'files',
  cloud: 'cloud',
  person: 'user',
  browser: 'browser',
  console: 'terminal-window',
  folder: 'archive',
  display: 'desktop-tower',
  delay: 'timer',
  bang: 'warning',
};

/** A fitting icon for any node: by service, then by its words, its category, and its shape. */
export function glyphFor(node: Pick<GraphNode, 'label' | 'shape' | 'inferences'>): GlyphName {
  const inferred = (key: string) => node.inferences.find((i) => i.key === key)?.value;
  return (
    own(BY_SERVICE, inferred('service')) ??
    // A renamed node keeps the picture its real name earned.
    glyphForLabel(inferred('original-label') ?? node.label) ??
    own(BY_CATEGORY, inferred('category')) ??
    BY_SHAPE[node.shape] ??
    'cube'
  );
}

type Glyph = readonly [soft: string, line: string];

/** The drawing in a Phosphor duotone file, or undefined if it is anything else. */
export function parseGlyph(svg: string): Glyph | undefined {
  const paths = [...svg.matchAll(/<path d="([\w\s.,-]+)"( opacity="0\.2")?\/>/g)];
  const join = (soft: boolean) =>
    paths
      .filter((p) => (p[2] !== undefined) === soft)
      .map((p) => p[1])
      .join('');
  return join(false) ? [join(true), join(false)] : undefined;
}

/** An icon on a softly tinted tile, in one colour (`#rrggbb`), for `RenderOptions.icons`. */
export function glyphBadge(glyph: GlyphName | Glyph, colour: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(colour)) throw new Error(`Not a #rrggbb colour: ${colour}`);
  const [soft, line] = typeof glyph === 'string' ? GLYPHS[glyph] : glyph;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<rect width="32" height="32" rx="9" fill="${colour}" fill-opacity="0.12"/>` +
    `<g transform="translate(5 5) scale(0.0859375)" fill="${colour}">` +
    `<path d="${soft}" opacity="0.3"/><path d="${line}"/></g></svg>`
  );
}
