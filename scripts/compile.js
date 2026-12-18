const fs = require("node:fs");
const path = require("node:path");
const solc = require("solc");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "contracts", "Par.sol"), "utf8");
const input = {
  language: "Solidity",
  sources: { "Par.sol": { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "shanghai",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (output.errors || []).filter((e) => e.severity === "error");
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage || e.message);
  process.exit(1);
}

const contracts = output.contracts["Par.sol"];
const artifacts = path.join(root, "artifacts");
fs.mkdirSync(artifacts, { recursive: true });
const webAbi = {};
for (const name of Object.keys(contracts)) {
  if (!contracts[name].evm.bytecode.object) continue;
  const abi = contracts[name].abi;
  const bytecode = "0x" + contracts[name].evm.bytecode.object;
  const deployedBytecode = "0x" + contracts[name].evm.deployedBytecode.object;
  fs.writeFileSync(path.join(artifacts, `${name}.json`), JSON.stringify({ abi, bytecode, deployedBytecode }, null, 2));
  if (name === "Par") webAbi[name] = abi;
}
fs.mkdirSync(path.join(root, "web"), { recursive: true });
fs.writeFileSync(path.join(root, "web", "abi.json"), JSON.stringify(webAbi));
console.log(`compiled ${Object.keys(contracts).join(", ")}`);
