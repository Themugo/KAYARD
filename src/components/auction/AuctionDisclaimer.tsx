import React from 'react';
import { Shield, Info, Building2, CreditCard, Gavel } from 'lucide-react';
import { Card } from '../ui/Card';

export interface AuctionDisclaimerProps {
  variant?: 'compact' | 'standard' | 'full';
  showIcon?: boolean;
  className?: string;
}

/**
 * Auction Disclaimer Component
 *
 * This component displays the official KAYARD auction disclaimer to ensure
 * complete transparency about the marketplace's role.
 *
 * Key points:
 * - KAYARD is a technology marketplace, not an auction organizer
 * - Auction organizers conduct auctions independently
 * - All payments go directly to the organizer
 * - KAYARD provides technology tools, not payment services
 */
export const AuctionDisclaimer: React.FC<AuctionDisclaimerProps> = ({
  variant = 'standard',
  showIcon = true,
  className = '',
}) => {
  // Compact variant - single line
  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-2 px-3 py-2 bg-[#F3FAF9] border border-[#D7E7E4] rounded-lg ${className}`}>
        {showIcon && <Shield className="w-4 h-4 text-[#176B87] flex-shrink-0" />}
        <span className="text-xs text-[#0E4655] font-medium">
          Auctions conducted by verified organizers • Final settlement follows the published auction rule
        </span>
      </div>
    );
  }

  // Full variant - detailed card
  if (variant === 'full') {
    return (
      <Card className={`p-6 bg-gradient-to-r from-[#F3FAF9] to-[#F6FAF9] border border-[#D7E7E4] ${className}`}>
        <div className="flex items-start gap-4">
          {showIcon && (
            <div className="w-12 h-12 rounded-full bg-[#DDF4F0] flex items-center justify-center flex-shrink-0">
              <Shield className="w-6 h-6 text-[#176B87]" />
            </div>
          )}
          <div className="flex-1 space-y-4">
            <div>
              <h4 className="font-black text-[#176B87] text-lg mb-2">
                Auction Transparency Notice
              </h4>
              <p className="text-sm text-[#12576D] leading-relaxed">
                Every auction published on KAYARD KE is independently conducted by the verified
                Auction Organizer displayed on each listing. KAYARD KE provides the digital marketplace
                and auction technology tools.
              </p>
            </div>

            {/* Key Points */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex items-start gap-3 p-3 bg-white rounded-lg border border-[#D7E7E4]">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center flex-shrink-0">
                  <Building2 className="w-4 h-4 text-emerald-600" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#12576D] mb-1">Auction Organizer</p>
                  <p className="text-xs text-[#64748B]">
                    Each auction is independently conducted by the verified organizer displayed on the listing.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 bg-white rounded-lg border border-[#D7E7E4]">
                <div className="w-8 h-8 rounded-lg bg-[#DDF4F0] flex items-center justify-center flex-shrink-0">
                  <CreditCard className="w-4 h-4 text-[#176B87]" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#12576D] mb-1">Payment Recipient</p>
                  <p className="text-xs text-[#64748B]">
                    Bid security deposits and final vehicle settlement follow the published organizer payment instructions and settlement mode.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 bg-white rounded-lg border border-[#D7E7E4]">
                <div className="w-8 h-8 rounded-lg bg-[#DDF4F0] flex items-center justify-center flex-shrink-0">
                  <Gavel className="w-4 h-4 text-[#176B87]" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#12576D] mb-1">KAYARD KE's Role</p>
                  <p className="text-xs text-[#64748B]">
                    Digital marketplace, bidder registration, live auction technology, and auction management tools.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 bg-white rounded-lg border border-[#D7E7E4]">
                <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center flex-shrink-0">
                  <Shield className="w-4 h-4 text-red-600" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#12576D] mb-1">KAYARD KE Does NOT</p>
                  <p className="text-xs text-[#64748B]">
                    Receive bid security deposits or vehicle purchase payments from buyers.
                  </p>
                </div>
              </div>
            </div>

            {/* Important Notice */}
            <div className="p-4 bg-[#176B87]/5 rounded-lg border border-[#176B87]/20">
              <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-[#176B87] flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-[#176B87] mb-1">
                    Important Payment Information
                  </p>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Final vehicle payments and bid security follow the payment recipient and settlement mode published
                    for this auction. KAYARD KE's bid-confirmation payment is a separate platform transaction; where escrow
                    is selected, custody funding follows the controlled escrow workflow.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  // Standard variant - default
  return (
    <div className={`p-4 bg-[#F6FAF9] border border-[#D7E7E4] rounded-xl ${className}`}>
      <div className="flex items-start gap-3">
        {showIcon && (
          <div className="w-10 h-10 rounded-lg bg-[#DDF4F0] flex items-center justify-center flex-shrink-0">
            <Shield className="w-5 h-5 text-[#176B87]" />
          </div>
        )}
        <div className="flex-1">
          <h4 className="font-bold text-[#176B87] mb-2">
            Auction Disclaimer
          </h4>
          <div className="space-y-2 text-sm text-[#64748B]">
            <p>
              Every auction on KAYARD KE is independently conducted by the verified Auction Organizer
              shown on each listing.
            </p>
            <p>
              <strong>Bid Security deposits and final vehicle settlement follow the Auction Organizer's
              published payment and settlement instructions.</strong> A separate nominal bid-confirmation M-Pesa
              payment may be required when you submit a bid.
            </p>
            <p className="text-xs text-[#64748B]">
              KAYARD KE provides the digital marketplace, bidder registration, live auction technology,
              digital certificates and auction management tools. Final vehicle settlement follows the
              published direct or escrow mode.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// Inline version for forms and modals
export const AuctionDisclaimerInline: React.FC<{ className?: string }> = ({ className }) => (
  <div className={`flex items-center gap-2 px-3 py-2 bg-[#F3FAF9] border border-[#D7E7E4] rounded-lg ${className}`}>
    <Shield className="w-4 h-4 text-[#176B87] flex-shrink-0" />
    <span className="text-xs text-[#0E4655]">
      Final settlement follows the published auction payment rule
    </span>
  </div>
);

export default AuctionDisclaimer;
