class QuoteError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function to8(value) {
  const text = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new QuoteError(422, "bad price");
  const [whole, frac = ""] = text.split(".");
  return BigInt(whole) * 100000000n + BigInt((frac + "00000000").slice(0, 8));
}

function buyerPremium(tokenAsk, shareAsk) {
  const token = to8(tokenAsk);
  const share = to8(shareAsk);
  if (share === 0n || token === 0n) throw new QuoteError(422, "bad price");
  if (token <= share) return { bps: 0n, side: "under" };
  return { bps: (token - share) * 10000n / share, side: "above" };
}

async function quote(ticker) {
  const symbol = String(ticker || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.]{0,7}$/.test(symbol)) throw new QuoteError(400, "bad ticker");
  const upstream = await fetch(`https://api.robinhood.com/rhj/prices/${symbol}`, {
    headers: { "User-Agent": "par" },
  });
  if (!upstream.ok) throw new QuoteError(upstream.status, "quote unavailable");
  const body = await upstream.json();
  const row = body.quotes && body.quotes[0];
  if (!row || !row.tokenAsk || !row.ask) throw new QuoteError(404, "no quote");
  const deployment = (row.deployments || []).find((item) => item.chainId === 4663) || {};
  const gap = buyerPremium(row.tokenAsk, row.ask);
  return {
    ticker: row.tokenSymbol || symbol,
    shareBid: row.bid,
    shareAsk: row.ask,
    tokenBid: row.tokenBid,
    tokenAsk: row.tokenAsk,
    halt: Boolean(row.isTradingHalt),
    at: row.generatedAt,
    token: deployment.contractAddress || "",
    chainId: deployment.chainId || 4663,
    premiumBps: gap.bps.toString(),
    side: gap.side,
  };
}

async function handler(req, res) {
  try {
    const ticker = req.query?.ticker || new URL(req.url, "http://par.local").searchParams.get("ticker");
    const row = await quote(ticker);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(row);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "quote failed" });
  }
}

module.exports = handler;
module.exports.quote = quote;
module.exports.to8 = to8;
module.exports.buyerPremium = buyerPremium;
