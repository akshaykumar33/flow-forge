// Collects official product icons and brand logos from npm packages (ADR-0011). Kept apart from
// copy-logos.mjs, which writes them to disk, so that tests can check the real collection.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

/** Brands worth recognising: the words people write, then the name in gilbarbara/logos. Words that
 * are also everyday English (go, express, vault, segment) need a second word to count. */
const BRANDS = `
  postgresql|postgres|psql=postgresql; mysql=mysql-icon; mariadb=mariadb-icon; mongodb|mongo=mongodb-icon
  redis=redis; sqlite=sqlite; elasticsearch|elastic search=elasticsearch; kibana=kibana; logstash=logstash
  kafka|apache kafka=kafka-icon; rabbitmq|rabbit mq=rabbitmq-icon; nats=nats-icon; cassandra=cassandra
  neo4j=neo4j; influxdb=influxdb-icon; couchbase=couchbase; memcached=memcached; hadoop=hadoop
  apache spark|pyspark=spark; airflow|apache airflow=airflow-icon; flink|apache flink=apache-flink-icon
  snowflake=snowflake-icon; databricks=databricks-icon; dbt=dbt-icon; tableau=tableau-icon; looker=looker-icon
  metabase=metabase; docker=docker-icon; kubernetes|k8s=kubernetes; helm=helm; terraform=terraform-icon
  ansible=ansible; pulumi=pulumi-icon; consul=consul; hashicorp vault=vault-icon; hashicorp nomad=nomad-icon
  openshift=openshift; rancher=rancher-icon; envoy|envoy proxy=envoy-icon; nginx=nginx
  traefik=traefik-proxy-icon; kong=kong-icon; jenkins=jenkins; github=github-icon
  github actions=github-actions; github copilot=github-copilot; gitlab|gitlab ci=gitlab-icon
  bitbucket=bitbucket; git=git-icon; circleci|circle ci=circleci; argo|argo cd|argocd=argo-icon
  prometheus=prometheus; grafana=grafana; datadog=datadog-icon; sentry=sentry-icon
  new relic|newrelic=new-relic-icon; splunk=splunk; dynatrace=dynatrace-icon
  opentelemetry|open telemetry|otel=opentelemetry-icon; sonarqube=sonarqube
  cloudflare=cloudflare-icon; cloudflare workers=cloudflare-workers-icon; vercel=vercel-icon
  netlify=netlify-icon; heroku=heroku-icon; digitalocean|digital ocean=digital-ocean-icon
  firebase=firebase-icon; supabase=supabase-icon; hasura=hasura-icon; prisma=prisma; algolia=algolia
  auth0=auth0-icon; okta=okta-icon; stripe=stripe; paypal=paypal; shopify=shopify; slack=slack-icon
  discord=discord-icon; twilio=twilio-icon; sendgrid=sendgrid-icon; mailchimp=mailchimp-freddie
  telegram=telegram; whatsapp=whatsapp-icon; microsoft teams|ms teams=microsoft-teams; zoom=zoom-icon
  nodejs|node js=nodejs-icon; python=python; java=java; golang=go; rust=rust; ruby=ruby; php=php
  typescript=typescript-icon; javascript=javascript; kotlin=kotlin-icon; react|reactjs|react native=react
  vue|vuejs|vue js=vue; angular=angular-icon; svelte=svelte-icon; nextjs|next js=nextjs-icon
  nuxt=nuxt-icon; django=django-icon; fastapi=fastapi-icon; spring boot=spring-icon; laravel=laravel
  ruby on rails=rails; expressjs|express js=express; nestjs|nest js=nestjs; graphql=graphql
  flutter=flutter-icon; electron=electron; deno=deno; npm=npm-icon; webpack=webpack; vite=vite-icon
  jest=jest; cypress=cypress-icon; playwright=playwright; openai|chatgpt=openai-icon
  anthropic=anthropic-icon; claude=claude-icon; gemini|google gemini=google-gemini-icon
  langchain=langchain-icon; jira=jira; confluence=confluence; notion=notion-icon
  figma=figma; zapier=zapier-icon; salesforce=salesforce; hubspot=hubspot; sap=sap; android=android-icon
  apple|ios=apple; ubuntu=ubuntu; linux=linux-tux; wordpress=wordpress-icon; contentful=contentful
  strapi=strapi-icon; google analytics=google-analytics; google maps=google-maps
  google drive=google-drive; gmail|google gmail=google-gmail; google pay=google-pay-icon
  power bi|microsoft power bi=microsoft-power-bi; temporal=temporal-icon
`;

