// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {TabProof} from "../src/TabProof.sol";

/// @notice Deploys TabProof.
///
/// Environment overrides (all optional):
///   MIN_BOND        minimum bond in wei        (default 0.01 ether)
///   CLOSE_GRACE     close grace in seconds     (default 600 = 10 minutes)
///   FINDER_FEE_BPS  equivocation finder fee    (default 200 = 2%)
///
/// Example:
///   forge script script/Deploy.s.sol --rpc-url $FUJI_RPC_URL \
///     --account tabproof-deployer --password-file ~/.foundry/tabproof-deployer.pass --broadcast
contract Deploy is Script {
    uint256 internal constant DEFAULT_MIN_BOND = 0.01 ether;
    uint256 internal constant DEFAULT_CLOSE_GRACE = 10 minutes;
    uint256 internal constant DEFAULT_FINDER_FEE_BPS = 200;

    function run() external returns (TabProof tab) {
        uint128 minBond = uint128(vm.envOr("MIN_BOND", DEFAULT_MIN_BOND));
        uint64 closeGrace = uint64(vm.envOr("CLOSE_GRACE", DEFAULT_CLOSE_GRACE));
        uint16 finderFeeBps = uint16(vm.envOr("FINDER_FEE_BPS", DEFAULT_FINDER_FEE_BPS));

        vm.startBroadcast();
        tab = new TabProof(minBond, closeGrace, finderFeeBps);
        vm.stopBroadcast();

        console2.log("TabProof deployed at", address(tab));
        console2.log("  chainId       ", block.chainid);
        console2.log("  MIN_BOND (wei) ", minBond);
        console2.log("  CLOSE_GRACE (s)", closeGrace);
        console2.log("  FINDER_FEE_BPS ", finderFeeBps);
    }
}
