// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TabProof} from "../src/TabProof.sol";

/// @notice Drives random sequences of trader, supplier and finder actions.
contract TabProofHandler is Test {
    TabProof public immutable tp;

    uint256 private constant MAX_TABS = 16;

    uint256[3] private traderKeys = [uint256(0xC0FFEE), uint256(0xBEEF), uint256(0xF00D)];
    address[3] public traders;
    address[3] public suppliers;
    address[3] public finders;
    bytes32[] public tabIds;

    mapping(address => uint256) private keyOf;

    uint256 public ghostRedeems;
    uint256 public ghostRejectedRedemptions;
    uint256 public ghostTopUps;
    uint256 public ghostSlashes;
    uint256 public ghostCloseRequests;
    uint256 public ghostWithdrawals;

    constructor(TabProof _tp) {
        tp = _tp;
        for (uint256 i; i < 3; ++i) {
            traders[i] = vm.addr(traderKeys[i]);
            keyOf[traders[i]] = traderKeys[i];
            suppliers[i] = makeAddr(string.concat("inv-supplier-", vm.toString(i)));
            finders[i] = makeAddr(string.concat("inv-finder-", vm.toString(i)));
            vm.deal(traders[i], 1_000 ether);
        }
        vm.deal(address(this), 100_000 ether);
    }

    /// @dev The handler is the reporter in scripted runs, so it must accept the finder fee.
    receive() external payable {}

    function tabCount() external view returns (uint256) {
        return tabIds.length;
    }

    function openTab(uint256 traderSeed, uint128 bondSeed) external {
        if (tabIds.length >= MAX_TABS) return;
        address trader = traders[traderSeed % traders.length];
        uint256 bond = bound(bondSeed, tp.MIN_BOND(), 5 ether);
        vm.prank(trader);
        try tp.openTab{value: bond}() returns (bytes32 tabId) {
            tabIds.push(tabId);
        } catch {}
    }

    function topUp(uint256 tabSeed, uint128 amountSeed) external {
        (bytes32 tabId, TabProof.Tab memory t, bool live) = _liveTab(tabSeed);
        if (!live) return;
        uint256 amount = bound(amountSeed, 1, 5 ether);
        vm.prank(t.trader);
        try tp.topUp{value: amount}(tabId) {
            ++ghostTopUps;
        } catch {}
    }

    function redeem(uint256 tabSeed, uint256 supplierSeed, uint128 amountSeed) external {
        (bytes32 tabId, TabProof.Tab memory t, bool live) = _liveTab(tabSeed);
        if (!live) return;
        uint128 remaining = t.bond - t.paidOut;
        if (remaining == 0) return;

        uint128 amount = uint128(bound(amountSeed, 1, remaining));
        uint128 runningTotal = t.lastRunningTotal + amount;
        if (runningTotal > t.bond) runningTotal = t.bond;

        TabProof.Voucher memory voucher =
            TabProof.Voucher({
                tabId: tabId,
                number: t.lastNumber + 1,
                amount: amount,
                runningTotal: runningTotal,
                supplier: suppliers[supplierSeed % suppliers.length]
            });
        bytes memory signature = _sign(t.trader, voucher);

        try tp.redeem(tabId, voucher, signature) {
            ++ghostRedeems;
        } catch {
            ++ghostRejectedRedemptions;
        }
    }

    function reportEquivocation(uint256 tabSeed, uint256 supplierSeedA, uint256 supplierSeedB) external {
        (bytes32 tabId, TabProof.Tab memory t, bool live) = _liveTab(tabSeed);
        if (!live) return;

        uint64 number = t.lastNumber + 1;
        TabProof.Voucher memory a = TabProof.Voucher({
            tabId: tabId,
            number: number,
            amount: 1 ether,
            runningTotal: 1 ether,
            supplier: suppliers[supplierSeedA % suppliers.length]
        });
        TabProof.Voucher memory b = TabProof.Voucher({
            tabId: tabId,
            number: number,
            amount: 2 ether,
            runningTotal: 2 ether,
            supplier: suppliers[supplierSeedB % suppliers.length]
        });

        try tp.reportEquivocation(tabId, a, _sign(t.trader, a), b, _sign(t.trader, b)) {
            ++ghostSlashes;
        } catch {}
    }

    function requestClose(uint256 tabSeed) external {
        (bytes32 tabId, TabProof.Tab memory t, bool live) = _liveTab(tabSeed);
        if (!live) return;
        vm.prank(t.trader);
        try tp.requestClose(tabId) {
            ++ghostCloseRequests;
        } catch {}
    }

    function withdrawRemainder(uint256 tabSeed) external {
        (bytes32 tabId, TabProof.Tab memory t, bool live) = _liveTab(tabSeed);
        if (!live) return;
        vm.prank(t.trader);
        try tp.withdrawRemainder(tabId) {
            ++ghostWithdrawals;
        } catch {}
    }

    function passTime(uint256 secondsSeed) external {
        vm.warp(block.timestamp + bound(secondsSeed, 1, 2 hours));
    }

    function _liveTab(uint256 seed) private view returns (bytes32 tabId, TabProof.Tab memory t, bool live) {
        if (tabIds.length == 0) return (bytes32(0), t, false);
        tabId = tabIds[seed % tabIds.length];
        t = tp.getTab(tabId);
        live = !t.slashed && !t.settled;
    }

    function _sign(address trader, TabProof.Voucher memory voucher) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(keyOf[trader], tp.hashVoucher(voucher));
        return abi.encodePacked(r, s, v);
    }
}

