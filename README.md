# Par

Par is a ceiling for the gap between a Robinhood stock token and the share it tracks.

Robinhood Chain stock tokens trade on their own. A buyer can pay more for the token than the share ask. There is no short in this repo and no stock loan. Par reads Robinhood’s public quote, shows that gap, and lets a wallet store the largest premium it will accept.

Publishing a mark burns 1 PAR and writes the two prices you submitted. The contract does not ask Robinhood if those prices are true. PAR is not a share, does not pay the gap, and is not a claim on anyone’s ceiling.

The contract is unaudited. It holds no deposits.

On Base, chain id 8453:

- PAR token: `0x5598b91c5879d4EFb35266ad811455609678cCCC`
- Par contract: `0xB716F6DB1CA13DBA5AcBD5F8bBD1191B294bA033`
- Token launch: `0xd30b136cd9aacd7203066163a297e92ac3410641626369755b99ee6b9d2605e2`
- Contract deploy: `0xc74abfa9928463f050bc85003f95892a2ace8eec4f21147a6da8dbedd09b4a0d`

The token takes a 1% buy fee and a 1% sell fee, paired with ETH. It does not control ceilings.

## Use

`npm test` compiles the contract and runs the ceiling and burn checks.

`node scripts/dev.js` serves the page at http://127.0.0.1:4173 with the quote route.

Deploy, after a PAR token exists on Base:

```
PAR_ENV=path/to/agent.env node scripts/deploy.js 0xPARToken
```

The script refuses any chain other than Base mainnet, chain id 8453.
