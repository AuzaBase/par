import { createPublicClient, createWalletClient, custom, http, stringToHex } from "https://esm.sh/viem@2.58.13";
import { base } from "https://esm.sh/viem@2.58.13/chains";

const cfg = window.PAR || { contract: "", token: "", chainId: 8453 };
const $ = (id) => document.getElementById(id);
const publicClient = createPublicClient({ chain: base, transport: http("https://mainnet.base.org") });
let wallet;
let abi;
let last;

function say(text) {
  $("status").textContent = text;
}

function to8(value) {
  const text = String(value).trim();
  const [whole, frac = ""] = text.split(".");
  return BigInt(whole) * 100000000n + BigInt((frac + "00000000").slice(0, 8));
}

function percent(bps) {
  const whole = bps / 100n;
  const frac = (bps % 100n).toString().padStart(2, "0");
  return `${whole}.${frac}%`;
}

function tickerBytes() {
  return stringToHex($("ticker").value.trim().toUpperCase(), { size: 32 });
}

function ceilingBps() {
  const text = $("ceiling").value.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error("Enter the ceiling as a percent.");
  const [whole, frac = ""] = text.split(".");
  const bps = BigInt(whole) * 100n + BigInt((frac + "00").slice(0, 2));
  if (bps > 10000n) throw new Error("Ceiling stops at 100 percent.");
  return bps;
}

async function loadAbi() {
  if (abi) return abi;
  const response = await fetch("/abi.json");
  const body = await response.json();
  abi = body.Par;
  return abi;
}

async function readQuote(ticker) {
  $("ticker").value = ticker;
  say("Reading the quote.");
  const response = await fetch(`/api/quote?ticker=${encodeURIComponent(ticker)}`);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Quote failed.");
  last = body;
  const bps = BigInt(body.premiumBps);
  $("figure").textContent = percent(bps);
  $("figure").className = `figure ${body.side === "above" ? "above" : "under"}`;
  $("side").textContent = body.side === "above"
    ? "Above the share, using the two asks."
    : "Not above the share, using the two asks.";
  $("share").textContent = body.shareAsk;
  $("tokenPx").textContent = body.tokenAsk;
  $("stockToken").textContent = body.token || "No chain 4663 deployment in this quote.";
  $("when").textContent = body.at || "—";
  $("halt").hidden = !body.halt;
  say(body.halt ? "The quote is halted." : "Quote loaded. The chain has not checked it.");
}

async function connect() {
  if (!window.ethereum) {
    say("No wallet in this browser.");
    return;
  }
  wallet = createWalletClient({ chain: base, transport: custom(window.ethereum) });
  const [account] = await wallet.requestAddresses();
  $("connect").textContent = `${account.slice(0, 6)}…${account.slice(-4)}`;
  say("Wallet connected on Base.");
}

async function write(fn, args) {
  if (!cfg.contract) throw new Error("The Par contract is not deployed yet.");
  if (!wallet) throw new Error("Connect a wallet first.");
  const [account] = await wallet.getAddresses();
  const hash = await wallet.writeContract({
    address: cfg.contract,
    abi: await loadAbi(),
    functionName: fn,
    args,
    account,
    chain: base,
  });
  say(`Waiting for ${hash}.`);
  await publicClient.waitForTransactionReceipt({ hash });
  say(`Confirmed ${hash}.`);
}

async function mark() {
  if (!last) throw new Error("Read a quote first.");
  if (!cfg.token) throw new Error("PAR is not set on this page yet.");
  const [account] = await wallet.getAddresses();
  const allowance = await publicClient.readContract({
    address: cfg.token,
    abi: [{
      name: "allowance",
      type: "function",
      stateMutability: "view",
      inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }],
      outputs: [{ type: "uint256" }],
    }],
    functionName: "allowance",
    args: [account, cfg.contract],
  });
  const need = 10n ** 18n;
  if (allowance < need) {
    say("Approve 1 PAR, then the mark sends.");
    const hash = await wallet.writeContract({
      address: cfg.token,
      abi: [{
        name: "approve",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }],
        outputs: [{ type: "bool" }],
      }],
      functionName: "approve",
      args: [cfg.contract, need],
      account,
      chain: base,
    });
    await publicClient.waitForTransactionReceipt({ hash });
  }
  await write("mark", [tickerBytes(), to8(last.tokenAsk), to8(last.shareAsk)]);
}

function links() {
  const parts = [];
  if (cfg.contract) parts.push(`<a href="https://basescan.org/address/${cfg.contract}">Contract</a>`);
  if (cfg.token) parts.push(`<a href="https://basescan.org/token/${cfg.token}">PAR</a>`);
  $("links").innerHTML = parts.join(" · ");
  const ready = Boolean(cfg.contract);
  for (const id of ["set", "mark", "clear"]) $(id).disabled = !ready;
}

$("lookup").addEventListener("submit", (event) => {
  event.preventDefault();
  readQuote($("ticker").value.trim().toUpperCase()).catch((err) => say(err.message));
});
$("picks").addEventListener("click", (event) => {
  const ticker = event.target?.dataset?.ticker;
  if (ticker) readQuote(ticker).catch((err) => say(err.message));
});
$("connect").addEventListener("click", () => connect().catch((err) => say(err.shortMessage || err.message)));
$("set").addEventListener("click", () => {
  write("set", [tickerBytes(), ceilingBps()]).catch((err) => say(err.shortMessage || err.message));
});
$("clear").addEventListener("click", () => {
  write("clear", [tickerBytes()]).catch((err) => say(err.shortMessage || err.message));
});
$("mark").addEventListener("click", () => mark().catch((err) => say(err.shortMessage || err.message)));

links();
readQuote("NVDA").catch((err) => say(err.message));