/** Short names people use, for services whose files carry only the long one. */
const SHORT_NAMES = {
  aws: {
    s3: 'simple storage service',
    sqs: 'simple queue service',
    sns: 'simple notification service',
    ses: 'simple email service',
    ecs: 'elastic container service',
    eks: 'elastic kubernetes service',
    ecr: 'elastic container registry',
    ebs: 'elastic block store',
    iam: 'identity and access management',
    vpc: 'virtual private cloud',
    kms: 'key management service',
    msk: 'managed streaming for apache kafka',
    elb: 'elastic load balancing',
    alb: 'elastic load balancing',
    nlb: 'elastic load balancing',
    'load balancer': 'elastic load balancing',
    opensearch: 'opensearch service',
    glacier: 'simple storage service glacier',
    acm: 'certificate manager',
    mwaa: 'managed workflows for apache airflow',
    firehose: 'data firehose',
    cdk: 'cloud development kit',
  },
  azure: {
    aks: 'kubernetes service',
    functions: 'function app',
    'blob storage': 'storage account',
    redis: 'cache redis',
    'cache for redis': 'cache redis',
    'front door': 'front door and cdn profile',
    cdn: 'cdn profile',
    dns: 'dns zone',
    'container app': 'worker container app',
    'container registry': 'container registries',
    postgresql: 'database postgresql server',
    'database for postgresql': 'database postgresql server',
    mysql: 'database mysql server',
    'database for mysql': 'database mysql server',
    'static web app': 'static app',
    synapse: 'synapse analytics',
    'ai search': 'cognitive search',
    purview: 'purview accounts',
    'data lake storage': 'data lake storage gen1',
    'event grid': 'event grid topics',
    'api management': 'api management services',
    vm: 'virtual machine',
    expressroute: 'expressroute circuits',
    'log analytics': 'log analytics workspaces',
    'traffic manager': 'traffic manager profiles',
    'web application firewall': 'web application firewall policies(waf)',
    sentinel: 'sentinel',
    'stream analytics': 'stream analytics jobs',
    bastion: 'bastions',
    'cognitive service': 'cognitive services',
  },
  gcp: {
    gke: 'google kubernetes engine',
    'kubernetes engine': 'google kubernetes engine',
    vpc: 'virtual private cloud',
    iam: 'identity and access management',
    'vertex ai': 'vertexai',
    'pub sub': 'pubsub',
    kms: 'key management service',
  },
};

