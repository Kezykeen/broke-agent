export type NavLink = { label: string; href: string };

export const navLinks: NavLink[] = [
  { label: "Product", href: "#features" },
  { label: "How it works", href: "#flow" },
  { label: "Pricing", href: "#pricing" },
  { label: "Stories", href: "#stories" },
];

export type Integration = { name: string; role: string };

export const integrations: Integration[] = [
  { name: "Base", role: "Network" },
  { name: "Chainlink", role: "Prices" },
  { name: "Coinbase", role: "Market data" },
  { name: "Finnhub", role: "News" },
  { name: "Neynar", role: "Social" },
  { name: "EDGAR", role: "Filings" },
];

export type FeatureIconKey = "radio" | "zap" | "shield" | "wallet";

export type Feature = {
  title: string;
  body: string;
  iconKey: FeatureIconKey;
};

export const features: Feature[] = [
  {
    title: "Company research, automated",
    body: "Broke-Agent pulls live prices and fundamentals so every recommendation starts with real numbers — not a guess.",
    iconKey: "radio",
  },
  {
    title: "News that gets a score",
    body: "Headlines and social chatter are checked for quality before they influence a trade. Weak claims get ignored.",
    iconKey: "zap",
  },
  {
    title: "Clear rules, clear decisions",
    body: "Your risk settings and plan decide what happens. You can look back at every choice later — nothing is hidden.",
    iconKey: "shield",
  },
  {
    title: "Money only moves when allowed",
    body: "Trades need your spend limits and approvals. The agent can recommend freely; it cannot spend freely.",
    iconKey: "wallet",
  },
  {
    title: "Clear spend limits",
    body: "Set a USDC cap and period for the agent. Pause anytime. Every trade stays inside the rules you approve.",
    iconKey: "zap",
  },
  {
    title: "Risk and automation you set once",
    body: "Choose how aggressive to be and how hands-off you want. Broke-Agent sticks to that plan until you change it.",
    iconKey: "shield",
  },
];

export type Outcome = {
  target: number;
  decimals: number;
  prefix?: string;
  suffix?: string;
  label: string;
  note: string;
};

export const outcomes: Outcome[] = [
  {
    target: 0.84,
    decimals: 2,
    label: "Strongest recommendation",
    note: "NVDA buy that went through",
  },
  {
    target: 3.2,
    decimals: 1,
    label: "USDC under your cap",
    note: "This spend period",
  },
  {
    target: 12,
    decimals: 0,
    label: "Ideas waiting",
    note: "Fit your risk plan",
  },
  {
    target: 26.4,
    decimals: 1,
    prefix: "$",
    suffix: "k",
    label: "Demo portfolio",
    note: "Stocks on Base",
  },
];

export const outcomeBullets: string[] = [
  "Replay any decision later",
  "Approve spend before automation",
  "See data costs in USDC",
];

export type Story = {
  tag: string;
  quote: string;
  name: string;
  role: string;
};

export const stories: Story[] = [
  {
    tag: "Hands-off trading",
    quote:
      "I set a risk level, picked the companies I care about, and the agent only traded when the case looked strong. Every move had a clear reason — not a vague chat reply.",
    name: "Kezy",
    role: "Early user",
  },
  {
    tag: "Less noise",
    quote:
      "Social chatter used to drown everything. Now weak claims get filtered out, the numbers stay front and center, and I can see why each decision happened.",
    name: "Precious",
    role: "Early user",
  },
  {
    tag: "Visible costs",
    quote:
      "Seeing small USDC leave for each data request made the agent feel real. I finally know what an AI broker costs while it works.",
    name: "Alex",
    role: "Early user",
  },
];

export type CompareValue = boolean | string;

export type CompareRow = {
  feature: string;
  launch: CompareValue;
  scale: CompareValue;
  enterprise: CompareValue;
};

export const compareRows: CompareRow[] = [
  {
    feature: "Wallet + investing plan",
    launch: true,
    scale: true,
    enterprise: true,
  },
  {
    feature: "Research + news signals",
    launch: true,
    scale: true,
    enterprise: true,
  },
  {
    feature: "Decision log & approvals",
    launch: true,
    scale: true,
    enterprise: true,
  },
  {
    feature: "Auto-trade under your limit",
    launch: false,
    scale: true,
    enterprise: true,
  },
  {
    feature: "Data spending budget",
    launch: "Limited",
    scale: "Pay as you go",
    enterprise: "Custom",
  },
  { feature: "Portfolio groups", launch: false, scale: true, enterprise: true },
  {
    feature: "Team / multi-wallet",
    launch: false,
    scale: false,
    enterprise: true,
  },
  {
    feature: "Custom risk rules",
    launch: false,
    scale: false,
    enterprise: true,
  },
];

export type FlowStep = {
  part: string;
  title: string;
  body: string;
  meta: string;
};

