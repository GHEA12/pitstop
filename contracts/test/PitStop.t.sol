// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {PitStopRegistry} from "../src/PitStopRegistry.sol";
import {PitStopQuotaVault} from "../src/PitStopQuotaVault.sol";
import {PitStopDemoApp} from "../src/PitStopDemoApp.sol";

contract PitStopTest is Test {
    PitStopRegistry internal registry;
    PitStopQuotaVault internal vault;
    PitStopDemoApp internal app;

    address internal owner = address(this);
    address internal userA = makeAddr("userA");
    address internal userB = makeAddr("userB");

    uint256 internal constant QUOTA = 3;

    function setUp() public {
        registry = new PitStopRegistry();
        vault = new PitStopQuotaVault(QUOTA, owner);
        app = new PitStopDemoApp(address(vault));
        vault.setGate(address(app));
    }

    function test_registerProject() public {
        uint256 id = registry.registerProject("Demo", address(app), owner, address(vault), QUOTA);
        assertEq(id, 0);
        assertEq(registry.projectCount(), 1);
        PitStopRegistry.Project memory p = registry.getProject(id);
        assertEq(p.owner, owner);
        assertEq(p.quotaPerUser, QUOTA);
        assertFalse(p.activated);
    }

    function test_markActivated_onlyOwner() public {
        uint256 id = registry.registerProject("Demo", address(app), owner, address(vault), QUOTA);
        registry.markActivated(id);
        assertTrue(registry.getProject(id).activated);

        uint256 id2 = registry.registerProject("Demo2", address(app), owner, address(vault), QUOTA);
        vm.prank(userA);
        vm.expectRevert(
            abi.encodeWithSelector(PitStopRegistry.NotProjectOwner.selector, id2, userA)
        );
        registry.markActivated(id2);
    }

    function test_guestbook_consumesQuota() public {
        vm.startPrank(userA);
        app.signGuestbook("first lap");
        app.signGuestbook("second lap");
        vm.stopPrank();
        assertEq(vault.usedBy(userA), 2);
        assertEq(vault.remaining(userA), 1);
        assertEq(app.entryCount(), 2);
        assertEq(app.lapsBy(userA), 2);
    }

    /// @notice The core evidence: the (quota + 1)th action reverts on-chain
    ///         with QuotaExceeded, and no state changes.
    function test_quotaExceeded_reverts() public {
        vm.startPrank(userA);
        app.signGuestbook("1");
        app.signGuestbook("2");
        app.signGuestbook("3");
        vm.expectRevert(
            abi.encodeWithSelector(
                PitStopQuotaVault.QuotaExceeded.selector, userA, QUOTA, QUOTA
            )
        );
        app.signGuestbook("one too many");
        vm.stopPrank();
        assertEq(app.entryCount(), 3);
        assertEq(vault.remaining(userA), 0);
    }

    function test_quota_isPerUser() public {
        vm.prank(userA);
        app.signGuestbook("a");
        assertEq(vault.remaining(userA), QUOTA - 1);
        assertEq(vault.remaining(userB), QUOTA);
    }

    function test_forcedRevert_rollsBack() public {
        vm.prank(userA);
        vm.expectRevert(PitStopDemoApp.DemoRevert.selector);
        app.forcedRevert();
        // EVM semantics: a revert rolls back the whole call, including the
        // vault increment. In the native sponsored path the sponsor still
        // pays the gas for such a transaction (that is the challenge's fee
        // rule); the vault's action counter only counts actions that land.
        assertEq(vault.usedBy(userA), 0);
    }

    function test_onlyGateCanConsume() public {
        vm.prank(userA);
        vm.expectRevert(
            abi.encodeWithSelector(PitStopQuotaVault.NotGate.selector, userA)
        );
        vault.checkAndConsume(userA);
    }

    function test_resetUser_refillsTank() public {
        vm.startPrank(userA);
        app.signGuestbook("1");
        app.signGuestbook("2");
        app.signGuestbook("3");
        vm.stopPrank();
        vault.resetUser(userA);
        assertEq(vault.remaining(userA), QUOTA);
    }
}
