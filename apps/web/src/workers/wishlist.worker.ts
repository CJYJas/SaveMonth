import {
  optimiseWishlist,
  type Plan,
  type Setup,
  type WishlistItem,
  type WishlistOptions,
  type WishlistResult,
} from "@safemonth/core";

export interface WishlistWorkerRequest {
  requestId: number;
  setup: Setup;
  plans: readonly Plan[];
  items: readonly WishlistItem[];
  options: WishlistOptions;
}

export interface WishlistWorkerResponse {
  requestId: number;
  result: WishlistResult;
}

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WishlistWorkerRequest>) => void) | null;
  postMessage: (message: WishlistWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<WishlistWorkerRequest>) => {
  const { requestId, setup, plans, items, options } = event.data;
  const result = optimiseWishlist(setup, plans, items, options);
  workerScope.postMessage({ requestId, result });
};
