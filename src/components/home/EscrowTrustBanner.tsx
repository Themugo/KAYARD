import {
  ShieldCheck,
  Lock,
  FileCheck2,
  Truck,
  CheckCircle2,
  DollarSign,
  ArrowRight,
  Shield,
  KeyRound,
  Award,
  BadgeCheck
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import type { FC } from 'react';

export const EscrowTrustBanner: FC = () => {
  const { navigateTo } = useMarketplace();

  const steps = [
    {
      step: '01',
      title: 'Agreement & Terms',
      desc: 'Review the agreed price, handover steps and terms recorded for the specific deal.',
      icon: <FileCheck2 className="w-5 h-5 text-[#176B87] group-hover:text-white transition-colors" />
    },
    {
      step: '02',
      title: 'Funding confirmation',
      desc: 'Buyer pays using the funding method shown for the deal; KAYARD.KE marks it funded once it verifies receipt.',
      icon: <Lock className="w-5 h-5 text-[#176B87] group-hover:text-white transition-colors" />
    },
    {
      step: '03',
      title: 'Independent inspection and document checks',
      desc: 'Review the available documents and arrange an independent inspection where appropriate.',
      icon: <ShieldCheck className="w-5 h-5 text-[#176B87] group-hover:text-white transition-colors" />
    },
    {
      step: '04',
      title: 'Collection & handover',
      desc: 'Collection and handover are arranged between buyer and seller.',
      icon: <Truck className="w-5 h-5 text-[#176B87] group-hover:text-white transition-colors" />
    },
    {
      step: '05',
      title: 'Buyer review',
      desc: 'Follow the acceptance and dispute steps recorded in the specific deal terms.',
      icon: <CheckCircle2 className="w-5 h-5 text-[#176B87] group-hover:text-white transition-colors" />
    },
    {
      step: '06',
      title: 'Release and settlement',
      desc: 'Release and payout follow the authorized deal process and applicable settlement timing.',
      icon: <DollarSign className="w-5 h-5 text-emerald-600 group-hover:text-white transition-colors" />
    }
  ];

  return (
    <section className="py-10 sm:py-14 bg-[#F6FAF9] text-[#176B87] relative overflow-hidden border-b border-[#D7E7E4]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-12">

        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-[#D7E7E4]">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#176B87]/10 border border-[#176B87]/20 text-[#176B87] font-mono font-black text-xs uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-[#13B8A6]" />
              <span>ESCROW ON APPROVED LISTINGS</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-black text-[#176B87] font-serif tracking-tight leading-tight">
              How an eligible escrow deal may progress
            </h2>

            <p className="text-xs sm:text-sm text-[#64748b] font-sans font-medium leading-relaxed">
              Escrow is available only when the current programme and individual listing allow it. Review the deal terms and confirmed funding status before making a payment.
            </p>
          </div>

          <button
            onClick={() => navigateTo('escrow')}
            className="shrink-0 bg-[#176B87] hover:bg-[#0A3340] text-white font-mono font-black text-xs uppercase tracking-wider rounded-2xl px-7 py-3.5 shadow-lg hover:scale-[1.02] transition-all cursor-pointer inline-flex items-center gap-2"
          >
            <span>Review escrow options</span>
            <ArrowRight className="w-4 h-4 text-[#13B8A6]" />
          </button>
        </div>

        {/* Steps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {steps.map((item, idx) => (
            <div
              key={idx}
              className="p-6 rounded-3xl bg-white border border-[#D7E7E4] shadow-xs hover:border-[#176B87] hover:shadow-xl transition-all duration-300 flex items-start gap-4 group cursor-pointer"
              onClick={() => navigateTo('escrow')}
            >
              <div className="w-10 h-10 rounded-2xl bg-[#176B87]/10 border border-[#176B87]/20 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-[#176B87] transition-all shadow-2xs group-hover:scale-105">
                {item.icon}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-black px-2.5 py-0.5 rounded-xl bg-[#176B87] text-white uppercase tracking-wider">
                    STEP {item.step}
                  </span>
                </div>

                <h3 className="text-base font-serif font-black text-[#176B87] leading-snug">
                  {item.title}
                </h3>

                <p className="text-xs text-[#64748b] font-sans font-normal leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Deal-readiness reminders */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#176B87] text-white border border-[#176B87] shadow-lg grid grid-cols-2 md:grid-cols-4 gap-4 divide-y-0 sm:divide-x divide-white/15">

          <div className="flex items-center gap-3 sm:px-2">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-[#13B8A6]" />
            </div>
            <div>
              <p className="text-xs font-mono font-black text-white uppercase">Deal-specific terms</p>
              <p className="text-[10px] text-[#BDE5DE] font-sans">Check the confirmed funding status</p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:px-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5 text-[#13B8A6]" />
            </div>
            <div>
              <p className="text-xs font-mono font-black text-white uppercase">Agreement review</p>
              <p className="text-[10px] text-[#BDE5DE] font-sans">Review the terms for each deal</p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:px-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <BadgeCheck className="w-5 h-5 text-[#13B8A6]" />
            </div>
            <div>
              <p className="text-xs font-mono font-black text-white uppercase">Ownership checks</p>
              <p className="text-[10px] text-[#BDE5DE] font-sans">Use the applicable official process</p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:px-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5 text-[#13B8A6]" />
            </div>
            <div>
              <p className="text-xs font-mono font-black text-white uppercase">Dispute process</p>
              <p className="text-[10px] text-[#BDE5DE] font-sans">Refunds only if staff approve one</p>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
};


