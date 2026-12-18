// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice A personal ceiling for the gap between a stock token and the share.
/// Prices are caller-supplied. This contract does not hold shares and does not pay the gap.
contract Par {
    uint256 public constant MARK = 1 ether;
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    address public immutable token;

    struct Rule {
        uint64 ceilingBps;
        uint64 setAt;
    }

    mapping(address => mapping(bytes32 => Rule)) public rules;

    error BadCeiling();
    error BadTicker();
    error BadPrice();
    error MarkFailed();

    event CeilingSet(address indexed who, bytes32 indexed ticker, uint64 ceilingBps);
    event Marked(
        address indexed who,
        bytes32 indexed ticker,
        uint256 tokenPx,
        uint256 sharePx,
        uint64 premiumBps,
        bool breach
    );

    constructor(address token_) {
        token = token_;
    }

    function set(bytes32 ticker, uint64 ceilingBps) external {
        if (ticker == bytes32(0)) revert BadTicker();
        if (ceilingBps > 10_000) revert BadCeiling();
        rules[msg.sender][ticker] = Rule(ceilingBps, uint64(block.timestamp));
        emit CeilingSet(msg.sender, ticker, ceilingBps);
    }

    function clear(bytes32 ticker) external {
        delete rules[msg.sender][ticker];
        emit CeilingSet(msg.sender, ticker, 0);
    }

    /// @dev Premium of the token over the share, in basis points. Zero when the token is not above the share.
    function premiumBps(uint256 tokenPx, uint256 sharePx) public pure returns (uint64) {
        if (sharePx == 0 || tokenPx == 0) revert BadPrice();
        if (tokenPx <= sharePx) return 0;
        uint256 bps = (tokenPx - sharePx) * 10_000 / sharePx;
        if (bps > type(uint64).max) revert BadPrice();
        return uint64(bps);
    }

    function breaches(address who, bytes32 ticker, uint256 tokenPx, uint256 sharePx) public view returns (bool) {
        Rule memory rule = rules[who][ticker];
        if (rule.setAt == 0) return false;
        return premiumBps(tokenPx, sharePx) > rule.ceilingBps;
    }

    /// @notice Burn 1 PAR and record the prices you observed. A zero token address skips the burn, for local tests.
    function mark(bytes32 ticker, uint256 tokenPx, uint256 sharePx) external {
        if (ticker == bytes32(0)) revert BadTicker();
        uint64 bps = premiumBps(tokenPx, sharePx);
        if (token != address(0)) {
            bool ok = IERC20(token).transferFrom(msg.sender, DEAD, MARK);
            if (!ok) revert MarkFailed();
        }
        Rule memory rule = rules[msg.sender][ticker];
        bool breach = rule.setAt != 0 && bps > rule.ceilingBps;
        emit Marked(msg.sender, ticker, tokenPx, sharePx, bps, breach);
    }
}

contract MockPar {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        if (balanceOf[from] < amount || allowance[from][msg.sender] < amount) return false;
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}
