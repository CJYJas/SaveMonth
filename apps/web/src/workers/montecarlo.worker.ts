import {
  type MonteCarloOptions,
  type MonteCarloResult,
  type Plan,
  type Purchase,
  runMonteCarlo,
  type Setup,
} from "@safemonth/core";

export interface MonteCarloWorkerRequest {
  requestId: number;
  setup: Setup;
  plans: readonly Plan[];
  purchase?: Purchase;
  options?: MonteCarloOptions;
}

export interface MonteCarloWorkerResponse {
  requestId: number;
  result: MonteCarloResult;
}

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<MonteCarloWorkerRequest>) => void) | null;
  postMessage: (message: MonteCarloWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<MonteCarloWorkerRequest>) => {
  const { requestId, setup, plans, purchase, options } = event.data;
  const result = runMonteCarlo(setup, plans, purchase, options);
  workerScope.postMessage({ requestId, result });
};
