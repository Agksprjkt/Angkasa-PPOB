'use client';

import PromotionManagementPanel from '@/components/PromotionManagementPanel';

// Both surfaces are rows of the same promotions table, so the admin edits them
// with the same panel; only the placement differs.
export default function AnnouncementPopupPanel() {
  return (
    <div className="space-y-6">
      <PromotionManagementPanel placement="marquee" />
      <PromotionManagementPanel placement="popup" />
    </div>
  );
}
