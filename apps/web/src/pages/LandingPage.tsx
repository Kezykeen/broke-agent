import {
  AnnouncementBar,
  CtaSection,
  FeaturesSection,
  HeroSection,
  HowItWorksSection,
  IntegrationsMarquee,
  OutcomesSection,
  PricingSection,
  SiteFooter,
  SiteHeader,
  StoriesSection,
} from '../components/landing'

export function LandingPage() {
  return (
    <div className="h-full min-h-full overflow-y-auto overscroll-contain bg-bg text-fg">
      <AnnouncementBar />
      <SiteHeader />
      <main id="marketing-main">
        <HeroSection />
        <IntegrationsMarquee />
        <FeaturesSection />
        <HowItWorksSection />
        <OutcomesSection />
        <StoriesSection />
        <PricingSection />
        <CtaSection />
      </main>
      <SiteFooter />
    </div>
  )
}
