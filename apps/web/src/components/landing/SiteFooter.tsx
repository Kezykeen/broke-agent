import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../brand/Logo";
// import { Button } from "../ui/Button";
// import { Input } from "../ui/Input";
import { footerNav, socialLinks, type SocialLabel } from "../../data/landing";

const socialIcons: Record<SocialLabel, ReactNode> = {
  X: (
    <svg
      viewBox="0 0 24 24"
      className="size-3.5"
      aria-hidden
      fill="currentColor"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.742l7.727-8.832L1.254 2.25H8.08l4.713 5.71 5.451-5.71Zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  ),
  GitHub: (
    <svg
      viewBox="0 0 24 24"
      className="size-3.5"
      aria-hidden
      fill="currentColor"
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  ),
  Discord: (
    <svg
      viewBox="0 0 24 24"
      className="size-3.5"
      aria-hidden
      fill="currentColor"
    >
      <path d="M20.317 4.37a19.8 19.8 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.3 18.3 0 0 0-5.487 0 12.6 12.6 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.7 19.7 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.08.08 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.8 19.8 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  ),
};

export function SiteFooter() {
  // const [email, setEmail] = useState("");
  // const [subscribed, setSubscribed] = useState(false);

  // function handleSubscribe(e: FormEvent) {
  //   e.preventDefault();
  //   if (!email.trim()) return;
  //   setSubscribed(true);
  // }

  return (
    <footer id="footer" className="border-t border-border bg-surface-sunken">
      <div className="mx-auto max-w-[1120px] px-5 py-12 sm:px-6 md:py-14">
        <div className="grid gap-10 lg:grid-cols-[1.35fr_1fr_1fr_1fr]">
          <div>
            <a
              href="#top"
              className="inline-flex"
              aria-label="Broke-Agent home"
            >
              <Logo />
            </a>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-fg-soft">
              Broke-Agent researches companies, filters noisy news, and trades
              stocks on Base — only inside the risk and spend limits you set.
            </p>
            <div className="mt-5 flex items-center gap-2">
              {socialLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={item.label}
                  className="footer-social grid size-8 place-items-center rounded-[8px] border border-border bg-bg text-fg-soft hover:border-brand/40 hover:bg-brand-softest hover:text-brand"
                >
                  {socialIcons[item.label]}
                </a>
              ))}
            </div>
          </div>

          {footerNav.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-fg-disabled">
                {col.title}
              </p>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.href.startsWith("/") ? (
                      <Link
                        to={link.href}
                        className="text-sm text-fg-soft transition-colors hover:text-fg"
                      >
                        {link.label}
                      </Link>
                    ) : (
                      <a
                        href={link.href}
                        className="text-sm text-fg-soft transition-colors hover:text-fg"
                      >
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 border-t border-border pt-8">
          {/* <form
            onSubmit={handleSubscribe}
            className="flex flex-col gap-4 rounded-[12px] border border-border bg-bg p-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:p-5"
          >
            <div className="min-w-0 sm:max-w-sm">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-fg-disabled">
                Product updates
              </p>
              <p className="mt-1.5 text-sm text-fg-soft">
                Release notes, new features, and open-beta announcements. No
                spam.
              </p>
            </div>
            {subscribed ? (
              <p className="animate-fade-in text-sm font-medium text-brand">
                You&apos;re on the list.
              </p>
            ) : (
              <div className="flex w-full flex-col gap-2 sm:max-w-md sm:flex-row sm:items-center">
                <label htmlFor="footer-email" className="sr-only">
                  Email for product updates
                </label>
                <Input
                  id="footer-email"
                  type="email"
                  required
                  aria-label="Email address"
                  placeholder="you@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 flex-1"
                />
                <Button type="submit" className="sm:shrink-0">
                  Subscribe
                </Button>
              </div>
            )}
          </form> */}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-fg-disabled">
            <p>© {new Date().getFullYear()} Broke-Agent</p>
            <p>
              Built on <span className="text-fg-soft">Base</span>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
