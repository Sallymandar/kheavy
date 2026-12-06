# kHeavy

A browser bench for Kaspa mining. Proof of work is a real kHeavyHash. Order and pay follow GHOSTDAG, slowed down so a merge is visible. The wallet holds the coinbase this page pays you. It is not a mainnet wallet and it does not connect to a node.

## Run

```bash
npm install
npm run dev
```

Open the local URL the dev server prints.

## What the tabs do

- **Network.** A blockDAG. Blue blocks are accepted. Red blocks forfeit their subsidy to whoever merged them. A teal ring marks the selected chain. Step adds one block, or run the network. Drag `k` and the colors change.
- **kHeavyHash.** The hash stages: pre-PoW hash, the 64×64 matrix, the heavy hash, then a nonce grind against a toy target.
- **Coinbase.** Who got paid for mining, and what each miner holds after wallet sends.
- **Wallet.** Your bench address, spendable balance, and sends to the other miners.

Mainnet is 10 blocks a second, `k = 124`, and up to 16 parents. This bench uses the `k` you set, 3 parents, and one merge at a time.
