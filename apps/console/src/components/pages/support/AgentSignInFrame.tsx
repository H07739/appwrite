import type { ReactNode } from 'react'
import { Headset, MessageCircle, PhoneCall, Video } from 'lucide-react'
import { useT } from '@/lib/i18n/translate'

export function AgentSignInFrame({ children }: { children: ReactNode }) {
  const t = useT()

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-[#080e1b] px-4 py-6 text-white sm:px-8 sm:py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_70%_0%,#173044_0%,transparent_55%),radial-gradient(ellipse_at_0%_100%,#14293f_0%,transparent_48%)]"
      />
      <div className="mx-auto grid min-h-[calc(100dvh-5rem)] w-full max-w-[1160px] items-center">
        <div className="grid overflow-hidden rounded-[28px] border border-white/10 bg-[#0e1728] shadow-[0_32px_100px_-30px_#020617] lg:grid-cols-[1fr_1.06fr]">
          <div className="flex flex-col px-6 py-7 sm:px-12 sm:py-10 lg:px-14">
            <div className="flex w-fit items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-teal-300 text-[#0a2330]">
                <Headset aria-hidden className="size-5" />
              </span>
              <span className="text-sm font-semibold tracking-[0.02em] text-slate-200">
                Appwrite
              </span>
            </div>
            <div className="mx-auto flex w-full max-w-[385px] flex-1 flex-col justify-center py-9 sm:py-12">
              {children}
            </div>
          </div>

          <aside className="relative hidden min-h-[590px] flex-col justify-end overflow-hidden border-s border-white/10 bg-[#10243a] p-12 lg:flex xl:p-14">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_65%_28%,#28546a_0%,transparent_50%),radial-gradient(ellipse_at_30%_15%,#123e46_0%,transparent_55%),linear-gradient(155deg,transparent_25%,#0b1527_85%)]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(#ffffff0a_1px,transparent_1px),linear-gradient(90deg,#ffffff0a_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_at_50%_36%,black,transparent_72%)]"
            />
            <div
              aria-hidden
              className="absolute inset-x-0 top-[11%] mx-auto aspect-square w-[min(74%,360px)]"
            >
              <div className="absolute inset-[4%] rounded-full border border-teal-200/15" />
              <div className="absolute inset-[17%] rounded-full border border-teal-200/20" />
              <div className="absolute inset-[30%] rounded-full border border-teal-200/15" />
              <div className="absolute inset-[30%] grid place-items-center rounded-[30%] border border-teal-200/25 bg-[#16374a] shadow-[0_0_65px_#5eead44a,inset_0_0_28px_#5eead426]">
                <Headset className="size-16 text-teal-200" strokeWidth={1.35} />
              </div>
              <div className="absolute right-[7%] top-[21%] grid size-12 place-items-center rounded-2xl border border-white/15 bg-[#183d50] text-teal-200 shadow-lg">
                <MessageCircle className="size-5" />
              </div>
              <div className="absolute bottom-[18%] left-[8%] grid size-12 place-items-center rounded-2xl border border-white/15 bg-[#163348] text-sky-200 shadow-lg">
                <PhoneCall className="size-5" />
              </div>
              <div className="absolute bottom-[9%] right-[19%] grid size-10 place-items-center rounded-xl border border-white/10 bg-[#152c42] text-teal-100">
                <Video className="size-4" />
              </div>
              <span className="absolute left-[17%] top-[15%] size-2 rounded-full bg-teal-200 shadow-[0_0_16px_#5eead4]" />
              <span className="absolute bottom-[27%] right-[4%] size-2 rounded-full bg-sky-200 shadow-[0_0_16px_#7dd3fc]" />
            </div>
            <div className="relative max-w-sm">
              <h2 className="text-3xl leading-tight font-semibold">
                {t('Your support workspace')}
              </h2>
              <p className="mt-3 text-sm leading-7 text-slate-300">
                {t(
                  'Respond to customers and take voice or video calls from your assigned support center.',
                )}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}
