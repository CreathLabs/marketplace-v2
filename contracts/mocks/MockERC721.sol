// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/utils/Counters.sol";

/**
 * @title MockERC721
 * @notice Mock ERC721 NFT for testing purposes
 */
contract MockERC721 is ERC721URIStorage {
    using Counters for Counters.Counter;
    Counters.Counter private _tokenIds;

    constructor() ERC721("Mock NFT", "MNFT") {}

    /**
     * @notice Mint NFT to any address (for testing)
     * @param to Recipient address
     * @param tokenURI Token metadata URI
     * @return Token ID of minted NFT
     */
    function mint(address to, string memory tokenURI) external returns (uint256) {
        uint256 newTokenId = _tokenIds.current();
        _mint(to, newTokenId);
        _setTokenURI(newTokenId, tokenURI);
        _tokenIds.increment();
        return newTokenId;
    }

    /**
     * @notice Batch mint multiple NFTs (for testing)
     * @param to Recipient address
     * @param count Number of NFTs to mint
     */
    function batchMint(address to, uint256 count) external {
        for (uint256 i = 0; i < count; i++) {
            uint256 newTokenId = _tokenIds.current();
            _mint(to, newTokenId);
            _setTokenURI(newTokenId, string(abi.encodePacked("ipfs://token/", Strings.toString(newTokenId))));
            _tokenIds.increment();
        }
    }
}
