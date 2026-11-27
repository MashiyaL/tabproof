/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHAIN_ID?: string;
  readonly VITE_CONTRACT_ADDRESS?: string;
  readonly VITE_RPC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Minimal EIP-1193 surface of an injected browser wallet. */
interface EthereumProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  chainId?: string;
  on?(event: string, handler: (...args: never[]) => void): void;
  removeListener?(event: string, handler: (...args: never[]) => void): void;
}

interface Window {
  ethereum?: EthereumProvider;
}