/** Must match `logoKey` in src/logos.ts. */
export const logoKey = (words) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .replace(/ies$/, 'y')
    .replace(/s$/, '');

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`));

/** Every file starts with `<svg `, has a viewBox and no fixed size, so callers can place it. */
function normalise(svg) {
  const [open] = /<svg[^>]*>/.exec(svg) ?? [];
  if (!open) throw new Error('Not an SVG');
  const size = (side) => new RegExp(`\\s${side}="([\\d.]+)`).exec(open)?.[1];
  const box = /viewBox="([^"]+)"/.exec(open)?.[1] ?? `0 0 ${size('width')} ${size('height')}`;
  if (box.includes('undefined')) throw new Error('SVG without a size');
  const fill = /\sfill="[^"]*"/.exec(open)?.[0] ?? '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box}"${fill}>${svg.slice(svg.indexOf(open) + open.length).trim()}`;
}

function awsIcons() {
  const root = join(packageDir('aws-icons'), 'icons');
  // Services first: a later file never replaces an earlier one with the same name.
  return ['architecture-service', 'architecture-group', 'resource'].flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((f) => f.endsWith('.svg') && !f.includes('Dark'))
      .map((f) => ({
        name: basename(f, '.svg').replace(/^(Amazon|AWS)(?=.)/, ''),
        maker: /^(Amazon|AWS)(?=.)/.exec(basename(f, '.svg'))?.[0] ?? 'AWS',
        svg: readFileSync(join(root, folder, f), 'utf8'),
      })),
  );
}

async function azureIcons() {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const root = join(dirname(require.resolve('@threeveloper/azure-react-icons')), 'components');
  const files = readdirSync(root, { recursive: true })
    .map(String)
    .filter((f) => /icon-service-.*\.js$/.test(f))
    .sort();
  return Promise.all(
    files.map(async (file) => {
      const [Icon] = Object.values(await import(pathToFileURL(join(root, file)).href));
      const name = basename(file, '.js').replace(/^.*?icon-service-/, '');
      return {
        name: name
          .replace(/^Azure-?(?=.)/, '')
          .replaceAll('-', ' ')
          .trim(),
        svg: renderToStaticMarkup(createElement(Icon)),
      };
    }),
  );
}

const readIconify = (set) =>
  JSON.parse(readFileSync(join(packageDir(`@iconify-json/${set}`), 'icons.json'), 'utf8'));

/** A few brand files are whole illustrations. They would slow the library and every export. */
const MAX_LOGO = 40_000;

/** Phosphor's duotone drawings, with the words people may search for. */
/** Phosphor files an icon under several headings. It is shown under the first of these. */
const ICON_SECTIONS = {
  people: 'People',
  'technology & development': 'Technology',
  communications: 'Communication',
  finances: 'Money',
  commerce: 'Shopping',
  office: 'Office',
  media: 'Media',
  'maps & travel': 'Places and travel',
  'health & wellness': 'Health',
  weather: 'Weather',
  nature: 'Nature',
  games: 'Games',
  arrows: 'Arrows',
  design: 'Design',
  editor: 'Text and layout',
  brands: 'Brands',
  system: 'System',
  objects: 'Objects',
};

export async function collectIcons() {
  const { icons } = await import('@phosphor-icons/core');
  const root = join(dirname(require.resolve('@phosphor-icons/core')), '..', 'assets', 'duotone');
  return icons.map(({ name, tags, categories }) => ({
    name,
    section:
      Object.entries(ICON_SECTIONS).find(([key]) => categories.includes(key))?.[1] ?? 'Objects',
    words: [...tags, ...categories].filter((w) => !w.startsWith('*')).join(' '),
    svg: readFileSync(join(root, `${name}-duotone.svg`), 'utf8'),
  }));
}

function iconify(set) {
  const data = readIconify(set);
  return (name) => {
    const icon = data.icons[name];
    if (!icon) throw new Error(`${set} has no icon "${name}"`);
    const w = icon.width ?? data.width ?? 16;
    const h = icon.height ?? data.height ?? 16;
    return `<svg viewBox="${icon.left ?? 0} ${icon.top ?? 0} ${w} ${h}">${icon.body}</svg>`;
  };
}

function gcpIcons() {
  const icon = iconify('gcp');
  const { icons } = readIconify('gcp');
  return Object.keys(icons).map((name) => ({ name: name.replaceAll('-', ' '), svg: icon(name) }));
}

/** Names whose capitals cannot be worked out from a file name. */
const SPELLINGS = `
  DynamoDB DocumentDB CloudFront CloudWatch CloudFormation CloudTrail CloudSearch CloudShell CloudHSM
  CloudEndure EventBridge OpenSearch SageMaker ElastiCache QuickSight AppSync AppFlow AppStream AppConfig
  CodeBuild CodeCommit CodeDeploy CodePipeline CodeArtifact CodeStar CodeGuru CodeCatalyst DataSync
  DataZone FSx GuardDuty HealthLake HealthOmics IoT GreenGrass FreeRTOS MemoryDB PrivateLink RoboMaker
  WorkDocs WorkMail WorkSpaces DevOps NetApp MySQL PostgreSQL MariaDB MongoDB SQLite RabbitMQ NATS InfluxDB
  Neo4j dbt GitHub GitLab CircleCI OpenTelemetry SonarQube DigitalOcean PayPal SendGrid WhatsApp Node.js
  PHP TypeScript JavaScript FastAPI Next.js NestJS GraphQL npm OpenAI ChatGPT LangChain HubSpot SAP iOS
  WordPress BigQuery Bigtable Pub/Sub AutoML AppSheet DataFlow OpenShift Express.js Vue.js
  PyTorch TensorFlow MXNet VMware ZFS CodeWhisperer FinSpace GameLift AppFabric APIs SDKs HashiCorp nginx
  A2I B2B SDK BI AI API CDN DNS GKE GPU HSM IAM ID IP KMS ML NAT OS SDK SQL SSO TPU VM VPC VPN WAF EC2 S3 SQS SNS EKS ECS