/// @notice Invariants: the bond always covers what has been paid and what is still owed.
contract TabProofInvariantTest is Test {
    TabProof internal tp;
    TabProofHandler internal handler;

    function setUp() public {
        tp = new TabProof(0.1 ether, 10 minutes, 200);
        handler = new TabProofHandler(tp);

        bytes4[] memory selectors = new bytes4[](7);
        selectors[0] = TabProofHandler.openTab.selector;
        selectors[1] = TabProofHandler.topUp.selector;
        selectors[2] = TabProofHandler.redeem.selector;
        selectors[3] = TabProofHandler.reportEquivocation.selector;
        selectors[4] = TabProofHandler.requestClose.selector;
        selectors[5] = TabProofHandler.withdrawRemainder.selector;
        selectors[6] = TabProofHandler.passTime.selector;

        targetContract(address(handler));
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    /// @notice No tab ever pays out more than it holds.
    function invariant_paidOutNeverExceedsBond() public view {
        uint256 n = handler.tabCount();
        for (uint256 i; i < n; ++i) {
            TabProof.Tab memory t = tp.getTab(handler.tabIds(i));
            assertLe(t.paidOut, t.bond, "paidOut must never exceed bond");
            assertLe(t.lastRunningTotal, t.bond, "running total must stay inside the bond");
        }
    }

    /// @notice The contract's balance covers every live tab's remaining obligation.
    function invariant_contractBalanceCoversObligations() public view {
        uint256 owed;
        uint256 n = handler.tabCount();
        for (uint256 i; i < n; ++i) {
            TabProof.Tab memory t = tp.getTab(handler.tabIds(i));
            if (!t.slashed && !t.settled) owed += t.bond - t.paidOut;
            if (!t.slashed && !t.settled) {
                assertTrue(tp.redemptionAllowed(handler.tabIds(i)), "a live tab must allow redemption");
            } else {
                assertFalse(tp.redemptionAllowed(handler.tabIds(i)), "a dead tab must refuse redemption");
            }
        }
        assertGe(address(tp).balance, owed, "contract balance must cover all live obligations");
        assertEq(address(tp).balance, owed, "bond accounting must be exact: no stranded funds");
    }

    /// @notice A scripted run through the same handler proves the campaign is not vacuous.
    function test_handlerExercisesTheNarrative() public {
        handler.openTab(0, 2 ether);
        assertEq(handler.tabCount(), 1);

        handler.redeem(0, 0, 1 ether);
        assertEq(handler.ghostRedeems(), 1, "handler must be able to redeem");

        handler.topUp(0, 1 ether);
        assertEq(handler.ghostTopUps(), 1);

        handler.reportEquivocation(0, 1, 2);
        assertEq(handler.ghostSlashes(), 1, "handler must be able to prove equivocation");

        handler.openTab(1, 2 ether);
        handler.requestClose(1);
        assertEq(handler.ghostCloseRequests(), 1);
        handler.withdrawRemainder(1);
        assertEq(handler.ghostWithdrawals(), 0, "grace window must block the early withdrawal");
        handler.passTime(1 hours);
        handler.withdrawRemainder(1);
        assertEq(handler.ghostWithdrawals(), 1);

        invariant_paidOutNeverExceedsBond();
        invariant_contractBalanceCoversObligations();
    }
}
