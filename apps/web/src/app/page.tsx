import Link from "next/link";

const actions = [
  {
    title: "Donate blankets or jackets",
    description:
      "Pledge items and take them to a participating collection centre.",
  },
  {
    title: "Request essential items",
    description:
      "Shelters can request verified stock for the people they support.",
  },
  {
    title: "Volunteer for delivery",
    description: "Help transport allocated donations to their destination.",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen px-6 py-16 sm:px-10">
      <section className="mx-auto max-w-5xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-700">
          Community donation network
        </p>

        <h1 className="mt-5 max-w-3xl text-5xl font-bold tracking-tight sm:text-6xl">
          Warmth reaches further when we work together.
        </h1>

        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">
          Blanket Run connects donors, collection centres, shelters and
          volunteers so that essential winter items reach people who need them.
        </p>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {actions.map((action) => (
            <article
              key={action.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <h2 className="text-xl font-semibold">{action.title}</h2>
              <p className="mt-3 leading-7 text-slate-600">
                {action.description}
              </p>
            </article>
          ))}
        </div>

        <p className="mt-10 text-sm text-slate-500">
          Early development preview · No real donations or partner organisations
          are connected yet.
        </p>
      </section>
    </main>
  );
}
