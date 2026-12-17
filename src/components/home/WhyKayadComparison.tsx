import { Check, X, Shield, Award, ArrowRight } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import type { FC } from 'react';

export const WhyKayadComparison: FC = () => {
  const { navigateTo } = useMarketplace();

  const comparisonRows = [
    {
      feature: 'Seller Identity',
      traditional: 'Seller details may be limited or hard to compare',
      kayad: 'Review the seller profile and any displayed verification status',
    },
    {
      feature: 'Payment Security',
      traditional: 'Payment terms vary by seller and transaction',
      kayad: 'Escrow only where the programme and listing are eligible; review deal terms',
    },
    {
      feature: 'Vehicle History',
      traditional: 'Vehicle history may require independent verification',
      kayad: 'Review available vehicle details, documents and inspection reports',
    },
    {
      feature: 'Physical Condition',
      traditional: 'Condition may be difficult to assess from a listing alone',
      kayad: 'Arrange an independent inspection and confirm the selected scope',
    },
    {
      feature: 'Auctions & Bidding',
      traditional: 'Auction rules and bidder requirements can differ',
      kayad: 'Auction status and bid activity shown for each eligible auction',
    },
    {
      feature: 'Outstanding Debt / Liens',
      traditional: 'Ownership and encumbrance checks require care',
      kayad: 'Check ownership and encumbrance details through the appropriate official process',
    },
  ];

  return (
    <section className="py-14 sm:py-20 bg-[#0A3340] dark:bg-[#060B14] text-white border-b border-white/10 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">

        {/* Header */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-[#13B8A6] font-mono font-black text-xs uppercase tracking-wider">
            <Award className="w-4 h-4 text-[#13B8A6]" />
            <span>THE UNMATCHED KAYARD.KE SECURITY ADVANTAGE</span>
          </div>

          <h2 className="text-3xl sm:text-5xl font-black font-serif tracking-tight text-white leading-tight">
            Why Kenya Chooses KAYARD.KE
          </h2>

          <p className="text-xs sm:text-sm text-[#BDE5DE] font-sans font-medium leading-relaxed max-w-2xl mx-auto">
            See how KAYARD.KE brings vehicle listings, seller conversations, inspection options and deal information together in one marketplace.
          </p>
        </div>

        {/* Comparison Table / Matrix */}
        <div className="bg-[#176B87]/80 border border-white/15 rounded-3xl overflow-hidden shadow-2xl backdrop-blur-md">

          {/* Table Header */}
          <div className="grid grid-cols-1 md:grid-cols-3 bg-[#12576D] p-4 sm:p-6 border-b border-white/15 text-xs font-mono font-black uppercase tracking-wider text-[#BDE5DE]">
            <div className="hidden md:block text-[#94A3B8]">Marketplace Standard</div>
            <div className="text-rose-400 flex items-center gap-2">
              <X className="w-4 h-4 text-rose-500 stroke-[3]" />
              <span>Traditional Classifieds</span>
            </div>
            <div className="text-[#13B8A6] flex items-center gap-2 mt-2 md:mt-0 pt-2 md:pt-0 border-t md:border-t-0 border-white/10">
              <Shield className="w-4 h-4 text-[#13B8A6]" />
              <span>KAYARD.KE Marketplace</span>
            </div>
          </div>

          {/* Table Body Rows */}
          <div className="divide-y divide-white/10">
            {comparisonRows.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 md:grid-cols-3 p-4 sm:p-6 items-center gap-3 sm:gap-4 hover:bg-white/5 transition-colors"
              >
                {/* Feature Name */}
                <div className="font-mono font-bold text-xs sm:text-sm text-white uppercase tracking-wider">
                  {row.feature}
                </div>

                {/* Traditional */}
                <div className="flex items-start gap-2 text-xs sm:text-sm text-[#BDE5DE] font-sans">
                  <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5 stroke-[3]" />
                  <span>{row.traditional}</span>
                </div>

                {/* KAYARD.KE */}
                <div className="flex items-start gap-2 text-xs sm:text-sm text-[#13B8A6] font-sans font-bold bg-[#13B8A6]/10 p-2.5 rounded-2xl border border-[#13B8A6]/20">
                  <Check className="w-4 h-4 text-[#13B8A6] shrink-0 mt-0.5 stroke-[3]" />
                  <span>{row.kayad}</span>
                </div>
              </div>
            ))}
          </div>

        </div>

        {/* Bottom CTA */}
        <div className="text-center pt-2">
          <button
            onClick={() => navigateTo('escrow')}
            className="px-8 py-4 bg-[#13B8A6] hover:bg-[#13B8A6] text-[#176B87] font-mono font-black text-xs uppercase tracking-wider rounded-2xl inline-flex items-center gap-2 shadow-xl hover:scale-[1.02] transition-all cursor-pointer"
          >
            <span>Experience Escrow-Protected Trading</span>
            <ArrowRight className="w-4 h-4 text-[#176B87]" />
          </button>
        </div>

      </div>
    </section>
  );
};
