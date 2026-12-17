import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";

export function PublicFooter() {
  return (
    <footer className="border-t border-cream-200 bg-cream-100/70">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <BrandMark />
          <p className="mt-4 max-w-sm text-sm leading-6 text-ink-500">
            A community donation coordination platform that connects donors,
            collection centres, shelters and volunteers from pledge to confirmed
            delivery.
          </p>
          <p className="mt-4 text-xs text-ink-500">
            Development preview. All sample centres and shelters are demo data,
            not confirmed partners.
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">
            Explore
          </p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <Link
                href="/about"
                className="text-ink-700 hover:text-forest-800"
              >
                About Blanket Run
              </Link>
            </li>
            <li>
              <Link
                href="/how-it-works"
                className="text-ink-700 hover:text-forest-800"
              >
                How it works
              </Link>
            </li>
            <li>
              <Link
                href="/contact"
                className="text-ink-700 hover:text-forest-800"
              >
                Contact
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">
            Participate
          </p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <Link
                href="/register"
                className="text-ink-700 hover:text-forest-800"
              >
                Create an account
              </Link>
            </li>
            <li>
              <Link
                href="/login"
                className="text-ink-700 hover:text-forest-800"
              >
                Sign in
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-cream-200">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            © {new Date().getFullYear()} Blanket Run. Blankets and jackets only.
            No payments or cash donations.
          </p>
          <p>Built for community collection points and shelters.</p>
        </div>
      </div>
    </footer>
  );
}
