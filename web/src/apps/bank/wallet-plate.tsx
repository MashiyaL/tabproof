/**
 * The wallet plate under the house plaque.
 *
 * It is the one place the book says out loud who is connected and where, and
 * the only way out of the counter. The demonstration is marked with parchment
 * rather than brass, so a demo book can never be mistaken for a live one.
 */

import { useNavigate } from 'react-router-dom';

import { chainInfo, runtimeConfig } from '../../lib/chain';
import { shortAddress } from '../../lib/format';
import {
  disconnectWallet,
  leaveBook,
  switchWalletNetwork,
  useWallet,
} from '../../lib/wallet';
import type { LedgerMode } from './utils';

export function WalletPlate({ mode }: { mode: LedgerMode }) {
  const wallet = useWallet();
  const navigate = useNavigate();
  const config = runtimeConfig();

  if (mode === 'demo') {
    return (
      <div className="bk-walletplate bk-walletplate--demo" data-testid="wallet-plate">
        <span className="bk-smallcaps">the demonstration book</span>
        <span className="bk-walletplate__where">no wallet, no network</span>
        <button
          type="button"
          className="bk-walletplate__link"
          onClick={() => {
            leaveBook();
            navigate('/');
          }}
          data-testid="leave-book"
        >
          leave the book
        </button>
      </div>
    );
  }

  const wrong = wallet.status === 'wrong-network';
  const connectedNetwork = wallet.chainId === null ? null : chainInfo(wallet.chainId);

  async function disconnect() {
    await disconnectWallet();
    navigate('/');
  }

  return (
    <div
      className={`bk-walletplate${wrong ? ' is-wrong' : ''}`}
      data-testid="wallet-plate"
      data-state={wrong ? 'wrong-network' : 'connected'}
    >
      <div className="bk-walletplate__who">
        <span className="bk-smallcaps">the wallet at this counter</span>
        <span className="bk-walletplate__addr" data-testid="wallet-address">
          {shortAddress(wallet.account, 8, 6)}
        </span>
      </div>
      <div className="bk-walletplate__where">
        <span className="bk-walletplate__net" data-testid="wallet-network">
          {wrong && connectedNetwork ? connectedNetwork.name : config.chain.name}
        </span>
        <span className="bk-walletplate__note">
          {wrong ? wallet.error ?? `TabProof runs on ${wallet.target.name}.` : 'the live contract'}
        </span>
      </div>
      <div className="bk-walletplate__actions">
        {wrong ? (
          <button
            type="button"
            className="bk-walletplate__link bk-walletplate__link--switch"
            onClick={() => void switchWalletNetwork()}
            data-testid="wallet-switch"
          >
            switch to {wallet.target.shortName}
          </button>
        ) : null}
        <button
          type="button"
          className="bk-walletplate__link"
          onClick={() => void disconnect()}
          data-testid="wallet-disconnect"
        >
          disconnect
        </button>
      </div>
    </div>
  );
}
