import { useLocalSearchParams, useRouter } from 'expo-router';

import { BuyBrowser } from '../../browser/BuyBrowser';
import { listingUrl } from '../../browser/urls';
import { FullScreenError } from '../../ui/FullScreenError';

/** Presented as a modal sheet; swiping it down returns to the dig. */
export default function BuyScreen() {
  const { listingId } = useLocalSearchParams<{ listingId: string }>();
  const router = useRouter();
  const url = listingUrl(listingId);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!url) return <FullScreenError title="Listing not found" actionLabel="Close" onAction={close} />;
  return <BuyBrowser url={url} onClose={close} />;
}