`
  .trim()
  .split(/\s+/);
const BY_WORD = new Map(SPELLINGS.map((s) => [s.toLowerCase().replace(/[^a-z0-9]/g, ''), s]));

/** "ElasticLoadBalancing" or "cloud build" as a person would write it. */
export function readable(name) {
  const words = name
    .replace('AIA2I', 'AI A2I')
    // File names that run a small word into the one before it.
    .replace(
      /(Site|Distro|EKS|Lightsail|Lookout|Cost|Identity|Tools|Torch|Flow|Scaling|Extensions|Extractor|Instance|Cache|Support|Exchange|Glue|S3|MXNet|Flink|ONTAP|Kafka|Cassandra|Prometheus|Grafana|Airflow|Certificate|Red|Service|Server|Streaming|Workflows|Fsx|FSx|Cloud|Extension|Compute|Outposts|WAN|Windows|Lustre|Hat|OpenShift)(to|for|on|of|and|with|group)(?=[A-Z])/g,
      '$1 $2 ',
    )
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean);
  const key = (from, count) =>
    words
      .slice(from, from + count)
      .join('')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const joined = new Set(['to', 'for', 'on', 'of', 'and', 'with']);
  const capital = (word) => word[0].toUpperCase() + word.slice(1);
  const out = [];
  for (let i = 0; i < words.length;) {
    const size = [3, 2, 1].find((n) => i + n <= words.length && BY_WORD.has(key(i, n)));
    out.push(
      size
        ? BY_WORD.get(key(i, size))
        : joined.has(words[i]) && i > 0
          ? words[i]
          : capital(words[i]),
    );
    i += size ?? 1;
  }
  return out.join(' ');
}

/**
 * `index` maps each provider's service names, and brand names, to a file. `files` maps each file to
 * its SVG. `catalog` lists them for the library.
 */
export async function collectLogos() {
  const files = new Map();
  /** What the shape library lists: a name to show, the label that earns the logo, and its file. */
  const catalog = [];
  const index = { azure: {}, aws: {}, gcp: {}, brands: {} };
  const sets = { azure: await azureIcons(), aws: awsIcons(), gcp: gcpIcons() };
  for (const [set, icons] of Object.entries(sets)) {
    for (const { name, svg, maker } of icons) {
      const key = logoKey(name);
      if (!key || Object.hasOwn(index[set], key)) continue;
      const file = `${set}/${slug(name)}.svg`;
      files.set(file, normalise(svg));
      index[set][key] = file;
      const shown = readable(name);
      const prefix = maker ?? { azure: 'Azure', gcp: 'Google Cloud' }[set];
      const label = shown.startsWith(`${prefix} `) ? shown : `${prefix} ${shown}`;
      catalog.push({ set, name: shown, label, file });
    }
    // "Cloud Build" is also just "Build" once "Google Cloud" is taken off the front of a label.
    if (set === 'gcp') {
      for (const [key, file] of Object.entries(index.gcp)) {
        const short = key.replace(/^(?:google)?cloud/, '');
        if (short.length > 2) index.gcp[short] ??= file;
      }
    }
    for (const [short, long] of Object.entries(SHORT_NAMES[set])) {
      const file = index[set][logoKey(long)];
      if (!file) throw new Error(`${set} has no icon named "${long}"`);
      index[set][logoKey(short)] = file;
    }
  }
  const brand = iconify('logos');
  for (const entry of BRANDS.split(/[;\n]/)
    .map((e) => e.trim())
    .filter(Boolean)) {
    const [words, name] = entry.split('=');
    files.set(`brands/${name}.svg`, normalise(brand(name)));
    for (const w of words.split('|')) index.brands[w] = `brands/${name}.svg`;
    const shown = readable(words.split('|')[0]);
    catalog.push({ set: 'brands', name: shown, label: shown, file: `brands/${name}.svg` });
  }
  // Every other brand can be chosen by hand. It is never guessed from words in a label.
  const { icons: all } = readIconify('logos');
  for (const name of Object.keys(all)) {
    const file = `brands/${name}.svg`;
    if (files.has(file) || Object.hasOwn(all, `${name}-icon`) || all[name].hidden) continue;
    const svg = normalise(brand(name));
    if (svg.length > MAX_LOGO) continue;
    files.set(file, svg);
    const shown = readable(name.replace(/-icon$/, ''));
    catalog.push({ set: 'brands', name: shown, label: shown, file, icon: `logos:${name}` });
  }
  return { index, files, catalog };
}
