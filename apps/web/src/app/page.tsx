import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-cream-50 px-4 py-16">
      <div className="w-full max-w-xl rounded-3xl border border-cream-200 bg-white p-8 text-center shadow-[var(--shadow-card)] sm:p-12">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <h1 className="mt-8 text-4xl font-semibold text-forest-900">
          Welcome to Blanket Run
        </h1>
        <p className="mt-4 text-base leading-7 text-ink-600">
          Create an account or sign in to manage your donations and deliveries.
        </p>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <Link href="/register" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-forest-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-forest-800">
            Create account
          </Link>
          <Link href="/login" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-forest-300 px-6 py-3 text-sm font-semibold text-forest-800 transition-colors hover:bg-forest-50">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
