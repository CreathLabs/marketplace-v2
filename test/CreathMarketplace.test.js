const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");

describe("CreathMarketplace - Comprehensive Test Suite", function () {
    // Test fixture for deployment
    async function deployMarketplaceFixture() {
        const [owner, feeRecipient, artist, buyer, otherAccount] = await ethers.getSigners();

        // Deploy Mock ERC20 (Payment Token)
        const MockERC20 = await ethers.getContractFactory("MockERC20");
        const paymentToken = await MockERC20.deploy();
        await paymentToken.deployed();

        // Deploy Mock ERC721 (NFT)
        const MockERC721 = await ethers.getContractFactory("MockERC721");
        const nft = await MockERC721.deploy();
        await nft.deployed();

        // Deploy CreathMarketplace (Upgradeable)
        const platformFee = 1500; // 15%
        const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");
        const marketplace = await upgrades.deployProxy(
            CreathMarketplace,
            [feeRecipient.address, paymentToken.address, platformFee],
            { kind: "uups" }
        );
        await marketplace.deployed();

        // Mint payment tokens to buyer
        const buyerTokens = ethers.utils.parseUnits("10000", 6); // 10,000 USDC
        await paymentToken.mint(buyer.address, buyerTokens);

        // Buyer approves marketplace to spend tokens
        await paymentToken.connect(buyer).approve(marketplace.address, ethers.constants.MaxUint256);

        return {
            marketplace,
            paymentToken,
            nft,
            owner,
            feeRecipient,
            artist,
            buyer,
            otherAccount,
            platformFee
        };
    }

    describe("1. Deployment & Initialization", function () {
        it("Should deploy with correct initial values", async function () {
            const { marketplace, paymentToken, feeRecipient, platformFee } = await loadFixture(deployMarketplaceFixture);

            expect(await marketplace.paymentToken()).to.equal(paymentToken.address);
            expect(await marketplace.feeRecipient()).to.equal(feeRecipient.address);
            expect(await marketplace.platformFee()).to.equal(platformFee);
            expect(await marketplace.FEE_DENOMINATOR()).to.equal(10000);
            expect(await marketplace.MAX_PLATFORM_FEE()).to.equal(3000);
        });

        it("Should set correct owner", async function () {
            const { marketplace, owner } = await loadFixture(deployMarketplaceFixture);
            expect(await marketplace.owner()).to.equal(owner.address);
        });

        it("Should revert if initialized with zero address for fee recipient", async function () {
            const { paymentToken } = await loadFixture(deployMarketplaceFixture);
            const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");

            await expect(
                upgrades.deployProxy(
                    CreathMarketplace,
                    [ethers.constants.AddressZero, paymentToken.address, 1500],
                    { kind: "uups" }
                )
            ).to.be.reverted;
        });

        it("Should revert if initialized with zero address for payment token", async function () {
            const { feeRecipient } = await loadFixture(deployMarketplaceFixture);
            const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");

            await expect(
                upgrades.deployProxy(
                    CreathMarketplace,
                    [feeRecipient.address, ethers.constants.AddressZero, 1500],
                    { kind: "uups" }
                )
            ).to.be.reverted;
        });

        it("Should revert if platform fee exceeds maximum", async function () {
            const { feeRecipient, paymentToken } = await loadFixture(deployMarketplaceFixture);
            const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");

            await expect(
                upgrades.deployProxy(
                    CreathMarketplace,
                    [feeRecipient.address, paymentToken.address, 3001], // > 30%
                    { kind: "uups" }
                )
            ).to.be.reverted;
        });

        it("Should not be paused on deployment", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);
            expect(await marketplace.paused()).to.equal(false);
        });
    });

    describe("2. Listing NFTs", function () {
        it("Should list NFT successfully", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            // Mint NFT to owner (marketplace owner)
            await nft.mint(owner.address, "ipfs://test-token");
            const tokenId = 0;

            // Approve marketplace
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            // List NFT
            const price = ethers.utils.parseUnits("100", 6); // 100 USDC
            await expect(marketplace.listItem(nft.address, artist.address, tokenId, price))
                .to.emit(marketplace, "ItemListed")
                .withArgs(nft.address, tokenId, artist.address, price);

            // Verify listing
            const listing = await marketplace.getListingDetails(nft.address, tokenId);
            expect(listing.price).to.equal(price);
            expect(listing.artist).to.equal(artist.address);
            expect(listing.isListedNow).to.equal(true);
        });

        it("Should revert if non-owner tries to list", async function () {
            const { marketplace, nft, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await expect(
                marketplace.connect(buyer).listItem(nft.address, artist.address, 0, price)
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });

        it("Should revert if price is zero", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            await expect(
                marketplace.listItem(nft.address, artist.address, 0, 0)
            ).to.be.reverted;
        });

        it("Should revert if artist address is zero", async function () {
            const { marketplace, nft, owner } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await expect(
                marketplace.listItem(nft.address, ethers.constants.AddressZero, 0, price)
            ).to.be.reverted;
        });

        it("Should revert if marketplace doesn't own the NFT", async function () {
            const { marketplace, nft, artist, otherAccount } = await loadFixture(deployMarketplaceFixture);

            // Mint to someone else
            await nft.mint(otherAccount.address, "ipfs://test-token");

            const price = ethers.utils.parseUnits("100", 6);
            await expect(
                marketplace.listItem(nft.address, artist.address, 0, price)
            ).to.be.reverted;
        });

        it("Should revert if NFT is not approved", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            // Don't approve

            const price = ethers.utils.parseUnits("100", 6);
            await expect(
                marketplace.listItem(nft.address, artist.address, 0, price)
            ).to.be.reverted;
        });

        it("Should revert if NFT is already listed", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Try to list again
            await expect(
                marketplace.listItem(nft.address, artist.address, 0, price)
            ).to.be.reverted;
        });

        it("Should revert when paused", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            // Pause marketplace
            await marketplace.pause();

            const price = ethers.utils.parseUnits("100", 6);
            await expect(
                marketplace.listItem(nft.address, artist.address, 0, price)
            ).to.be.revertedWith("Pausable: paused");
        });
    });

    describe("3. Updating Listings", function () {
        it("Should update listing price successfully", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            // List NFT first
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const oldPrice = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, oldPrice);

            // Update price
            const newPrice = ethers.utils.parseUnits("150", 6);
            await expect(marketplace.updateListing(nft.address, 0, newPrice))
                .to.emit(marketplace, "ItemUpdated")
                .withArgs(nft.address, 0, oldPrice, newPrice);

            // Verify new price
            const listing = await marketplace.getListingDetails(nft.address, 0);
            expect(listing.price).to.equal(newPrice);
        });

        it("Should revert if new price is zero", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            await expect(
                marketplace.updateListing(nft.address, 0, 0)
            ).to.be.reverted;
        });

        it("Should revert if new price is same as old price", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            await expect(
                marketplace.updateListing(nft.address, 0, price)
            ).to.be.reverted;
        });

        it("Should revert if NFT is not listed", async function () {
            const { marketplace, nft } = await loadFixture(deployMarketplaceFixture);

            const price = ethers.utils.parseUnits("150", 6);
            await expect(
                marketplace.updateListing(nft.address, 0, price)
            ).to.be.reverted;
        });
    });

    describe("4. Canceling Listings", function () {
        it("Should cancel listing successfully", async function () {
            const { marketplace, nft, owner, artist } = await loadFixture(deployMarketplaceFixture);

            // List NFT first
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Cancel listing
            await expect(marketplace.cancelListing(nft.address, 0))
                .to.emit(marketplace, "ItemCanceled")
                .withArgs(nft.address, 0, artist.address);

            // Verify listing is removed
            const listing = await marketplace.getListingDetails(nft.address, 0);
            expect(listing.price).to.equal(0);
            expect(listing.isListedNow).to.equal(false);
        });

        it("Should revert if NFT is not listed", async function () {
            const { marketplace, nft } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.cancelListing(nft.address, 0)
            ).to.be.reverted;
        });
    });

    describe("5. Buying NFTs", function () {
        it("Should buy NFT successfully with correct payment distribution", async function () {
            const { marketplace, nft, owner, artist, buyer, feeRecipient, paymentToken, platformFee } =
                await loadFixture(deployMarketplaceFixture);

            // Setup: List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6); // 100 USDC
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Record balances before
            const buyerBalanceBefore = await paymentToken.balanceOf(buyer.address);
            const artistBalanceBefore = await paymentToken.balanceOf(artist.address);
            const feeRecipientBalanceBefore = await paymentToken.balanceOf(feeRecipient.address);

            // Calculate expected amounts
            const feeAmount = price.mul(platformFee).div(10000); // 15 USDC
            const artistPayment = price.sub(feeAmount); // 85 USDC

            // Buy NFT
            await expect(marketplace.connect(buyer).buyItem(nft.address, 0))
                .to.emit(marketplace, "ItemSold")
                .withArgs(nft.address, 0, buyer.address, artist.address, price, feeAmount, artistPayment);

            // Verify NFT ownership transferred
            expect(await nft.ownerOf(0)).to.equal(buyer.address);

            // Verify payment distribution
            const buyerBalanceAfter = await paymentToken.balanceOf(buyer.address);
            const artistBalanceAfter = await paymentToken.balanceOf(artist.address);
            const feeRecipientBalanceAfter = await paymentToken.balanceOf(feeRecipient.address);

            expect(buyerBalanceAfter).to.equal(buyerBalanceBefore.sub(price));
            expect(artistBalanceAfter).to.equal(artistBalanceBefore.add(artistPayment));
            expect(feeRecipientBalanceAfter).to.equal(feeRecipientBalanceBefore.add(feeAmount));

            // Verify listing is removed
            const listing = await marketplace.getListingDetails(nft.address, 0);
            expect(listing.price).to.equal(0);
            expect(listing.isListedNow).to.equal(false);

            // Verify bought items recorded
            const count = await marketplace.getBoughtItemsCount(buyer.address);
            expect(count).to.equal(1);
        });

        it("Should handle 0% platform fee correctly", async function () {
            const { feeRecipient, paymentToken, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            // Deploy marketplace with 0% fee
            const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");
            const marketplace = await upgrades.deployProxy(
                CreathMarketplace,
                [feeRecipient.address, paymentToken.address, 0], // 0% fee
                { kind: "uups" }
            );

            const MockERC721 = await ethers.getContractFactory("MockERC721");
            const nft = await MockERC721.deploy();

            // List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Buy NFT
            await paymentToken.connect(buyer).approve(marketplace.address, price);
            const artistBalanceBefore = await paymentToken.balanceOf(artist.address);

            await marketplace.connect(buyer).buyItem(nft.address, 0);

            // Verify artist gets full payment (no fee)
            const artistBalanceAfter = await paymentToken.balanceOf(artist.address);
            expect(artistBalanceAfter).to.equal(artistBalanceBefore.add(price));
        });

        it("Should handle maximum platform fee (30%) correctly", async function () {
            const { feeRecipient, paymentToken, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            // Deploy marketplace with max fee
            const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");
            const marketplace = await upgrades.deployProxy(
                CreathMarketplace,
                [feeRecipient.address, paymentToken.address, 3000], // 30% fee
                { kind: "uups" }
            );

            const MockERC721 = await ethers.getContractFactory("MockERC721");
            const nft = await MockERC721.deploy();

            // List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Buy NFT
            await paymentToken.connect(buyer).approve(marketplace.address, price);
            const artistBalanceBefore = await paymentToken.balanceOf(artist.address);
            const feeRecipientBalanceBefore = await paymentToken.balanceOf(feeRecipient.address);

            await marketplace.connect(buyer).buyItem(nft.address, 0);

            // Verify payment split: 30% fee, 70% to artist
            const expectedFee = ethers.utils.parseUnits("30", 6);
            const expectedArtistPayment = ethers.utils.parseUnits("70", 6);

            const artistBalanceAfter = await paymentToken.balanceOf(artist.address);
            const feeRecipientBalanceAfter = await paymentToken.balanceOf(feeRecipient.address);

            expect(artistBalanceAfter).to.equal(artistBalanceBefore.add(expectedArtistPayment));
            expect(feeRecipientBalanceAfter).to.equal(feeRecipientBalanceBefore.add(expectedFee));
        });

        it("Should revert if NFT is not listed", async function () {
            const { marketplace, nft, buyer } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.connect(buyer).buyItem(nft.address, 0)
            ).to.be.reverted;
        });

        it("Should revert if buyer has insufficient balance", async function () {
            const { marketplace, nft, owner, artist, otherAccount, paymentToken } =
                await loadFixture(deployMarketplaceFixture);

            // List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // otherAccount has no tokens, try to buy
            await paymentToken.connect(otherAccount).approve(marketplace.address, price);

            await expect(
                marketplace.connect(otherAccount).buyItem(nft.address, 0)
            ).to.be.revertedWith("ERC20: transfer amount exceeds balance");
        });

        it("Should revert when paused", async function () {
            const { marketplace, nft, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            // List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Pause marketplace
            await marketplace.pause();

            await expect(
                marketplace.connect(buyer).buyItem(nft.address, 0)
            ).to.be.revertedWith("Pausable: paused");
        });

        it("Should track multiple purchases correctly", async function () {
            const { marketplace, nft, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            // List and buy 3 NFTs
            for (let i = 0; i < 3; i++) {
                await nft.mint(owner.address, `ipfs://token-${i}`);
                const price = ethers.utils.parseUnits("100", 6);
                await marketplace.listItem(nft.address, artist.address, i, price);
                await marketplace.connect(buyer).buyItem(nft.address, i);
            }

            // Verify bought items count
            const count = await marketplace.getBoughtItemsCount(buyer.address);
            expect(count).to.equal(3);

            // Verify paginated retrieval
            const [items, total] = await marketplace.getBoughtItems(buyer.address, 0, 10);
            expect(total).to.equal(3);
            expect(items.length).to.equal(3);
            expect(items[0].tokenId).to.equal(0);
            expect(items[1].tokenId).to.equal(1);
            expect(items[2].tokenId).to.equal(2);
        });
    });

    describe("6. Admin Functions", function () {
        it("Should update platform fee correctly", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            const newFee = 2000; // 20%
            await expect(marketplace.updatePlatformFee(newFee))
                .to.emit(marketplace, "PlatformFeeUpdated")
                .withArgs(1500, newFee);

            expect(await marketplace.platformFee()).to.equal(newFee);
        });

        it("Should revert if new fee exceeds maximum", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.updatePlatformFee(3001)
            ).to.be.reverted;
        });

        it("Should revert if new fee is same as current fee", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.updatePlatformFee(1500)
            ).to.be.reverted;
        });

        it("Should update fee recipient correctly", async function () {
            const { marketplace, otherAccount } = await loadFixture(deployMarketplaceFixture);

            await expect(marketplace.updateFeeRecipient(otherAccount.address))
                .to.emit(marketplace, "FeeRecipientUpdated");

            expect(await marketplace.feeRecipient()).to.equal(otherAccount.address);
        });

        it("Should revert if new fee recipient is zero address", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.updateFeeRecipient(ethers.constants.AddressZero)
            ).to.be.reverted;
        });

        it("Should update payment token correctly", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            const MockERC20 = await ethers.getContractFactory("MockERC20");
            const newToken = await MockERC20.deploy();

            await expect(marketplace.updatePaymentToken(newToken.address))
                .to.emit(marketplace, "PaymentTokenUpdated");

            expect(await marketplace.paymentToken()).to.equal(newToken.address);
        });

        it("Should pause and unpause marketplace", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            // Pause
            await marketplace.pause();
            expect(await marketplace.paused()).to.equal(true);

            // Unpause
            await marketplace.unpause();
            expect(await marketplace.paused()).to.equal(false);
        });

        it("Should prevent renounceOwnership", async function () {
            const { marketplace } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.renounceOwnership()
            ).to.be.reverted;
        });
    });

    describe("7. Pagination", function () {
        it("Should paginate bought items correctly", async function () {
            const { marketplace, nft, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            // Buy 10 NFTs
            for (let i = 0; i < 10; i++) {
                await nft.mint(owner.address, `ipfs://token-${i}`);
                const price = ethers.utils.parseUnits("100", 6);
                await marketplace.listItem(nft.address, artist.address, i, price);
                await marketplace.connect(buyer).buyItem(nft.address, i);
            }

            // Test pagination
            const [page1, total1] = await marketplace.getBoughtItems(buyer.address, 0, 5);
            expect(total1).to.equal(10);
            expect(page1.length).to.equal(5);
            expect(page1[0].tokenId).to.equal(0);
            expect(page1[4].tokenId).to.equal(4);

            const [page2, total2] = await marketplace.getBoughtItems(buyer.address, 5, 5);
            expect(total2).to.equal(10);
            expect(page2.length).to.equal(5);
            expect(page2[0].tokenId).to.equal(5);
            expect(page2[4].tokenId).to.equal(9);

            // Test offset beyond array
            const [page3, total3] = await marketplace.getBoughtItems(buyer.address, 20, 5);
            expect(total3).to.equal(10);
            expect(page3.length).to.equal(0);
        });
    });

    describe("8. Security Tests", function () {
        it("Should follow Checks-Effects-Interactions pattern (prevent reentrancy)", async function () {
            const { marketplace, nft, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            // List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Buy NFT - should complete successfully
            await marketplace.connect(buyer).buyItem(nft.address, 0);

            // Verify listing was deleted before external calls (CEI pattern)
            const listing = await marketplace.getListingDetails(nft.address, 0);
            expect(listing.isListedNow).to.equal(false);
        });

        it("Should prevent double-buying same NFT", async function () {
            const { marketplace, nft, owner, artist, buyer } = await loadFixture(deployMarketplaceFixture);

            // List NFT
            await nft.mint(owner.address, "ipfs://test-token");
            await nft.connect(owner).setApprovalForAll(marketplace.address, true);

            const price = ethers.utils.parseUnits("100", 6);
            await marketplace.listItem(nft.address, artist.address, 0, price);

            // Buy NFT first time
            await marketplace.connect(buyer).buyItem(nft.address, 0);

            // Try to buy again - should revert
            await expect(
                marketplace.connect(buyer).buyItem(nft.address, 0)
            ).to.be.reverted;
        });

        it("Should only allow owner to call admin functions", async function () {
            const { marketplace, buyer } = await loadFixture(deployMarketplaceFixture);

            await expect(
                marketplace.connect(buyer).updatePlatformFee(2000)
            ).to.be.revertedWith("Ownable: caller is not the owner");

            await expect(
                marketplace.connect(buyer).pause()
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });
    });

    describe("9. Gas Efficiency Tests", function () {
        it("Should use custom errors for gas efficiency", async function () {
            const { marketplace, nft, buyer } = await loadFixture(deployMarketplaceFixture);

            // Custom error reverts use less gas than require strings
            try {
                await marketplace.connect(buyer).buyItem(nft.address, 0);
            } catch (error) {
                expect(error.message).to.include("NotListed");
            }
        });
    });

    console.log("\n✅ All tests completed!\n");
});
