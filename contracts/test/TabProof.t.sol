// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TabProof} from "../src/TabProof.sol";

/// @notice Unit and fuzz tests for TabProof.
contract TabProofTest is Test {
    TabProof internal tp;

    uint256 internal constant TRADER_KEY = 0xA11CE;
    uint256 internal constant OTHER_KEY = 0xB0B;
    address internal trader;
    address internal otherSigner;
    address internal supplierA;
    address internal supplierB;
    address internal supplierC;
    address internal finder;

    uint128 internal constant MIN_BOND = 0.1 ether;
    uint64 internal constant GRACE = 10 minutes;
    uint16 internal constant FEE_BPS = 200;
    uint128 internal constant BOND = 10 ether;

    bytes32 internal constant SECP256K1_N_DIV_2 =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;
    uint256 internal constant SECP256K1_N =
        0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    function setUp() public {
        tp = new TabProof(MIN_BOND, GRACE, FEE_BPS);
        trader = vm.addr(TRADER_KEY);
        otherSigner = vm.addr(OTHER_KEY);
        supplierA = makeAddr("supplierA");
        supplierB = makeAddr("supplierB");
        supplierC = makeAddr("supplierC");
        finder = makeAddr("finder");
        vm.deal(trader, 1_000 ether);
        vm.deal(address(this), 1_000 ether);
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    function _voucher(bytes32 tabId, uint64 number, uint128 amount, uint128 runningTotal, address supplier)
        internal
        pure
        returns (TabProof.Voucher memory)
    {
        return TabProof.Voucher({
            tabId: tabId,
            number: number,
            amount: amount,
            runningTotal: runningTotal,
            supplier: supplier
        });
    }

    function _sign(uint256 key, TabProof.Voucher memory voucher) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, tp.hashVoucher(voucher));
        return abi.encodePacked(r, s, v);
    }

    function _split(bytes memory signature) internal pure returns (uint8 v, bytes32 r, bytes32 s) {
        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }
    }

    function _open(uint128 bond) internal returns (bytes32) {
        vm.prank(trader);
        return tp.openTab{value: bond}();
    }

    /// @dev Redeem a voucher signed by the trader.
    function _redeem(bytes32 tabId, uint64 number, uint128 amount, uint128 runningTotal, address supplier)
        internal
        returns (bytes memory)
    {
        TabProof.Voucher memory voucher = _voucher(tabId, number, amount, runningTotal, supplier);
        bytes memory signature = _sign(TRADER_KEY, voucher);
        tp.redeem(tabId, voucher, signature);
        return signature;
    }

    function _digestFor(TabProof.Voucher memory voucher, uint256 chainId, address verifyingContract)
        internal
        pure
        returns (bytes32)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Voucher(bytes32 tabId,uint64 number,uint128 amount,uint128 runningTotal,address supplier)"),
                voucher.tabId,
                voucher.number,
                voucher.amount,
                voucher.runningTotal,
                voucher.supplier
            )
        );
        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("TabProof")),
                keccak256(bytes("1")),
                chainId,
                verifyingContract
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    // ---------------------------------------------------------------------
    // Opening and topping up
    // ---------------------------------------------------------------------

    function test_openTab_locksBondAndDerivesId() public {
        bytes32 expectedId = tp.tabIdFor(trader, 0);

        vm.expectEmit(true, true, false, true, address(tp));
        emit TabProof.TabOpened(expectedId, trader, BOND);

        vm.prank(trader);
        bytes32 tabId = tp.openTab{value: BOND}();

        assertEq(tabId, expectedId, "tab id must be predictable");
        TabProof.Tab memory t = tp.getTab(tabId);
        assertEq(t.trader, trader);
        assertEq(t.bond, BOND);
        assertEq(t.paidOut, 0);
        assertEq(t.lastNumber, 0);
        assertEq(t.lastRunningTotal, 0);
        assertFalse(t.closeRequested);
        assertFalse(t.slashed);
        assertFalse(t.settled);
        assertEq(tp.tabCount(trader), 1);
        assertEq(address(tp).balance, BOND);
        assertTrue(tp.redemptionAllowed(tabId));
        assertEq(tp.remainingBond(tabId), BOND);
    }

    function test_openTab_secondTabHasDistinctId() public {
        bytes32 first = _open(BOND);
        bytes32 second = _open(BOND);
        assertTrue(first != second, "tab ids must be unique per trader");
        assertEq(second, tp.tabIdFor(trader, 1));
        assertEq(tp.tabCount(trader), 2);
        assertEq(tp.getTab(first).trader, trader);
        assertEq(tp.getTab(second).trader, trader);
    }

    function test_openTab_belowMinimumReverts() public {
        vm.expectRevert(
            abi.encodeWithSelector(TabProof.BondBelowMinimum.selector, uint256(0.05 ether), uint256(MIN_BOND))
        );
        vm.prank(trader);
        tp.openTab{value: 0.05 ether}();
    }

    function test_openTab_exactlyMinimumSucceeds() public {
        bytes32 tabId = _open(MIN_BOND);
        assertEq(tp.getTab(tabId).bond, MIN_BOND);
    }

    function test_topUp_addsToBond() public {
        bytes32 tabId = _open(BOND);
        uint128 extra = 2 ether;

        vm.expectEmit(true, true, false, true, address(tp));
        emit TabProof.TabToppedUp(tabId, trader, extra, BOND + extra);

        vm.prank(trader);
        tp.topUp{value: extra}(tabId);

        assertEq(tp.getTab(tabId).bond, BOND + extra);
        assertEq(address(tp).balance, BOND + extra);
    }

    function test_topUp_onlyTrader() public {
        bytes32 tabId = _open(BOND);
        vm.deal(finder, 1 ether);
        vm.expectRevert(abi.encodeWithSelector(TabProof.NotTrader.selector, finder, trader));
        vm.prank(finder);
        tp.topUp{value: 1 ether}(tabId);
    }

    function test_topUp_zeroAmountReverts() public {
        bytes32 tabId = _open(BOND);
        vm.expectRevert(TabProof.ZeroAmount.selector);
        vm.prank(trader);
        tp.topUp{value: 0}(tabId);
    }

    function test_topUp_beyondUint128Reverts() public {
        uint128 maxBond = type(uint128).max;
        vm.deal(trader, uint256(maxBond) + 1);
        bytes32 tabId = _open(maxBond);

        vm.expectRevert(abi.encodeWithSelector(TabProof.BondOverflow.selector, uint256(maxBond) + 1));
        vm.prank(trader);
        tp.topUp{value: 1}(tabId);
    }

    // ---------------------------------------------------------------------
    // Redeeming vouchers
    // ---------------------------------------------------------------------

    function test_redeem_paysSupplierAndAdvancesCursor() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1.5 ether, 1.5 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);
        bytes32 digest = tp.hashVoucher(voucher);

        assertEq(supplierA.balance, 0);

        vm.expectEmit(true, true, true, true, address(tp));
        emit TabProof.VoucherRedeemed(tabId, 1, supplierA, 1.5 ether, 1.5 ether, digest);

        tp.redeem(tabId, voucher, signature);

        assertEq(supplierA.balance, 1.5 ether, "supplier must be paid the voucher amount");
        TabProof.Tab memory t = tp.getTab(tabId);
        assertEq(t.lastNumber, 1);
        assertEq(t.lastRunningTotal, 1.5 ether);
        assertEq(t.paidOut, 1.5 ether);
        assertEq(tp.getVoucherHash(tabId, 1), digest);
        assertEq(tp.remainingBond(tabId), BOND - 1.5 ether);
    }

    function test_redeem_twoSuppliersInSequence() public {
        bytes32 tabId = _open(BOND);
        _redeem(tabId, 1, 1 ether, 1 ether, supplierA);
        _redeem(tabId, 2, 2 ether, 3 ether, supplierB);

        assertEq(supplierA.balance, 1 ether);
        assertEq(supplierB.balance, 2 ether);
        TabProof.Tab memory t = tp.getTab(tabId);
        assertEq(t.lastNumber, 2);
        assertEq(t.lastRunningTotal, 3 ether);
        assertEq(t.paidOut, 3 ether);
    }

    function test_redeem_thirdPartyCanSubmit() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        vm.prank(finder);
        tp.redeem(tabId, voucher, signature);

        assertEq(supplierA.balance, 1 ether, "anyone may carry a supplier's voucher to the contract");
    }

    function test_redeem_wrongSignerReverts() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(OTHER_KEY, voucher);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherNotSignedByTrader.selector, trader, otherSigner));
        tp.redeem(tabId, voucher, signature);
    }

    function test_redeem_wrongChainIdReverts() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);

        bytes32 digest = _digestFor(voucher, block.chainid + 1, address(tp));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(TRADER_KEY, digest);
        bytes memory signature = abi.encodePacked(r, s, v);

        vm.expectPartialRevert(TabProof.VoucherNotSignedByTrader.selector);
        tp.redeem(tabId, voucher, signature);
    }

    function test_redeem_wrongDeploymentReverts() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);

        bytes32 digest = _digestFor(voucher, block.chainid, address(0xDEAD));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(TRADER_KEY, digest);
        bytes memory signature = abi.encodePacked(r, s, v);

        vm.expectPartialRevert(TabProof.VoucherNotSignedByTrader.selector);
        tp.redeem(tabId, voucher, signature);
    }

    function test_redeem_wrongTabIdReverts() public {
        bytes32 tabId = _open(BOND);
        bytes32 otherTab = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(otherTab, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherTabMismatch.selector, tabId, otherTab));
        tp.redeem(tabId, voucher, signature);
    }

    function test_redeem_replayedSerialReverts() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);
        tp.redeem(tabId, voucher, signature);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherSerialNotIncreasing.selector, uint64(1), uint64(1)));
        tp.redeem(tabId, voucher, signature);
        assertEq(supplierA.balance, 1 ether, "supplier must not be paid twice");
    }

    function test_redeem_staleSerialReverts() public {
        bytes32 tabId = _open(BOND);
        _redeem(tabId, 2, 2 ether, 2 ether, supplierB);

        TabProof.Voucher memory stale = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, stale);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherSerialNotIncreasing.selector, uint64(1), uint64(2)));
        tp.redeem(tabId, stale, signature);
        assertEq(supplierA.balance, 0);
    }

    function test_redeem_runningTotalAboveBondReverts() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, BOND + 1, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        vm.expectRevert(
            abi.encodeWithSelector(TabProof.VoucherRunningTotalExceedsBond.selector, BOND + 1, BOND)
        );
        tp.redeem(tabId, voucher, signature);
    }

    function test_redeem_payoutAboveRemainingBondReverts() public {
        bytes32 tabId = _open(BOND);
        _redeem(tabId, 1, 8 ether, 8 ether, supplierA);

        TabProof.Voucher memory voucher = _voucher(tabId, 2, 3 ether, 10 ether, supplierB);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        // 10 - 8 = 2 ether remaining, so the revert reports amount 3 and remaining 2.
        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherPayoutExceedsBond.selector, 3 ether, 2 ether));
        tp.redeem(tabId, voucher, signature);
    }

    function test_redeem_zeroAmountAndSupplierRevert() public {
        bytes32 tabId = _open(BOND);

        TabProof.Voucher memory zeroAmount = _voucher(tabId, 1, 0, 1 ether, supplierA);
        bytes memory zeroAmountSig = _sign(TRADER_KEY, zeroAmount);
        vm.expectRevert(TabProof.ZeroAmount.selector);
        tp.redeem(tabId, zeroAmount, zeroAmountSig);

        TabProof.Voucher memory zeroSupplier = _voucher(tabId, 1, 1 ether, 1 ether, address(0));
        bytes memory zeroSupplierSig = _sign(TRADER_KEY, zeroSupplier);
        vm.expectRevert(TabProof.ZeroSupplier.selector);
        tp.redeem(tabId, zeroSupplier, zeroSupplierSig);
    }

    // ---------------------------------------------------------------------
    // Signature hardening
    // ---------------------------------------------------------------------

    function test_redeem_highSSignatureRejected() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }
        assertLe(uint256(s), uint256(SECP256K1_N_DIV_2), "foundry signs canonically");
        bytes32 highS = bytes32(SECP256K1_N - uint256(s));
        uint8 flippedV = v == 27 ? 28 : 27;
        bytes memory malleated = abi.encodePacked(r, highS, flippedV);

        // The malleated signature still recovers the trader, which is exactly why it must be rejected.
        assertEq(ecrecover(tp.hashVoucher(voucher), flippedV, r, highS), trader);

        vm.expectRevert(TabProof.VoucherHighS.selector);
        tp.redeem(tabId, voucher, malleated);
    }

    function test_redeem_badVRejected() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        bytes memory wrongV = signature;
        wrongV[64] = bytes1(uint8(29));
        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherBadV.selector, uint8(29)));
        tp.redeem(tabId, voucher, wrongV);

        // 0/1 style yParity is rejected too: the contract accepts only 27/28.
        bytes memory yParity = signature;
        yParity[64] = bytes1(uint8(0));
        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherBadV.selector, uint8(0)));
        tp.redeem(tabId, voucher, yParity);
    }

    function test_redeem_badLengthRejected() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherBadLength.selector, uint256(64)));
        tp.redeem(tabId, voucher, new bytes(64));
    }

    function test_redeem_zeroAddressRecoveryRejected() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory zeroSig = abi.encodePacked(bytes32(0), bytes32(0), uint8(27));

        vm.expectRevert(TabProof.VoucherZeroSigner.selector);
        tp.redeem(tabId, voucher, zeroSig);
    }

    // ---------------------------------------------------------------------
    // Reentrancy
    // ---------------------------------------------------------------------

    function test_redeem_reentrancyIsBlocked() public {
        ReentrantSupplier evil = new ReentrantSupplier(tp);
        bytes32 tabId = _open(BOND);

        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, address(evil));
        bytes memory signature = _sign(TRADER_KEY, voucher);
        evil.arm(tabId, voucher, signature);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TransferFailed.selector, address(evil), uint256(1 ether)));
        evil.attack();

        TabProof.Tab memory t = tp.getTab(tabId);
        assertEq(t.lastNumber, 0, "state must roll back with the failed payout");
        assertEq(t.paidOut, 0);
        assertEq(address(tp).balance, BOND);
    }

    // ---------------------------------------------------------------------
    // Equivocation
    // ---------------------------------------------------------------------

    function _conflict(bytes32 tabId, uint64 number)
        internal
        view
        returns (TabProof.Voucher memory a, bytes memory sigA, TabProof.Voucher memory b, bytes memory sigB)
    {
        a = _voucher(tabId, number, 3 ether, 3 ether, supplierA);
        b = _voucher(tabId, number, 3 ether, 3 ether, supplierB);
        sigA = _sign(TRADER_KEY, a);
        sigB = _sign(TRADER_KEY, b);
    }

    function test_equivocation_paysSuppliersAndFinderTraderGetsNothing() public {
        bytes32 tabId = _open(BOND);
        (TabProof.Voucher memory a, bytes memory sigA, TabProof.Voucher memory b, bytes memory sigB) =
            _conflict(tabId, 1);

        uint128 remaining = BOND; // nothing paid out yet
        uint128 fee = uint128(uint256(remaining) * FEE_BPS / 10_000); // 0.2 ether
        uint128 pot = remaining - fee; // 9.8 ether
        uint128 paidB = pot / 2;
        uint128 paidA = pot - paidB;

        uint256 traderBefore = trader.balance;

        vm.expectEmit(true, true, false, true, address(tp));
        emit TabProof.TabSlashed(tabId, finder, 1, supplierA, paidA, supplierB, paidB, fee, remaining);

        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);

        assertEq(supplierA.balance, paidA, "honest supplier A must be made whole from the bond");
        assertEq(supplierB.balance, paidB, "supplier B must be made whole from the bond");
        assertEq(finder.balance, fee, "the finder must be paid a fee");
        assertEq(trader.balance, traderBefore, "the cheating trader must receive nothing");
        assertEq(address(tp).balance, 0, "the whole bond must be distributed");

        TabProof.Tab memory t = tp.getTab(tabId);
        assertTrue(t.slashed);
        assertEq(t.paidOut, BOND);
        assertFalse(tp.redemptionAllowed(tabId));
        assertFalse(tp.canWithdrawRemainder(tabId));
    }

    function test_equivocation_sameSupplierGetsEverythingAfterFee() public {
        bytes32 tabId = _open(BOND);

        TabProof.Voucher memory a = _voucher(tabId, 7, 2 ether, 2 ether, supplierA);
        TabProof.Voucher memory b = _voucher(tabId, 7, 4 ether, 4 ether, supplierA);
        bytes memory sigA = _sign(TRADER_KEY, a);
        bytes memory sigB = _sign(TRADER_KEY, b);

        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);

        uint128 fee = uint128(uint256(BOND) * FEE_BPS / 10_000);
        assertEq(supplierA.balance, BOND - fee, "a single supplier takes the whole remainder");
        assertEq(finder.balance, fee);
    }

    function test_equivocation_paysExistingSupplierPayoutsFirst() public {
        bytes32 tabId = _open(BOND);
        // An earlier, honest voucher is paid out before the fraud is reported.
        _redeem(tabId, 1, 2 ether, 2 ether, supplierC);

        (TabProof.Voucher memory a, bytes memory sigA, TabProof.Voucher memory b, bytes memory sigB) =
            _conflict(tabId, 2);

        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);

        uint128 remaining = BOND - 2 ether;
        uint128 fee = uint128(uint256(remaining) * FEE_BPS / 10_000);
        uint128 pot = remaining - fee;
        uint128 paidB = pot / 2;

        assertEq(supplierC.balance, 2 ether, "already settled suppliers keep their money");
        assertEq(supplierA.balance, pot - paidB);
        assertEq(supplierB.balance, paidB);
        assertEq(finder.balance, fee);
        assertEq(address(tp).balance, 0);
    }

    function test_equivocation_rejectsSameVoucherTwice() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory a = _voucher(tabId, 1, 3 ether, 3 ether, supplierA);
        bytes memory sig = _sign(TRADER_KEY, a);

        bytes32 digest = tp.hashVoucher(a);
        vm.expectRevert(abi.encodeWithSelector(TabProof.EquivocationSameVoucher.selector, digest));
        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sig, a, sig);
    }

    function test_equivocation_rejectsDifferentNumbers() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory a = _voucher(tabId, 1, 3 ether, 3 ether, supplierA);
        TabProof.Voucher memory b = _voucher(tabId, 2, 3 ether, 6 ether, supplierB);
        bytes memory sigA = _sign(TRADER_KEY, a);
        bytes memory sigB = _sign(TRADER_KEY, b);

        vm.expectRevert(abi.encodeWithSelector(TabProof.EquivocationNumberMismatch.selector, uint64(1), uint64(2)));
        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);
    }

    function test_equivocation_rejectsOneInvalidSignature() public {
        bytes32 tabId = _open(BOND);
        TabProof.Voucher memory a = _voucher(tabId, 1, 3 ether, 3 ether, supplierA);
        TabProof.Voucher memory b = _voucher(tabId, 1, 3 ether, 3 ether, supplierB);
        bytes memory sigA = _sign(TRADER_KEY, a);
        bytes memory sigB = _sign(OTHER_KEY, b);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherNotSignedByTrader.selector, trader, otherSigner));
        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);
    }

    function test_equivocation_rejectsWrongTab() public {
        bytes32 tabId = _open(BOND);
        bytes32 otherTab = _open(BOND);
        TabProof.Voucher memory a = _voucher(tabId, 1, 3 ether, 3 ether, supplierA);
        TabProof.Voucher memory b = _voucher(otherTab, 1, 3 ether, 3 ether, supplierB);
        bytes memory sigA = _sign(TRADER_KEY, a);
        bytes memory sigB = _sign(TRADER_KEY, b);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherTabMismatch.selector, tabId, otherTab));
        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);
    }

    function test_equivocation_cannotBeRepeated() public {
        bytes32 tabId = _open(BOND);
        (TabProof.Voucher memory a, bytes memory sigA, TabProof.Voucher memory b, bytes memory sigB) =
            _conflict(tabId, 1);

        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySlashed.selector, tabId));
        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);
        assertEq(finder.balance, 0.2 ether, "the finder must not be paid twice");
    }

    // ---------------------------------------------------------------------
    // Close window and remainder
    // ---------------------------------------------------------------------

    function test_closeGrace_windowBlocksWithdrawalAndAllowsRedemption() public {
        bytes32 tabId = _open(BOND);
        _redeem(tabId, 1, 1 ether, 1 ether, supplierA);

        uint64 now_ = uint64(block.timestamp);
        vm.expectEmit(true, true, false, true, address(tp));
        emit TabProof.CloseRequested(tabId, trader, now_, now_ + GRACE);

        vm.prank(trader);
        tp.requestClose(tabId);

        assertEq(tp.withdrawableAt(tabId), now_ + GRACE);
        assertFalse(tp.canWithdrawRemainder(tabId));

        // The supplier can still redeem during the grace window.
        _redeem(tabId, 2, 2 ether, 3 ether, supplierB);
        assertEq(supplierB.balance, 2 ether);

        vm.warp(now_ + GRACE - 1);
        vm.expectRevert(abi.encodeWithSelector(TabProof.CloseGraceNotElapsed.selector, now_ + GRACE - 1, now_ + GRACE));
        vm.prank(trader);
        tp.withdrawRemainder(tabId);

        vm.warp(now_ + GRACE);
        assertTrue(tp.canWithdrawRemainder(tabId));
        uint128 expectedRefund = BOND - 3 ether;
        uint256 traderBefore = trader.balance;

        vm.expectEmit(true, true, false, true, address(tp));
        emit TabProof.RemainderWithdrawn(tabId, trader, expectedRefund);

        vm.prank(trader);
        tp.withdrawRemainder(tabId);

        assertEq(trader.balance, traderBefore + expectedRefund);
        assertEq(address(tp).balance, 0, "no funds may be stranded");
        TabProof.Tab memory t = tp.getTab(tabId);
        assertTrue(t.settled);
        assertEq(t.paidOut, 3 ether, "paidOut tracks supplier payouts, not the refund");
    }

    function test_close_cannotBeRequestedTwice() public {
        bytes32 tabId = _open(BOND);
        vm.startPrank(trader);
        tp.requestClose(tabId);
        vm.expectRevert(abi.encodeWithSelector(TabProof.CloseAlreadyRequested.selector, tabId));
        tp.requestClose(tabId);
        vm.stopPrank();
    }

    function test_close_onlyTrader() public {
        bytes32 tabId = _open(BOND);
        vm.expectRevert(abi.encodeWithSelector(TabProof.NotTrader.selector, finder, trader));
        vm.prank(finder);
        tp.requestClose(tabId);
    }

    function test_withdraw_unusedTabNeedsNoCloseRequest() public {
        bytes32 tabId = _open(BOND);
        uint256 traderBefore = trader.balance;

        vm.prank(trader);
        tp.withdrawRemainder(tabId);

        assertEq(trader.balance, traderBefore + BOND);
        assertTrue(tp.getTab(tabId).settled);
        assertEq(address(tp).balance, 0);
    }

    function test_withdraw_usedTabNeedsCloseRequest() public {
        bytes32 tabId = _open(BOND);
        _redeem(tabId, 1, 1 ether, 1 ether, supplierA);

        vm.expectRevert(abi.encodeWithSelector(TabProof.CloseNotRequested.selector, tabId));
        vm.prank(trader);
        tp.withdrawRemainder(tabId);
    }

    function test_withdraw_onlyTrader() public {
        bytes32 tabId = _open(BOND);
        vm.expectRevert(abi.encodeWithSelector(TabProof.NotTrader.selector, finder, trader));
        vm.prank(finder);
        tp.withdrawRemainder(tabId);
    }

    function test_withdraw_secondCallReverts() public {
        bytes32 tabId = _open(BOND);
        vm.prank(trader);
        tp.withdrawRemainder(tabId);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySettled.selector, tabId));
        vm.prank(trader);
        tp.withdrawRemainder(tabId);
    }

    function test_settledTabRejectsEveryAction() public {
        bytes32 tabId = _open(BOND);
        vm.prank(trader);
        tp.withdrawRemainder(tabId);

        TabProof.Voucher memory voucher = _voucher(tabId, 1, 1 ether, 1 ether, supplierA);
        bytes memory signature = _sign(TRADER_KEY, voucher);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySettled.selector, tabId));
        tp.redeem(tabId, voucher, signature);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySettled.selector, tabId));
        vm.prank(trader);
        tp.topUp{value: 1 ether}(tabId);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySettled.selector, tabId));
        vm.prank(trader);
        tp.requestClose(tabId);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySettled.selector, tabId));
        vm.prank(finder);
        tp.reportEquivocation(tabId, voucher, signature, voucher, signature);
    }

    function test_slashedTabRejectsEveryAction() public {
        bytes32 tabId = _open(BOND);
        (TabProof.Voucher memory a, bytes memory sigA, TabProof.Voucher memory b, bytes memory sigB) =
            _conflict(tabId, 1);
        vm.prank(finder);
        tp.reportEquivocation(tabId, a, sigA, b, sigB);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySlashed.selector, tabId));
        tp.redeem(tabId, a, sigA);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySlashed.selector, tabId));
        vm.prank(trader);
        tp.topUp{value: 1 ether}(tabId);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySlashed.selector, tabId));
        vm.prank(trader);
        tp.requestClose(tabId);

        vm.expectRevert(abi.encodeWithSelector(TabProof.TabAlreadySlashed.selector, tabId));
        vm.prank(trader);
        tp.withdrawRemainder(tabId);
    }

    function test_unknownTabReverts() public {
        bytes32 ghost = keccak256("nope");
        vm.expectRevert(abi.encodeWithSelector(TabProof.TabNotFound.selector, ghost));
        tp.getTab(ghost);
    }

    // ---------------------------------------------------------------------
    // Bounds and encoding
    // ---------------------------------------------------------------------

    function test_maxUint128BondDoesNotOverflow() public {
        uint128 max = type(uint128).max;
        vm.deal(trader, uint256(max) * 2);
        bytes32 tabId = _open(max);

        vm.deal(supplierA, 0);
        _redeem(tabId, 1, max, max, supplierA);

        assertEq(supplierA.balance, max);
        TabProof.Tab memory t = tp.getTab(tabId);
        assertEq(t.paidOut, max);
        assertEq(t.bond, max);
        assertEq(address(tp).balance, 0);
    }

    function test_domainSeparatorMatchesEip712() public view {
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("TabProof")),
                keccak256(bytes("1")),
                block.chainid,
                address(tp)
            )
        );
        assertEq(tp.domainSeparator(), expected);
    }

    function test_hashVoucherMatchesEip712() public view {
        bytes32 tabId = tp.tabIdFor(trader, 0);
        TabProof.Voucher memory voucher = _voucher(tabId, 42, 1.25 ether, 9 ether, supplierB);
        assertEq(tp.hashVoucher(voucher), _digestFor(voucher, block.chainid, address(tp)));
        assertEq(
            tp.structHash(voucher),
            keccak256(
                abi.encode(
                    keccak256(
                        "Voucher(bytes32 tabId,uint64 number,uint128 amount,uint128 runningTotal,address supplier)"
                    ),
                    tabId,
                    uint64(42),
                    uint128(1.25 ether),
                    uint128(9 ether),
                    supplierB
                )
            )
        );
    }

    function test_constructorRejectsBadConfig() public {
        vm.expectRevert(abi.encodeWithSelector(TabProof.InvalidCloseGrace.selector));
        new TabProof(MIN_BOND, 0, FEE_BPS);

        vm.expectRevert(abi.encodeWithSelector(TabProof.InvalidFinderFee.selector, uint16(1_001)));
        new TabProof(MIN_BOND, GRACE, 1_001);
    }

    // ---------------------------------------------------------------------
    // Fuzz tests
    // ---------------------------------------------------------------------

    /// @notice A supplier's balance always grows by exactly the voucher amount.
    function testFuzz_supplierBalanceDeltaEqualsAmount(uint96 amountSeed) public {
        bytes32 tabId = _open(BOND);
        uint128 amount = uint128(bound(amountSeed, 1, BOND));

        uint256 before = supplierA.balance;
        _redeem(tabId, 1, amount, amount, supplierA);

        assertEq(supplierA.balance - before, amount);
        assertEq(tp.getTab(tabId).paidOut, amount);
    }

    /// @notice paidOut can never exceed bond, whatever the amounts.
    function testFuzz_paidOutNeverExceedsBond(uint128 a, uint128 b, uint128 c) public {
        bytes32 tabId = _open(BOND);
        uint128 maxLeg = BOND / 3;
        a = uint128(bound(a, 1, maxLeg));
        b = uint128(bound(b, 1, maxLeg));
        c = uint128(bound(c, 1, maxLeg));

        _redeem(tabId, 1, a, a, supplierA);
        _redeem(tabId, 2, b, a + b, supplierB);
        _redeem(tabId, 3, c, a + b + c, supplierC);

        TabProof.Tab memory t = tp.getTab(tabId);
        assertLe(t.paidOut, t.bond);
        assertEq(t.paidOut, a + b + c);
        assertLe(address(tp).balance, BOND);
    }

    /// @notice A signature is bound to every field of the voucher.
    function testFuzz_alteredContentsNeverValidate(
        uint64 number,
        uint128 amount,
        uint128 runningTotal,
        address supplier,
        uint8 field
    ) public {
        number = uint64(bound(number, 1, type(uint64).max));
        amount = uint128(bound(amount, 1, type(uint128).max));
        runningTotal = uint128(bound(runningTotal, amount, type(uint128).max));
        vm.assume(supplier != address(0));

        bytes32 tabId = tp.tabIdFor(trader, 0);
        TabProof.Voucher memory signed = _voucher(tabId, number, amount, runningTotal, supplier);
        bytes memory signature = _sign(TRADER_KEY, signed);
        bytes32 signedDigest = tp.hashVoucher(signed);

        TabProof.Voucher memory altered = signed;
        uint8 which = field % 5;
        if (which == 0) altered.tabId = keccak256(abi.encode(signed.tabId));
        else if (which == 1) {
            altered.number = signed.number == type(uint64).max ? signed.number - 1 : signed.number + 1;
        }
        else if (which == 2) altered.amount = signed.amount == type(uint128).max ? signed.amount - 1 : signed.amount + 1;
        else if (which == 3) {
            altered.runningTotal = signed.runningTotal == type(uint128).max
                ? signed.runningTotal - 1
                : signed.runningTotal + 1;
        } else altered.supplier = address(uint160(signed.supplier) ^ 1);

        bytes32 alteredDigest = tp.hashVoucher(altered);
        assertTrue(alteredDigest != signedDigest, "every field must change the digest");

        // The original signature was made over the original contents, so pairing it
        // with the altered digest must never recover the trader.
        (uint8 v, bytes32 r, bytes32 s) = _split(signature);
        assertTrue(ecrecover(alteredDigest, v, r, s) != trader, "signature must not validate altered contents");
    }

    /// @notice Serial numbers only ever move forward.
    function testFuzz_serialsOnlyAdvance(uint8 first, uint8 second) public {
        uint64 n1 = uint64(bound(first, 1, 250)) + 1;
        uint64 n2 = uint64(bound(second, 0, n1 - 1));
        bytes32 tabId = _open(BOND);

        _redeem(tabId, n1, 1 ether, 1 ether, supplierA);
        assertEq(tp.getTab(tabId).lastNumber, n1);

        TabProof.Voucher memory stale = _voucher(tabId, n2, 1 ether, 2 ether, supplierB);
        bytes memory signature = _sign(TRADER_KEY, stale);

        vm.expectRevert(abi.encodeWithSelector(TabProof.VoucherSerialNotIncreasing.selector, n2, n1));
        tp.redeem(tabId, stale, signature);
    }
}

/// @notice A supplier contract that tries to re-enter redeem while being paid.
contract ReentrantSupplier {
    TabProof private immutable tp;
    bytes32 private tabId;
    TabProof.Voucher private voucher;
    bytes private signature;
    bool private armed;

    constructor(TabProof _tp) {
        tp = _tp;
    }

    function arm(bytes32 _tabId, TabProof.Voucher memory _voucher, bytes memory _signature) external {
        tabId = _tabId;
        voucher = _voucher;
        signature = _signature;
    }

    function attack() external {
        armed = true;
        tp.redeem(tabId, voucher, signature);
    }

    receive() external payable {
        if (armed) {
            armed = false;
            tp.redeem(tabId, voucher, signature);
        }
    }
}
