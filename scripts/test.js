const { ethers } = require("ethers");
const ganache = require("ganache");
const path = require("node:path");

require("./compile");

const root = path.join(__dirname, "..");
const load = (name) => require(path.join(root, "artifacts", `${name}.json`));
const DEAD = "0x000000000000000000000000000000000000dEaD";
let passed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const errorIface = new ethers.Interface(
  load("Par").abi.filter((item) => item.type === "error")
);

async function fails(promise, name) {
  try {
    const tx = await promise;
    if (tx && tx.wait) await tx.wait();
    throw new Error(`expected revert ${name}`);
  } catch (err) {
    if (String(err.message).startsWith("expected revert")) throw err;
    const data = err.info?.error?.data?.result || err.info?.error?.result || err.data;
    let decoded = "";
    if (typeof data === "string" && data.startsWith("0x")) {
      try { decoded = errorIface.parseError(data).name; } catch { decoded = data; }
    }
    const blob = `${decoded} ${err.revert?.name || ""} ${err.shortMessage || ""} ${err.message || ""}`;
    if (!blob.includes(name)) throw new Error(`expected ${name}, got ${blob}`);
  }
}

async function main() {
  const server = ganache.server({
    logging: { quiet: true },
    wallet: { totalAccounts: 4, defaultBalance: 1000 },
    chain: { chainId: 8453, hardfork: "shanghai" },
    miner: { instamine: "eager" },
  });
  await server.listen(18547);
  const provider = new ethers.JsonRpcProvider("http://127.0.0.1:18547", 8453, { cacheTimeout: -1 });
  const addrs = await provider.send("eth_accounts", []);
  const [owner, other] = await Promise.all(addrs.slice(0, 2).map((a) => provider.getSigner(a)));
  const parArt = load("Par");
  const mockArt = load("MockPar");

  const mockFactory = new ethers.ContractFactory(mockArt.abi, mockArt.bytecode, owner);
  const mock = await mockFactory.deploy();
  await mock.waitForDeployment();
  const parFactory = new ethers.ContractFactory(parArt.abi, parArt.bytecode, owner);
  const par = await parFactory.deploy(await mock.getAddress());
  await par.waitForDeployment();

  const nvda = ethers.encodeBytes32String("NVDA");
  const share = 13338000000n;
  const rich = 13363100000n;
  const cheap = 13300000000n;

  {
    assert((await par.premiumBps(rich, share)) > 0n, "rich premium is zero");
    assert((await par.premiumBps(share, share)) === 0n, "flat premium is not zero");
    assert((await par.premiumBps(cheap, share)) === 0n, "cheap premium is not zero");
    await fails(par.premiumBps(rich, 0), "BadPrice");
    await fails(par.set(ethers.ZeroHash, 50), "BadTicker");
    await fails(par.set(nvda, 10001), "BadCeiling");
    await (await par.set(nvda, 10000)).wait();
    const rule = await par.rules(await owner.getAddress(), nvda);
    assert(rule.ceilingBps === 10000n, "ceiling not stored");
    await (await par.set(nvda, 10)).wait();
    assert(await par.breaches(await owner.getAddress(), nvda, rich, share), "rich price did not breach");
    assert(!(await par.breaches(await owner.getAddress(), nvda, cheap, share)), "cheap price breached");
    assert(!(await par.breaches(await other.getAddress(), nvda, rich, share)), "other wallet inherited the ceiling");
    await (await par.clear(nvda)).wait();
    assert(!(await par.breaches(await owner.getAddress(), nvda, rich, share)), "cleared ceiling still breaches");
  }
  passed += 1;
  console.log("ok ceiling");

  {
    await (await par.set(nvda, 10)).wait();
    await (await mock.mint(await owner.getAddress(), ethers.parseEther("3"))).wait();
    await (await mock.approve(await par.getAddress(), ethers.parseEther("1"))).wait();
    const beforeDead = await mock.balanceOf(DEAD);
    const tx = await par.mark(nvda, rich, share);
    const rc = await tx.wait();
    const marked = rc.logs.map((log) => {
      try { return par.interface.parseLog(log); } catch { return null; }
    }).find((e) => e && e.name === "Marked");
    assert(marked.args.breach === true, "mark did not flag the breach");
    assert(marked.args.premiumBps === await par.premiumBps(rich, share), "mark premium mismatch");
    assert((await mock.balanceOf(DEAD)) === beforeDead + ethers.parseEther("1"), "mark did not burn 1 PAR");
    await fails(par.mark(nvda, rich, share), "MarkFailed");
    const freeFactory = new ethers.ContractFactory(parArt.abi, parArt.bytecode, owner);
    const free = await freeFactory.deploy(ethers.ZeroAddress);
    await free.waitForDeployment();
    await (await free.mark(nvda, cheap, share)).wait();
  }
  passed += 1;
  console.log("ok mark");

  console.log(`${passed} groups passed`);
  await server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