export const flowSteps: FlowStep[] = [
  {
    part: "01",
    title: "Research",
    body: "Gathers prices and company facts into a clear recommendation.",
    meta: "Market data · Filings",
  },
  {
    part: "02",
    title: "Verify News",
    body: "Checks stories against filings, other outlets and price. Social posts alone can't trade.",
    meta: "News · Filings · Social",
  },
  {
    part: "03",
    title: "Your plan",
    body: "Risk level, spend limits, and approvals stay under your control.",
    meta: "Wallet · Preferences",
  },
];

export type HeroStat = { k: string; v: string };

export const heroStats: HeroStat[] = [
  { k: "Runs on", v: "Base" },
  { k: "You control", v: "Risk & spend" },
  { k: "Every trade", v: "Has a reason" },
];

export type HeroWatchRow = {
  symbol: string;
  price: string;
  change: string;
  up: boolean;
  spark: number[];
};

export const heroWatchlist: HeroWatchRow[] = [
  {
    symbol: "NVDA",
    price: "891.20",
    change: "+1.4%",
    up: true,
    spark: [42, 48, 45, 52, 58, 55, 63, 70, 68, 74],
  },
  {
    symbol: "AAPL",
    price: "228.10",
    change: "−0.3%",
    up: false,
    spark: [62, 58, 60, 55, 52, 54, 50, 48, 51, 49],
  },
  {
    symbol: "META",
    price: "612.40",
    change: "+0.8%",
    up: true,
    spark: [40, 44, 42, 48, 53, 51, 57, 61, 59, 64],
  },
  {
    symbol: "MSFT",
    price: "428.70",
    change: "+0.5%",
    up: true,
    spark: [50, 52, 49, 54, 56, 55, 58, 60, 59, 62],
  },
];

export const heroApproval = {
  side: "BUY",
  symbol: "NVDA",
  size: "$240",
  reason: "Earnings beat + raised guidance",
  guard: "Inside your risk · auto-spend off",
} as const;

export type FooterLink = { label: string; href: string };
export type FooterColumn = { title: string; links: FooterLink[] };

export const footerNav: FooterColumn[] = [
  {
    title: "Product",
    links: [
      { label: "Open app", href: "/app/overview" },
      { label: "How it works", href: "#flow" },
      { label: "Features", href: "#features" },
      { label: "Pricing", href: "#pricing" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "Trusted sources", href: "#integrations-heading" },
      { label: "Stories", href: "#stories" },
      { label: "Research", href: "#features" },
      { label: "Security", href: "#features" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "#top" },
      { label: "Contact", href: "mailto:hello@broke-agent.app" },
      { label: "Privacy", href: "#top" },
      { label: "Terms", href: "#top" },
    ],
  },
];

export type SocialLabel = "X" | "GitHub" | "Discord";

export type SocialLink = { label: SocialLabel; href: string };

export const socialLinks: SocialLink[] = [
  { label: "X", href: "https://x.com" },
  { label: "GitHub", href: "https://github.com" },
  { label: "Discord", href: "https://discord.com" },
];

export type PricingCtaKind = "free" | "trial" | "contact";

export type PricingPlan = {
  id: string;
  featured: boolean;
  eyebrow: string;
  title: string;
  body: string;
  /** Static price label when amount is not countable */
  price: { monthly: string; annual: string };
  /** When set, price tweens between monthly/annual on billing toggle */
  amount?: { monthly: number; annual: number };
  period: string;
  perks: string[];
  ctaKind: PricingCtaKind;
};

export const pricingPlans: PricingPlan[] = [
  {
    id: "pilot",
    featured: false,
    eyebrow: "Free",
    title: "Pilot",
    body: "Connect a wallet, set a plan, and watch recommendations — you approve every spend.",
    price: { monthly: "$0", annual: "$0" },
    period: "forever",
    perks: ["Decision log", "Manual approvals", "Wallet connect"],
    ctaKind: "free",
  },
  {
    id: "agent",
    featured: true,
    eyebrow: "Most popular",
    title: "Agent",
    body: "Auto-trade under your limit, with full research and news scores under your spend rules.",
    price: { monthly: "$29", annual: "$24" },
    amount: { monthly: 29, annual: 24 },
    period: "/mo",
    perks: [
      "Auto-trade under limit",
      "Research + news scores",
      "Spend controls",
    ],
    ctaKind: "trial",
  },
  {
    id: "team",
    featured: false,
    eyebrow: "Teams",
    title: "Team",
    body: "Custom limits, multi-wallet support, and onboarding for larger setups.",
    price: { monthly: "Talk", annual: "Talk" },
    period: "to us",
    perks: ["Custom spend rules", "Multi-wallet support", "Dedicated help"],
    ctaKind: "contact",
  },
];
