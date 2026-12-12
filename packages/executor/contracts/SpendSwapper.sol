// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// Coinbase SpendPermissionManager (Base): 0xf85210B21cC50302F477BA56686d2019dC9b67Ad
struct SpendPermission {
    address account;
    address spender;
    address token;
    uint160 allowance;
    uint48 period;
    uint48 start;
    uint48 end;
    uint256 salt;
    bytes extraData;
}

interface ISpendPermissionManager {
    function approveWithSignature(SpendPermission calldata spendPermission, bytes calldata signature)
        external
        returns (bool);
    function spend(SpendPermission calldata spendPermission, uint160 value) external;
    function isApproved(SpendPermission calldata spendPermission) external view returns (bool);
}

/// Uniswap SwapRouter02 (Base): 0x2626664c2603336E57B271c5C0b26F421741e481
interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

interface IERC20 {
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title SpendSwapper
/// @notice The spender named in Broke-Agent users' spend permissions. In ONE transaction it
///         pulls the user's USDC through their spend permission, swaps it on Uniswap and sends
///         the bought token straight to the user's own wallet. If any step fails the whole
///         transaction reverts, so the user's USDC never leaves their wallet without the swap.
/// @dev    Guarantees that hold even if the operator key leaks:
///         - only the operator can trigger a buy, and only within each user's signed limit;
///         - the bought tokens always go to `permission.account` (the user), never elsewhere;
///         - the contract keeps no balance between transactions.
contract SpendSwapper {
    ISpendPermissionManager public immutable permissionManager;
    ISwapRouter02 public immutable router;

    address public owner;
    address public operator;

    event Bought(
        address indexed account, address indexed tokenOut, uint256 amountIn, uint256 amountOut, bytes32 indexed ref
    );
    event OperatorChanged(address operator);
    event OwnerChanged(address owner);

    error NotOperator();
    error NotOwner();
    error NotSpender();
    error ApproveFailed();
    error ZeroAmount();
    error LeftoverBalance();

    constructor(ISpendPermissionManager permissionManager_, ISwapRouter02 router_, address operator_) {
        permissionManager = permissionManager_;
        router = router_;
        owner = msg.sender;
        operator = operator_;
        emit OwnerChanged(msg.sender);
        emit OperatorChanged(operator_);
    }

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @notice Pull `amountIn` of the permission's token from the user and swap it into `tokenOut`
    ///         for the user. Claims the permission first when it is not approved on-chain yet.
    /// @param signature The user's signature over the permission; ignored once it is approved.
    /// @param minOut Least `tokenOut` the user accepts; the swap reverts below it.
    /// @param ref Off-chain reference (the order intent key), echoed in the event.
    function buy(
        SpendPermission calldata permission,
        bytes calldata signature,
        uint160 amountIn,
        address tokenOut,
        uint24 fee,
        uint256 minOut,
        bytes32 ref
    ) external onlyOperator returns (uint256 amountOut) {
        if (amountIn == 0) revert ZeroAmount();
        if (permission.spender != address(this)) revert NotSpender();

        if (!permissionManager.isApproved(permission)) {
            if (!permissionManager.approveWithSignature(permission, signature)) revert ApproveFailed();
        }

        IERC20 tokenIn = IERC20(permission.token);
        uint256 before = tokenIn.balanceOf(address(this));
        permissionManager.spend(permission, amountIn);

        if (!tokenIn.approve(address(router), amountIn)) revert ApproveFailed();
        amountOut = router.exactInputSingle(
            ISwapRouter02.ExactInputSingleParams({
                tokenIn: address(tokenIn),
                tokenOut: tokenOut,
                fee: fee,
                recipient: permission.account,
                amountIn: amountIn,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0
            })
        );
        // Every pulled unit went into the swap; nothing may stay behind.
        if (tokenIn.balanceOf(address(this)) > before) revert LeftoverBalance();

        emit Bought(permission.account, tokenOut, amountIn, amountOut, ref);
    }

    function setOperator(address operator_) external onlyOwner {
        operator = operator_;
        emit OperatorChanged(operator_);
    }

    function setOwner(address owner_) external onlyOwner {
        owner = owner_;
        emit OwnerChanged(owner_);
    }

    /// @notice Return tokens someone sent here by mistake. Buys never leave a balance behind.
    function rescue(IERC20 token, address to, uint256 amount) external onlyOwner {
        token.transfer(to, amount);
    }
}
