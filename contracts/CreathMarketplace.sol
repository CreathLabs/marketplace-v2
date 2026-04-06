// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/security/PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/utils/SafeERC20Upgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC721/IERC721Upgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/introspection/IERC165Upgradeable.sol";

/**
 * @title CreathMarketplace
 * @notice Upgradeable NFT marketplace with direct payment distribution
 * @dev Implements UUPS proxy pattern with security best practices
 * @custom:security-contact security@creath.io
 */
contract CreathMarketplace is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuardUpgradeable,
    PausableUpgradeable
{
    using SafeERC20Upgradeable for IERC20Upgradeable;

    // ============ Constants ============

    /// @notice Fee denominator for basis points calculation (0.01% precision)
    uint256 public constant FEE_DENOMINATOR = 10000;

    /// @notice Maximum platform fee (30%)
    uint256 public constant MAX_PLATFORM_FEE = 3000;

    /// @notice ERC721 interface ID
    bytes4 private constant INTERFACE_ID_ERC721 = 0x80ac58cd;

    // ============ State Variables ============

    /// @notice ERC20 token used for payments
    IERC20Upgradeable public paymentToken;

    /// @notice Platform fee in basis points (e.g., 1500 = 15%)
    uint256 public platformFee;

    /// @notice Address receiving platform fees
    address public feeRecipient;

    /// @notice NFT Address => Token ID => Listed Price (0 = not listed)
    mapping(address => mapping(uint256 => uint256)) public listings;

    /// @notice NFT Address => Token ID => Artist Address
    mapping(address => mapping(uint256 => address)) public artists;

    /// @notice Buyer Address => Purchased Items
    mapping(address => Item[]) private boughtItems;

    // ============ Structs ============

    struct Item {
        uint256 tokenId;
        address nftAddress;
    }

    // ============ Events ============

    event ItemListed(
        address indexed nft,
        uint256 indexed tokenId,
        address indexed artist,
        uint256 price
    );

    event ItemSold(
        address indexed nft,
        uint256 indexed tokenId,
        address indexed buyer,
        address artist,
        uint256 price,
        uint256 platformFeeAmount,
        uint256 artistPayment
    );

    event ItemUpdated(
        address indexed nft,
        uint256 indexed tokenId,
        uint256 oldPrice,
        uint256 newPrice
    );

    event ItemCanceled(
        address indexed nft,
        uint256 indexed tokenId,
        address indexed artist
    );

    event PlatformFeeUpdated(uint256 oldFee, uint256 newFee);
    event FeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);
    event PaymentTokenUpdated(address indexed oldToken, address indexed newToken);

    // ============ Errors ============

    error ZeroAddress();
    error InvalidPrice();
    error NotListed();
    error AlreadyListed();
    error InvalidNFTContract();
    error NotApproved();
    error MarketplaceNotOwner();
    error FeeTooHigh();
    error SameValue();
    error OwnershipCannotBeRenounced();

    // ============ Modifiers ============

    modifier isListed(address _nftAddress, uint256 _tokenId) {
        if (listings[_nftAddress][_tokenId] == 0) revert NotListed();
        _;
    }

    modifier notListed(address _nftAddress, uint256 _tokenId) {
        if (listings[_nftAddress][_tokenId] != 0) revert AlreadyListed();
        _;
    }

    // ============ Initialization ============

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialize the marketplace
     * @param _feeRecipient Address to receive platform fees
     * @param _paymentToken ERC20 token address for payments
     * @param _platformFee Platform fee in basis points (e.g., 1500 = 15%)
     */
    function initialize(
        address _feeRecipient,
        address _paymentToken,
        uint256 _platformFee
    ) public initializer {
        if (_feeRecipient == address(0)) revert ZeroAddress();
        if (_paymentToken == address(0)) revert ZeroAddress();
        if (_platformFee > MAX_PLATFORM_FEE) revert FeeTooHigh();

        __Ownable_init();
        __ReentrancyGuard_init();
        __Pausable_init();
        __UUPSUpgradeable_init();

        feeRecipient = _feeRecipient;
        paymentToken = IERC20Upgradeable(_paymentToken);
        platformFee = _platformFee;
    }

    // ============ Core Functions ============

    /**
     * @notice List an NFT for sale
     * @param _nftAddress NFT contract address
     * @param _artist Artist wallet address
     * @param _tokenId Token ID to list
     * @param _price Listing price in payment token
     */
    function listItem(
        address _nftAddress,
        address _artist,
        uint256 _tokenId,
        uint256 _price
    ) external onlyOwner whenNotPaused notListed(_nftAddress, _tokenId) {
        if (_artist == address(0)) revert ZeroAddress();
        if (_price == 0) revert InvalidPrice();

        // Verify NFT contract
        if (!IERC165Upgradeable(_nftAddress).supportsInterface(INTERFACE_ID_ERC721)) {
            revert InvalidNFTContract();
        }

        IERC721Upgradeable nft = IERC721Upgradeable(_nftAddress);

        // Verify marketplace owns the NFT
        if (nft.ownerOf(_tokenId) != owner()) revert MarketplaceNotOwner();

        // Verify approval
        if (!nft.isApprovedForAll(owner(), address(this))) revert NotApproved();

        // EFFECTS: Update state
        listings[_nftAddress][_tokenId] = _price;
        artists[_nftAddress][_tokenId] = _artist;

        emit ItemListed(_nftAddress, _tokenId, _artist, _price);
    }

    /**
     * @notice Buy a listed NFT
     * @param _nftAddress NFT contract address
     * @param _tokenId Token ID to purchase
     * @dev Implements Checks-Effects-Interactions pattern for security
     */
    function buyItem(
        address _nftAddress,
        uint256 _tokenId
    ) external nonReentrant whenNotPaused isListed(_nftAddress, _tokenId) {
        // ============ CHECKS ============
        uint256 price = listings[_nftAddress][_tokenId];
        address artist = artists[_nftAddress][_tokenId];

        if (artist == address(0)) revert ZeroAddress();

        // Calculate payments
        uint256 feeAmount = (price * platformFee) / FEE_DENOMINATOR;
        uint256 artistPayment = price - feeAmount;

        // ============ EFFECTS ============
        // Update state BEFORE external calls to prevent reentrancy
        delete listings[_nftAddress][_tokenId];
        delete artists[_nftAddress][_tokenId];

        boughtItems[msg.sender].push(Item({
            tokenId: _tokenId,
            nftAddress: _nftAddress
        }));

        // ============ INTERACTIONS ============
        // External calls LAST

        // Transfer platform fee directly to admin wallet
        if (feeAmount > 0) {
            paymentToken.safeTransferFrom(msg.sender, feeRecipient, feeAmount);
        }

        // Transfer artist payment directly to artist wallet
        if (artistPayment > 0) {
            paymentToken.safeTransferFrom(msg.sender, artist, artistPayment);
        }

        // Transfer NFT to buyer
        IERC721Upgradeable(_nftAddress).transferFrom(owner(), msg.sender, _tokenId);

        emit ItemSold(_nftAddress, _tokenId, msg.sender, artist, price, feeAmount, artistPayment);
    }

    /**
     * @notice Update listing price
     * @param _nftAddress NFT contract address
     * @param _tokenId Token ID
     * @param _newPrice New listing price
     */
    function updateListing(
        address _nftAddress,
        uint256 _tokenId,
        uint256 _newPrice
    ) external onlyOwner whenNotPaused isListed(_nftAddress, _tokenId) {
        if (_newPrice == 0) revert InvalidPrice();

        uint256 oldPrice = listings[_nftAddress][_tokenId];
        if (oldPrice == _newPrice) revert SameValue();

        listings[_nftAddress][_tokenId] = _newPrice;

        emit ItemUpdated(_nftAddress, _tokenId, oldPrice, _newPrice);
    }

    /**
     * @notice Cancel a listing
     * @param _nftAddress NFT contract address
     * @param _tokenId Token ID
     */
    function cancelListing(
        address _nftAddress,
        uint256 _tokenId
    ) external onlyOwner whenNotPaused isListed(_nftAddress, _tokenId) {
        address artist = artists[_nftAddress][_tokenId];

        delete listings[_nftAddress][_tokenId];
        delete artists[_nftAddress][_tokenId];

        emit ItemCanceled(_nftAddress, _tokenId, artist);
    }

    // ============ View Functions ============

    /**
     * @notice Get buyer's purchase history (paginated to prevent DoS)
     * @param _buyer Buyer address
     * @param _offset Starting index
     * @param _limit Number of items to return
     * @return items Array of purchased items
     * @return total Total number of purchases
     */
    function getBoughtItems(
        address _buyer,
        uint256 _offset,
        uint256 _limit
    ) external view returns (Item[] memory items, uint256 total) {
        total = boughtItems[_buyer].length;

        if (_offset >= total) {
            return (new Item[](0), total);
        }

        uint256 end = _offset + _limit > total ? total : _offset + _limit;
        uint256 size = end - _offset;

        items = new Item[](size);
        for (uint256 i = 0; i < size; i++) {
            items[i] = boughtItems[_buyer][_offset + i];
        }

        return (items, total);
    }

    /**
     * @notice Get listing details
     * @param _nftAddress NFT contract address
     * @param _tokenId Token ID
     * @return price Listing price
     * @return artist Artist address
     * @return isListedNow Whether NFT is currently listed
     */
    function getListingDetails(
        address _nftAddress,
        uint256 _tokenId
    ) external view returns (
        uint256 price,
        address artist,
        bool isListedNow
    ) {
        price = listings[_nftAddress][_tokenId];
        artist = artists[_nftAddress][_tokenId];
        isListedNow = price > 0;
    }

    /**
     * @notice Get total purchases for a buyer
     * @param _buyer Buyer address
     * @return Total number of purchases
     */
    function getBoughtItemsCount(address _buyer) external view returns (uint256) {
        return boughtItems[_buyer].length;
    }

    // ============ Admin Functions ============

    /**
     * @notice Update platform fee
     * @param _newFee New fee in basis points
     */
    function updatePlatformFee(uint256 _newFee) external onlyOwner {
        if (_newFee > MAX_PLATFORM_FEE) revert FeeTooHigh();
        if (_newFee == platformFee) revert SameValue();

        uint256 oldFee = platformFee;
        platformFee = _newFee;

        emit PlatformFeeUpdated(oldFee, _newFee);
    }

    /**
     * @notice Update fee recipient
     * @param _newRecipient New fee recipient address
     */
    function updateFeeRecipient(address _newRecipient) external onlyOwner {
        if (_newRecipient == address(0)) revert ZeroAddress();
        if (_newRecipient == feeRecipient) revert SameValue();

        address oldRecipient = feeRecipient;
        feeRecipient = _newRecipient;

        emit FeeRecipientUpdated(oldRecipient, _newRecipient);
    }

    /**
     * @notice Update payment token
     * @param _newToken New payment token address
     */
    function updatePaymentToken(address _newToken) external onlyOwner {
        if (_newToken == address(0)) revert ZeroAddress();
        if (_newToken == address(paymentToken)) revert SameValue();

        address oldToken = address(paymentToken);
        paymentToken = IERC20Upgradeable(_newToken);

        emit PaymentTokenUpdated(oldToken, _newToken);
    }

    /**
     * @notice Pause the marketplace
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause the marketplace
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    /**
     * @notice Prevent ownership renunciation to avoid bricking the contract
     * @dev Overrides Ownable to disable this dangerous function
     */
    function renounceOwnership() public view override onlyOwner {
        revert OwnershipCannotBeRenounced();
    }

    // ============ Upgrade Authorization ============

    /**
     * @notice Authorize contract upgrade (UUPS pattern)
     * @param newImplementation Address of new implementation
     */
    function _authorizeUpgrade(address newImplementation)
        internal
        override
        onlyOwner
    {}

    // ============ Storage Gap ============

    /**
     * @dev Storage gap for future variables in upgradeable contracts
     * This ensures we can add new state variables without breaking storage layout
     */
    uint256[50] private __gap;
}
