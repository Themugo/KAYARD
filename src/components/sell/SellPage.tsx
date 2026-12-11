import { Navigate } from 'react-router-dom';

/**
 * Compatibility entry for older imports. KAYARD has one canonical seller
 * workspace at `/?nav=dashboard&section=create-listing`; keep every Sell Cars entry point on
 * that real onboarding flow rather than maintaining a second form that only
 * simulated success locally and never created an account or listing.
 */
export const SellPage = () => <Navigate to="/?nav=dashboard&section=create-listing" replace />;

export default SellPage;
