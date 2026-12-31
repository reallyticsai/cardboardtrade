import Image from "next/image";

/** Slim photo banner at the top of the console home. `children` sits at the right, for example the alert bell. */
export default function Banner({ title, sub, children }: { title: string; sub: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="relative z-20 mb-6 flex min-h-28 items-center justify-between gap-4 rounded-[12px] px-5 py-5 text-white sm:min-h-32 sm:px-7">
      <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[12px] bg-ink">
        <Image src="/img/hero-warehouse.jpg" alt="" fill sizes="(min-width: 1024px) 1200px, 100vw" loading="eager" fetchPriority="high" className="object-cover object-[50%_62%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/90 via-ink/75 to-ink/45" />
      </div>
      <div className="relative min-w-0">
        <h2 className="text-[1.5rem] leading-tight sm:text-[1.75rem]">{title}</h2>
        <p className="mt-1.5 text-[13px] text-white/80 sm:text-sm">{sub}</p>
      </div>
      {children && <div className="relative shrink-0">{children}</div>}
    </header>
  );
}
