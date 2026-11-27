// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title TabProof
/// @notice Bonded tabs for informal traders.
///
/// A trader opens a tab by locking a bond. While the tab is open the trader pays
/// suppliers by signing EIP-712 vouchers off chain (free of gas). A supplier
/// redeems a voucher against the bond whenever they choose. Each voucher carries
/// a rising serial number and a running total, so the contract can only accept a
/// serial it has not seen before.
///
/// If the trader signs two different vouchers with the same serial, anyone can
/// present both signatures and the bond is slashed: suppliers are paid from it,
/// the finder gets a fee, and the trader gets nothing.
///
/// Prototype: no upgradeability, no admin keys, no external dependencies. The
/// ECDSA recovery is hand rolled so the repo builds with forge-std alone.
contract TabProof {
    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    /// @notice A payment promise signed off chain by the trader.
    /// @param tabId        Tab the voucher belongs to (binds the signature to one tab).
    /// @param number       Rising serial number, unique inside the tab.
    /// @param amount       Amount this voucher pays its named supplier, in wei.
    /// @param runningTotal Cumulative amount the trader has committed through this serial.
    /// @param supplier     Who gets paid when the voucher is redeemed.
    struct Voucher {
        bytes32 tabId;
        uint64 number;
        uint128 amount;
        uint128 runningTotal;
        address supplier;
    }

    /// @notice Stored state of one tab.
    struct Tab {
        address trader;
        uint64 lastNumber;
        uint128 bond;
        uint128 paidOut;
        uint128 lastRunningTotal;
        uint64 closeRequestedAt;
        bool closeRequested;
        bool slashed;
        bool settled;
    }

    // ---------------------------------------------------------------------
    // EIP-712 constants
    // ---------------------------------------------------------------------

    bytes32 public constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256("Voucher(bytes32 tabId,uint64 number,uint128 amount,uint128 runningTotal,address supplier)");

    bytes32 public constant DOMAIN_NAME_HASH = keccak256(bytes("TabProof"));
    bytes32 public constant DOMAIN_VERSION_HASH = keccak256(bytes("1"));

    /// @dev secp256k1n / 2. Anything above this is a malleable (high-s) signature.
    uint256 private constant SECP256K1_HALF_N =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    /// @notice Upper bound on the finder's fee, in basis points (10%).
    uint16 public constant MAX_FINDER_FEE_BPS = 1_000;
    uint16 private constant BPS_DENOMINATOR = 10_000;

    // ---------------------------------------------------------------------
    // Configuration
    // ---------------------------------------------------------------------

    /// @notice Smallest bond a tab may open with, in wei.
    uint128 public immutable MIN_BOND;

    /// @notice Seconds a tab stays redeemable after the trader asks to close it.
    uint64 public immutable CLOSE_GRACE;

    /// @notice Share of the remaining bond paid to whoever proves equivocation, in bps.
    uint16 public immutable FINDER_FEE_BPS;

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    mapping(bytes32 => Tab) private _tabs;
    /// @notice Number of tabs a trader has opened. Also the next tab nonce.
    mapping(address => uint64) public tabCount;
    /// @notice EIP-712 digest of the voucher that was redeemed at a given serial.
    mapping(bytes32 => mapping(uint64 => bytes32)) private _voucherHash;

    uint256 private _reentrancyLock = 1;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event TabOpened(bytes32 indexed tabId, address indexed trader, uint128 bond);
    event TabToppedUp(bytes32 indexed tabId, address indexed trader, uint128 amount, uint128 bond);
    event VoucherRedeemed(
        bytes32 indexed tabId,
        uint64 indexed number,
        address indexed supplier,
        uint128 amount,
        uint128 runningTotal,
        bytes32 voucherHash
    );
    event TabSlashed(
        bytes32 indexed tabId,
        address indexed reporter,
        uint64 number,
        address supplierA,
        uint128 supplierAPaid,
        address supplierB,
        uint128 supplierBPaid,
        uint128 finderFee,
        uint128 totalDistributed
    );
    event CloseRequested(bytes32 indexed tabId, address indexed trader, uint64 closeRequestedAt, uint64 withdrawableAt);
    event RemainderWithdrawn(bytes32 indexed tabId, address indexed trader, uint128 amount);

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error BondBelowMinimum(uint256 provided, uint256 minimum);
    error BondOverflow(uint256 attempted);
    error ZeroAmount();
    error ZeroSupplier();
    error TabNotFound(bytes32 tabId);
    error TabAlreadySlashed(bytes32 tabId);
    error TabAlreadySettled(bytes32 tabId);
    error NotTrader(address caller, address trader);
    error VoucherTabMismatch(bytes32 expected, bytes32 actual);
    error VoucherNotSignedByTrader(address trader, address recovered);
    error VoucherSerialNotIncreasing(uint64 provided, uint64 lastNumber);
    error VoucherRunningTotalExceedsBond(uint128 runningTotal, uint128 bond);
    error VoucherPayoutExceedsBond(uint128 amount, uint128 remainingBond);
    error VoucherHighS();
    error VoucherBadV(uint8 v);
    error VoucherBadLength(uint256 length);
    error VoucherZeroSigner();
    error EquivocationSameVoucher(bytes32 voucherHash);
    error EquivocationNumberMismatch(uint64 a, uint64 b);
    error CloseAlreadyRequested(bytes32 tabId);
    error CloseGraceNotElapsed(uint64 now_, uint64 withdrawableAt);
    error CloseNotRequested(bytes32 tabId);
    error TransferFailed(address to, uint256 amount);
    error ReentrancyBlocked();
    error InvalidCloseGrace();
    error InvalidFinderFee(uint16 bps);

    // ---------------------------------------------------------------------
    // Construction
    // ---------------------------------------------------------------------

    /// @param minBond      Minimum bond to open a tab, in wei.
    /// @param closeGrace   Grace window after a close request, in seconds.
    /// @param finderFeeBps Finder fee on a proven equivocation, in basis points.
    constructor(uint128 minBond, uint64 closeGrace, uint16 finderFeeBps) {
        if (minBond == 0) revert BondBelowMinimum(0, 1);
        if (closeGrace == 0) revert InvalidCloseGrace();
        if (finderFeeBps > MAX_FINDER_FEE_BPS) revert InvalidFinderFee(finderFeeBps);
        MIN_BOND = minBond;
        CLOSE_GRACE = closeGrace;
        FINDER_FEE_BPS = finderFeeBps;
    }

    // ---------------------------------------------------------------------
    // Trader actions
    // ---------------------------------------------------------------------

    /// @notice Open a bonded tab for the caller.
    /// @return tabId Deterministic id, derived from this contract, the trader and their tab count.
    function openTab() external payable nonReentrant returns (bytes32 tabId) {
        if (msg.value < MIN_BOND) revert BondBelowMinimum(msg.value, MIN_BOND);
        if (msg.value > type(uint128).max) revert BondOverflow(msg.value);

        tabId = tabIdFor(msg.sender, tabCount[msg.sender]);
        tabCount[msg.sender] += 1;

        Tab storage t = _tabs[tabId];
        t.trader = msg.sender;
        t.bond = uint128(msg.value);

        emit TabOpened(tabId, msg.sender, uint128(msg.value));
    }

    /// @notice Add to the bond of an open tab.
    function topUp(bytes32 tabId) external payable nonReentrant {
        Tab storage t = _activeTab(tabId);
        if (msg.sender != t.trader) revert NotTrader(msg.sender, t.trader);
        if (msg.value == 0) revert ZeroAmount();

        uint256 newBond = uint256(t.bond) + msg.value;
        if (newBond > type(uint128).max) revert BondOverflow(newBond);
        // casting to 'uint128' is safe because newBond was bounded above.
        // forge-lint: disable-next-line(unsafe-typecast)
        t.bond = uint128(newBond);

        emit TabToppedUp(tabId, msg.sender, uint128(msg.value), t.bond);
    }

    /// @notice Redeem a trader-signed voucher and pay its supplier from the bond.
    function redeem(bytes32 tabId, Voucher calldata voucher, bytes calldata signature) external nonReentrant {
        Tab storage t = _activeTab(tabId);
        if (voucher.tabId != tabId) revert VoucherTabMismatch(tabId, voucher.tabId);

        bytes32 digest = hashVoucher(voucher);
        address signer = _recover(digest, signature);
        if (signer != t.trader) revert VoucherNotSignedByTrader(t.trader, signer);

        if (voucher.supplier == address(0)) revert ZeroSupplier();
        if (voucher.amount == 0) revert ZeroAmount();
        if (voucher.number <= t.lastNumber) revert VoucherSerialNotIncreasing(voucher.number, t.lastNumber);
        if (voucher.runningTotal > t.bond) {
            revert VoucherRunningTotalExceedsBond(voucher.runningTotal, t.bond);
        }
        if (uint256(t.paidOut) + voucher.amount > t.bond) {
            revert VoucherPayoutExceedsBond(voucher.amount, t.bond - t.paidOut);
        }

        // Effects first: record the serial, advance the cursors, then pay.
        _voucherHash[tabId][voucher.number] = digest;
        t.lastNumber = voucher.number;
        t.lastRunningTotal = voucher.runningTotal;
        t.paidOut = uint128(uint256(t.paidOut) + voucher.amount);

        _send(voucher.supplier, voucher.amount);

        emit VoucherRedeemed(
            tabId, voucher.number, voucher.supplier, voucher.amount, voucher.runningTotal, digest
        );
    }

    /// @notice Prove the trader signed two different vouchers with the same serial.
    /// @dev The bond minus what suppliers were already paid is distributed:
    ///      a finder fee to `msg.sender`, the rest split between the two named
    ///      suppliers (all of it to one supplier when both vouchers name them).
    function reportEquivocation(
        bytes32 tabId,
        Voucher calldata voucherA,
        bytes calldata signatureA,
        Voucher calldata voucherB,
        bytes calldata signatureB
    ) external nonReentrant {
        Tab storage t = _activeTab(tabId);

        if (voucherA.tabId != tabId) revert VoucherTabMismatch(tabId, voucherA.tabId);
        if (voucherB.tabId != tabId) revert VoucherTabMismatch(tabId, voucherB.tabId);
        if (voucherA.number != voucherB.number) {
            revert EquivocationNumberMismatch(voucherA.number, voucherB.number);
        }

        bytes32 digestA = hashVoucher(voucherA);
        bytes32 digestB = hashVoucher(voucherB);
        if (digestA == digestB) revert EquivocationSameVoucher(digestA);

        address signerA = _recover(digestA, signatureA);
        address signerB = _recover(digestB, signatureB);
        if (signerA != t.trader) revert VoucherNotSignedByTrader(t.trader, signerA);
        if (signerB != t.trader) revert VoucherNotSignedByTrader(t.trader, signerB);

        if (voucherA.supplier == address(0) || voucherB.supplier == address(0)) revert ZeroSupplier();

        uint128 remaining = t.bond - t.paidOut;
        (uint128 finderFee, uint128 paidA, uint128 paidB) =
            _splitBond(remaining, voucherA.supplier == voucherB.supplier);

        // Effects: the tab is dead, the whole bond is accounted as paid out.
        t.slashed = true;
        t.paidOut = t.bond;

        emit TabSlashed(
            tabId,
            msg.sender,
            voucherA.number,
            voucherA.supplier,
            paidA,
            voucherB.supplier,
            paidB,
            finderFee,
            remaining
        );

        if (paidA > 0) _send(voucherA.supplier, paidA);
        if (paidB > 0) _send(voucherB.supplier, paidB);
        if (finderFee > 0) _send(msg.sender, finderFee);
    }

    /// @notice Ask to close the tab. Suppliers keep the grace window to redeem.
    function requestClose(bytes32 tabId) external nonReentrant {
        Tab storage t = _activeTab(tabId);
        if (msg.sender != t.trader) revert NotTrader(msg.sender, t.trader);
        if (t.closeRequested) revert CloseAlreadyRequested(tabId);

        uint64 requestedAt = uint64(block.timestamp);
        t.closeRequested = true;
        t.closeRequestedAt = requestedAt;

        emit CloseRequested(tabId, t.trader, requestedAt, requestedAt + CLOSE_GRACE);
    }

    /// @notice Take back the unspent bond.
    /// @dev With a close request the grace window must have passed, so suppliers
    ///      had their chance. A tab that never saw a voucher can be refunded
    ///      straight away. Either way the tab settles exactly once.
    function withdrawRemainder(bytes32 tabId) external nonReentrant {
        Tab storage t = _activeTab(tabId);
        if (msg.sender != t.trader) revert NotTrader(msg.sender, t.trader);

        if (t.closeRequested) {
            uint64 readyAt = t.closeRequestedAt + CLOSE_GRACE;
            // The grace window is a wall-clock wait; a validator shifting it by
            // seconds against a multi-minute window is not a threat here.
            // forge-lint: disable-next-line(block-timestamp)
            if (uint64(block.timestamp) < readyAt) {
                revert CloseGraceNotElapsed(uint64(block.timestamp), readyAt);
            }
        } else if (t.paidOut != 0 || t.lastNumber != 0) {
            // A tab that has paid anyone out, or has seen a voucher, can only be
            // wound down through the close request window.
            revert CloseNotRequested(tabId);
        }

        uint128 remainder = t.bond - t.paidOut;
        t.settled = true;

        emit RemainderWithdrawn(tabId, t.trader, remainder);
        _send(t.trader, remainder);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    /// @notice EIP-712 domain separator for this deployment.
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH, DOMAIN_NAME_HASH, DOMAIN_VERSION_HASH, block.chainid, address(this)
            )
        );
    }

    /// @notice EIP-712 digest the trader signs for a voucher.
    function hashVoucher(Voucher calldata voucher) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash(voucher)));
    }

    /// @notice The EIP-712 struct hash of a voucher (useful for equality checks).
    function structHash(Voucher calldata voucher) public pure returns (bytes32) {
        return keccak256(
            abi.encode(
                VOUCHER_TYPEHASH, voucher.tabId, voucher.number, voucher.amount, voucher.runningTotal, voucher.supplier
            )
        );
    }

    /// @notice Deterministic tab id for a trader and tab nonce.
    function tabIdFor(address trader, uint64 nonce) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), trader, nonce));
    }

    /// @notice Full state of a tab.
    function getTab(bytes32 tabId) external view returns (Tab memory) {
        Tab memory t = _tabs[tabId];
        if (t.trader == address(0)) revert TabNotFound(tabId);
        return t;
    }

    /// @notice Digest of the voucher redeemed at `number`, if any.
    function getVoucherHash(bytes32 tabId, uint64 number) external view returns (bytes32) {
        return _voucherHash[tabId][number];
    }

    /// @notice True while a supplier may still redeem against this tab.
    function redemptionAllowed(bytes32 tabId) external view returns (bool) {
        Tab storage t = _tabs[tabId];
        return t.trader != address(0) && !t.slashed && !t.settled;
    }

    /// @notice Bond still available to pay suppliers.
    function remainingBond(bytes32 tabId) external view returns (uint128) {
        Tab storage t = _tabs[tabId];
        if (t.trader == address(0)) revert TabNotFound(tabId);
        return t.bond - t.paidOut;
    }

    /// @notice Timestamp after which the trader may withdraw the remainder, 0 if no close request.
    function withdrawableAt(bytes32 tabId) external view returns (uint64) {
        Tab storage t = _tabs[tabId];
        if (t.trader == address(0)) revert TabNotFound(tabId);
        if (!t.closeRequested) return 0;
        return t.closeRequestedAt + CLOSE_GRACE;
    }

    /// @notice True when the trader can withdraw the remainder right now.
    function canWithdrawRemainder(bytes32 tabId) external view returns (bool) {
        Tab storage t = _tabs[tabId];
        if (t.trader == address(0) || t.slashed || t.settled) return false;
        // forge-lint: disable-next-line(block-timestamp)
        if (t.closeRequested) return uint64(block.timestamp) >= t.closeRequestedAt + CLOSE_GRACE;
        return t.paidOut == 0 && t.lastNumber == 0;
    }

    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------

    modifier nonReentrant() {
        if (_reentrancyLock != 1) revert ReentrancyBlocked();
        _reentrancyLock = 2;
        _;
        _reentrancyLock = 1;
    }

    /// @dev Split the remaining bond into finder fee and the two supplier shares.
    function _splitBond(uint128 remaining, bool singleSupplier)
        private
        view
        returns (uint128 finderFee, uint128 paidA, uint128 paidB)
    {
        finderFee = uint128((uint256(remaining) * FINDER_FEE_BPS) / BPS_DENOMINATOR);
        uint128 supplierPot = remaining - finderFee;
        if (singleSupplier) {
            paidA = supplierPot;
            paidB = 0;
        } else {
            paidB = supplierPot / 2;
            paidA = supplierPot - paidB;
        }
    }

    /// @dev Loads a tab that has not been slashed or settled.
    function _activeTab(bytes32 tabId) private view returns (Tab storage t) {
        t = _tabs[tabId];
        if (t.trader == address(0)) revert TabNotFound(tabId);
        if (t.slashed) revert TabAlreadySlashed(tabId);
        if (t.settled) revert TabAlreadySettled(tabId);
    }

    /// @dev Recover a signer, rejecting malleable and malformed signatures.
    function _recover(bytes32 digest, bytes calldata signature) private pure returns (address signer) {
        if (signature.length != 65) revert VoucherBadLength(signature.length);

        bytes32 r;
        bytes32 s;
        uint8 v;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }

        if (v != 27 && v != 28) revert VoucherBadV(v);
        if (uint256(s) > SECP256K1_HALF_N) revert VoucherHighS();

        signer = ecrecover(digest, v, r, s);
        if (signer == address(0)) revert VoucherZeroSigner();
    }

    /// @dev Pay out with a call and fail loudly. Zero amounts are a no-op.
    function _send(address to, uint256 amount) private {
        if (amount == 0) return;
        // solhint-disable-next-line avoid-low-level-calls
        (bool ok,) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed(to, amount);
    }
}
