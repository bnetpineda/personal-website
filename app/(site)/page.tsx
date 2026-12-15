import { ArrowUpRight, Globe2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SITE, SOCIAL_LINKS } from "@/lib/constants";
import { LIGHTPHRASE } from "@/lib/data/projects";
import { Television } from "./_components/television";
import { LocalTime } from "./_components/local-time";
import { getPortfolioUsage } from "./_components/usage";

// Successful usage syncs also invalidate this page immediately.
export const revalidate = 300;

const linkedin = SOCIAL_LINKS.find(({ platform }) => platform === "linkedin")!;

export default async function Home() {
  const usage = await getPortfolioUsage();
  return (
    <>
      <Television
        name={SITE.name} role={SITE.role} projectUrl={LIGHTPHRASE.demo} profileUrl={linkedin.href}
        email={SITE.email} usage={usage}
      />
      <footer className="portfolio-footer">
        <div className="flex items-center gap-2">
          <Globe2 aria-hidden="true" className="size-4" />
          <span>Pampanga, PH</span>
          <span aria-hidden="true">·</span>
          <LocalTime />
        </div>
        <nav aria-label="Profiles and résumé" className="flex items-center gap-5 sm:gap-7">
          {SOCIAL_LINKS.filter(({ platform }) => platform === "github" || platform === "linkedin").map(
            ({ href, ariaLabel }) => (
              <Button asChild key={href} variant="studio" size="studio">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {ariaLabel} <ArrowUpRight aria-hidden="true" />
                </a>
              </Button>
            ),
          )}
          <Button asChild variant="studio" size="studio">
            <a href={SITE.resume} target="_blank" rel="noopener noreferrer">
              Résumé <ArrowUpRight aria-hidden="true" />
            </a>
          </Button>
        </nav>
      </footer>
    </>
  );
}
