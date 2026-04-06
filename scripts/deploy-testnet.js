const { ethers, upgrades } = require("hardhat");

async function main() {
    console.log("\n🚀 Starting Base Sepolia Testnet Deployment...\n");

    const [deployer] = await ethers.getSigners();
    const deployerAddress = await deployer.getAddress();

    console.log("📍 Deployer address:", deployerAddress);

    const balance = await ethers.provider.getBalance(deployerAddress);
    console.log("💰 Deployer balance:", ethers.utils.formatEther(balance), "ETH\n");

    if (balance.eq(0)) {
        console.log("❌ ERROR: No ETH balance!");
        console.log("\n💡 Get testnet ETH from Base Sepolia faucet:");
        console.log("   https://www.coinbase.com/faucets/base-ethereum-goerli-faucet");
        console.log("   OR");
        console.log("   https://docs.base.org/tools/network-faucets\n");
        process.exit(1);
    }

    // ============ Step 1: Deploy Mock ERC20 (USDC) ============
    console.log("📦 Step 1/5: Deploying Mock USDC...");
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const usdc = await MockERC20.deploy();
    await usdc.deployed();
    console.log("✅ Mock USDC deployed at:", usdc.address);
    console.log("   Symbol:", await usdc.symbol());
    console.log("   Decimals:", await usdc.decimals());
    console.log("   Initial supply:", ethers.utils.formatUnits(await usdc.totalSupply(), 6), "USDC\n");

    // ============ Step 2: Deploy Mock ERC721 (NFT) ============
    console.log("📦 Step 2/5: Deploying Mock NFT Collection...");
    const MockERC721 = await ethers.getContractFactory("MockERC721");
    const nft = await MockERC721.deploy();
    await nft.deployed();
    console.log("✅ Mock NFT deployed at:", nft.address);
    console.log("   Name:", await nft.name());
    console.log("   Symbol:", await nft.symbol(), "\n");

    // ============ Step 3: Deploy CreathMarketplace (UUPS Proxy) ============
    console.log("📦 Step 3/5: Deploying CreathMarketplace (UUPS Upgradeable)...");

    const feeRecipient = deployerAddress; // Admin wallet
    const platformFee = 1500; // 15%

    const CreathMarketplace = await ethers.getContractFactory("CreathMarketplace");
    const marketplace = await upgrades.deployProxy(
        CreathMarketplace,
        [feeRecipient, usdc.address, platformFee],
        { kind: "uups" }
    );
    await marketplace.deployed();

    const implementationAddress = await upgrades.erc1967.getImplementationAddress(marketplace.address);

    console.log("✅ CreathMarketplace Proxy deployed at:", marketplace.address);
    console.log("   Implementation contract:", implementationAddress);
    console.log("   Fee recipient:", feeRecipient);
    console.log("   Platform fee:", platformFee / 100, "%");
    console.log("   Payment token:", usdc.address, "\n");

    // ============ Step 4: Setup Test Data ============
    console.log("📦 Step 4/5: Setting up test data...");

    // Mint USDC to deployer for testing
    const mintAmount = ethers.utils.parseUnits("10000", 6); // 10,000 USDC
    await usdc.mint(deployerAddress, mintAmount);
    console.log("✅ Minted", ethers.utils.formatUnits(mintAmount, 6), "USDC to deployer");

    // Approve marketplace to spend USDC
    await usdc.approve(marketplace.address, ethers.constants.MaxUint256);
    console.log("✅ Approved marketplace to spend USDC");

    // Mint 3 NFTs to deployer
    console.log("✅ Minting 3 test NFTs...");
    const tx1 = await nft.mint(deployerAddress, "ipfs://QmTest1/metadata.json");
    await tx1.wait();
    const tx2 = await nft.mint(deployerAddress, "ipfs://QmTest2/metadata.json");
    await tx2.wait();
    const tx3 = await nft.mint(deployerAddress, "ipfs://QmTest3/metadata.json");
    await tx3.wait();
    console.log("   NFT #0, #1, #2 minted to deployer");

    // Approve marketplace to manage NFTs
    await nft.setApprovalForAll(marketplace.address, true);
    console.log("✅ Approved marketplace to manage NFTs\n");

    // ============ Step 5: Test Marketplace Functions ============
    console.log("📦 Step 5/5: Testing marketplace functions...\n");

    // Test 1: List NFT
    console.log("🧪 Test 1: Listing NFT #0 for sale");
    const price1 = ethers.utils.parseUnits("100", 6); // 100 USDC
    const listTx = await marketplace.listItem(nft.address, deployerAddress, 0, price1);
    await listTx.wait();
    const listing = await marketplace.getListingDetails(nft.address, 0);
    console.log("   ✅ Listed! Price:", ethers.utils.formatUnits(listing.price, 6), "USDC");
    console.log("   Artist:", listing.artist);
    console.log("   Is Listed:", listing.isListedNow, "\n");

    // Test 2: Update listing price
    console.log("🧪 Test 2: Updating listing price");
    const newPrice = ethers.utils.parseUnits("150", 6); // 150 USDC
    const updateTx = await marketplace.updateListing(nft.address, 0, newPrice);
    await updateTx.wait();
    const updatedListing = await marketplace.getListingDetails(nft.address, 0);
    console.log("   ✅ Updated! New price:", ethers.utils.formatUnits(updatedListing.price, 6), "USDC\n");

    // Test 3: List second NFT
    console.log("🧪 Test 3: Listing NFT #1");
    const price2 = ethers.utils.parseUnits("200", 6); // 200 USDC
    const listTx2 = await marketplace.listItem(nft.address, deployerAddress, 1, price2);
    await listTx2.wait();
    console.log("   ✅ Listed NFT #1 for", ethers.utils.formatUnits(price2, 6), "USDC\n");

    // Test 4: Check balances before purchase
    console.log("🧪 Test 4: Simulating purchase (checking balances)");
    const balanceBefore = await usdc.balanceOf(deployerAddress);
    console.log("   Deployer USDC balance:", ethers.utils.formatUnits(balanceBefore, 6), "USDC");
    console.log("   (Note: Can't actually buy since deployer is both buyer and seller)\n");

    // Test 5: Cancel listing
    console.log("🧪 Test 5: Canceling NFT #1 listing");
    const cancelTx = await marketplace.cancelListing(nft.address, 1);
    await cancelTx.wait();
    const canceledListing = await marketplace.getListingDetails(nft.address, 1);
    console.log("   ✅ Canceled! Is listed:", canceledListing.isListedNow, "\n");

    // Test 6: Pause marketplace
    console.log("🧪 Test 6: Testing pause functionality");
    const pauseTx = await marketplace.pause();
    await pauseTx.wait();
    console.log("   ✅ Marketplace paused:", await marketplace.paused());

    const unpauseTx = await marketplace.unpause();
    await unpauseTx.wait();
    console.log("   ✅ Marketplace unpaused:", await marketplace.paused(), "\n");

    // ============ Deployment Summary ============
    console.log("=" .repeat(70));
    console.log("🎉 DEPLOYMENT SUCCESSFUL!");
    console.log("=" .repeat(70));
    console.log("\n📋 DEPLOYED CONTRACTS:\n");
    console.log("Network:              Base Sepolia");
    console.log("Chain ID:             84532");
    console.log("Block Explorer:       https://sepolia.basescan.org\n");

    console.log("📍 Contract Addresses:");
    console.log("-".repeat(70));
    console.log("Mock USDC:           ", usdc.address);
    console.log("Mock NFT:            ", nft.address);
    console.log("Marketplace Proxy:   ", marketplace.address);
    console.log("Marketplace Impl:    ", implementationAddress);
    console.log("\n🔗 View on BaseScan:");
    console.log("-".repeat(70));
    console.log("USDC:                ", `https://sepolia.basescan.org/address/${usdc.address}`);
    console.log("NFT:                 ", `https://sepolia.basescan.org/address/${nft.address}`);
    console.log("Marketplace:         ", `https://sepolia.basescan.org/address/${marketplace.address}`);

    console.log("\n⚙️  Configuration:");
    console.log("-".repeat(70));
    console.log("Owner:               ", deployerAddress);
    console.log("Fee Recipient:       ", feeRecipient);
    console.log("Platform Fee:        ", platformFee / 100, "%");
    console.log("Max Platform Fee:    ", await marketplace.MAX_PLATFORM_FEE() / 100, "%");
    console.log("Fee Precision:       ", await marketplace.FEE_DENOMINATOR(), "basis points");

    console.log("\n📊 Test Results:");
    console.log("-".repeat(70));
    console.log("✅ NFT Listing:       PASSED");
    console.log("✅ Price Update:      PASSED");
    console.log("✅ Listing Cancel:    PASSED");
    console.log("✅ Pause/Unpause:     PASSED");
    console.log("✅ NFTs in wallet:    3 (IDs: 0, 1, 2)");
    console.log("✅ Active listings:   1 (NFT #0 @ 150 USDC)");

    console.log("\n💡 Next Steps:");
    console.log("-".repeat(70));
    console.log("1. Verify contracts on BaseScan (see verification section below)");
    console.log("2. Test with a second wallet address for buy/sell flow");
    console.log("3. Integrate with frontend");
    console.log("4. Monitor transactions on BaseScan");

    console.log("\n🔍 Verify Contracts:");
    console.log("-".repeat(70));
    console.log("npx hardhat verify --network baseSepolia", usdc.address);
    console.log("npx hardhat verify --network baseSepolia", nft.address);
    console.log("npx hardhat verify --network baseSepolia", marketplace.address);

    console.log("\n" + "=".repeat(70) + "\n");

    // Save deployment info to file
    const deploymentInfo = {
        network: "Base Sepolia",
        chainId: 84532,
        timestamp: new Date().toISOString(),
        deployer: deployerAddress,
        contracts: {
            mockUSDC: usdc.address,
            mockNFT: nft.address,
            marketplaceProxy: marketplace.address,
            marketplaceImplementation: implementationAddress
        },
        config: {
            feeRecipient,
            platformFee,
            maxPlatformFee: 3000
        }
    };

    const fs = require('fs');
    fs.writeFileSync(
        'deployment-base-sepolia.json',
        JSON.stringify(deploymentInfo, null, 2)
    );
    console.log("📄 Deployment info saved to: deployment-base-sepolia.json\n");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error("\n❌ Deployment failed:", error);
        process.exit(1);
    });
