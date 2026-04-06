const { ethers } = require("hardhat");

async function main() {
    console.log("\n🌊 Base Sepolia Testnet ETH Faucet Guide\n");
    console.log("=".repeat(70));

    const [deployer] = await ethers.getSigners();
    const address = await deployer.getAddress();

    console.log("\n📍 Your Deployment Wallet Address:");
    console.log("   ", address);

    try {
        const balance = await ethers.provider.getBalance(address);
        const balanceInEth = ethers.utils.formatEther(balance);

        console.log("\n💰 Current Balance:");
        console.log("   ", balanceInEth, "ETH");

        if (balance.gt(0)) {
            console.log("\n✅ You have testnet ETH! Ready to deploy.\n");
            console.log("To deploy, run:");
            console.log("   npx hardhat run scripts/deploy-testnet.js --network baseSepolia\n");
            return;
        }
    } catch (error) {
        // Continue to show faucet instructions
    }

    console.log("\n❌ No testnet ETH detected. You need to get some from a faucet.");
    console.log("\n📥 TOP FAUCET OPTIONS (No Registration Required):\n");

    console.log("1️⃣  Bware Labs Faucet (RECOMMENDED)");
    console.log("   🔗 https://bwarelabs.com/faucets");
    console.log("   • Select 'Base Sepolia'");
    console.log("   • Paste your address:", address);
    console.log("   • Get up to 0.05 ETH per day\n");

    console.log("2️⃣  Ethereum Ecosystem Faucet");
    console.log("   🔗 https://www.ethereum-ecosystem.com/faucets/base-sepolia");
    console.log("   • Paste your address");
    console.log("   • Get 0.5 ETH per 24 hours\n");

    console.log("3️⃣  QuickNode Faucet");
    console.log("   🔗 https://faucet.quicknode.com/drip");
    console.log("   • Select 'Base Sepolia'");
    console.log("   • Enter your address\n");

    console.log("4️⃣  Coinbase Developer Platform (Requires Login)");
    console.log("   🔗 https://portal.cdp.coinbase.com/products/faucet");
    console.log("   • Up to 0.1 ETH per 24 hours\n");

    console.log("=".repeat(70));
    console.log("\n💡 STEPS TO GET TESTNET ETH:\n");
    console.log("1. Copy your address:", address);
    console.log("2. Visit one of the faucets above");
    console.log("3. Paste your address and request ETH");
    console.log("4. Wait 30-60 seconds for confirmation");
    console.log("5. Run this script again to check balance:");
    console.log("   npx hardhat run scripts/get-testnet-eth.js --network baseSepolia");
    console.log("6. Once you have ETH, deploy with:");
    console.log("   npx hardhat run scripts/deploy-testnet.js --network baseSepolia\n");

    console.log("=".repeat(70) + "\n");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
